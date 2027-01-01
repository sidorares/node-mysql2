// This file was modified by Oracle on September 21, 2021.
// New connection options for additional authentication factors were
// introduced.
// Multi-factor authentication capability is now enabled if one of these
// options is used.
// Modifications copyright (c) 2021, Oracle and/or its affiliates.

'use strict';

const { URL } = require('url');
const ClientConstants = require('./constants/client');
const Charsets = require('./constants/charsets');
const CharsetToEncoding = require('./constants/charset_encodings.js');
const { charsetNameOf } = require('./client_charset.js');
const { version } = require('../package.json');
const { DEFAULT_MAX_ALLOWED_PACKET } = require('./packet_parser.js');
let SSLProfiles = null;

// MySQL character sets that iconv-lite either lacks or encodes differently
// from the server's own table, so queries sent in them would be corrupted
const unsupportedCharsets = new Set([
  'armscii8',
  'dec8',
  'eucjpms',
  'geostd8',
  'keybcs2',
  'swe7',
]);

const MAX_HANDSHAKE_CHARSET_NUMBER = 255;

const setNamesBeyondHandshake = new Map();
for (const [name, charsetNumber] of Object.entries(Charsets)) {
  if (charsetNumber > MAX_HANDSHAKE_CHARSET_NUMBER) {
    setNamesBeyondHandshake.set(
      charsetNumber,
      `SET NAMES ${charsetNameOf(charsetNumber)} COLLATE ${name.toLowerCase()}`
    );
  }
}

const resolveTimezoneAlias = (timezone) =>
  timezone === 'UTC' ? 'Z' : timezone;

const validOptions = {
  authPlugins: 1,
  authSwitchHandler: 1,
  bigNumberStrings: 1,
  charset: 1,
  charsetNumber: 1,
  compress: 1,
  connectAttributes: 1,
  connectTimeout: 1,
  database: 1,
  dateStrings: 1,
  debug: 1,
  decimalNumbers: 1,
  enableKeepAlive: 1,
  flags: 1,
  host: 1,
  insecureAuth: 1,
  infileStreamFactory: 1,
  isServer: 1,
  keepAliveInitialDelay: 1,
  localAddress: 1,
  maxAllowedPacket: 1,
  maxPreparedStatements: 1,
  multipleStatements: 1,
  namedPlaceholders: 1,
  nestTables: 1,
  noBackslashEscapes: 1,
  password: 1,
  // with multi-factor authentication, the main password (used for the first
  // authentication factor) can be provided via password1
  password1: 1,
  password2: 1,
  password3: 1,
  passwordSha1: 1,
  pipelining: 1,
  pool: 1,
  port: 1,
  queryFormat: 1,
  rowsAsArray: 1,
  socketPath: 1,
  ssl: 1,
  stream: 1,
  stringifyObjects: 1,
  supportBigNumbers: 1,
  timezone: 1,
  trace: 1,
  typeCast: 1,
  uri: 1,
  user: 1,
  disableEval: 1,
  enableCleartextPlugin: 1,
  allowPublicKeyRetrieval: 1,
  serverPublicKey: 1,
  // These options are used for Pool
  connectionLimit: 1,
  maxIdle: 1,
  idleTimeout: 1,
  Promise: 1,
  queueLimit: 1,
  resetOnRelease: 1,
  waitForConnections: 1,
  jsonStrings: 1,
  gracefulEnd: 1,
};

class ConnectionConfig {
  constructor(options) {
    options = ConnectionConfig.resolveOptions(options);
    for (const key in options) {
      if (!Object.prototype.hasOwnProperty.call(options, key)) continue;
      if (validOptions[key] !== 1) {
        // REVIEW: Should this be emitted somehow?
        console.error(
          `Ignoring invalid configuration option passed to Connection: ${key}. This is currently a warning, but in future versions of MySQL2, an error will be thrown if you pass an invalid configuration option to a Connection`
        );
      }
    }
    this.isServer = options.isServer;
    this.stream = options.stream;
    this.host = options.host || 'localhost';
    this.port =
      (typeof options.port === 'string'
        ? parseInt(options.port, 10)
        : options.port) || 3306;
    this.localAddress = options.localAddress;
    this.socketPath = options.socketPath;
    this.user = options.user || undefined;
    // for the purpose of multi-factor authentication, or not, the main
    // password (used for the 1st authentication factor) can also be
    // provided via the "password1" option
    this.password = options.password || options.password1 || undefined;
    this.password2 = options.password2 || undefined;
    this.password3 = options.password3 || undefined;
    this.passwordSha1 = options.passwordSha1 || undefined;
    this.database = options.database;
    this.connectTimeout = isNaN(options.connectTimeout)
      ? 10 * 1000
      : options.connectTimeout;
    this.insecureAuth = options.insecureAuth || false;
    this.infileStreamFactory = options.infileStreamFactory || undefined;
    this.supportBigNumbers = options.supportBigNumbers || false;
    this.bigNumberStrings = options.bigNumberStrings || false;
    this.decimalNumbers = options.decimalNumbers || false;
    this.dateStrings = options.dateStrings || false;
    this.debug = options.debug;
    this.trace = options.trace !== false;
    this.stringifyObjects = options.stringifyObjects || false;
    this.noBackslashEscapes = options.noBackslashEscapes || false;
    this.enableKeepAlive = options.enableKeepAlive !== false;
    this.keepAliveInitialDelay = options.keepAliveInitialDelay;
    const timezone = resolveTimezoneAlias(options.timezone);
    if (timezone && !/^(?:local|Z|[ +-]\d\d:\d\d)$/.test(timezone)) {
      // strictly supports timezones specified by mysqljs/mysql:
      // https://github.com/mysqljs/mysql#user-content-connection-options

      console.error(
        `Ignoring invalid timezone passed to Connection: ${timezone}. This is currently a warning, but in future versions of MySQL2, an error will be thrown if you pass an invalid configuration option to a Connection`
      );
      // SqlStrings falls back to UTC on invalid timezone
      this.timezone = 'Z';
    } else {
      this.timezone = timezone || 'local';
    }
    this.queryFormat = options.queryFormat;
    this.pool = options.pool || undefined;
    this.ssl =
      typeof options.ssl === 'string'
        ? ConnectionConfig.getSSLProfile(options.ssl)
        : options.ssl || false;
    this.multipleStatements = options.multipleStatements || false;
    this.rowsAsArray = options.rowsAsArray || false;
    this.namedPlaceholders = options.namedPlaceholders || false;
    this.nestTables =
      options.nestTables === undefined ? undefined : options.nestTables;
    this.typeCast = options.typeCast === undefined ? true : options.typeCast;
    this.disableEval = Boolean(options.disableEval);
    this.enableCleartextPlugin = ConnectionConfig.parseSecurityFlag(
      'enableCleartextPlugin',
      options.enableCleartextPlugin
    );
    this.allowPublicKeyRetrieval = ConnectionConfig.parseSecurityFlag(
      'allowPublicKeyRetrieval',
      options.allowPublicKeyRetrieval
    );
    this.serverPublicKey = options.serverPublicKey || undefined;
    if (this.timezone[0] === ' ') {
      // "+" is a url encoded char for space so it
      // gets translated to space when giving a
      // connection string..
      this.timezone = `+${this.timezone.slice(1)}`;
    }
    if (this.ssl) {
      if (typeof this.ssl !== 'object') {
        throw new TypeError(
          `SSL profile must be an object, instead it's a ${typeof this.ssl}`
        );
      }
      // Default rejectUnauthorized to true
      this.ssl.rejectUnauthorized = this.ssl.rejectUnauthorized !== false;
    }
    this.maxPacketSize = 0;
    this.charsetNumber = options.charset
      ? ConnectionConfig.getCharsetNumber(options.charset)
      : options.charsetNumber || Charsets.UTF8MB4_UNICODE_CI;
    ConnectionConfig.assertSupportedCharset(this.charsetNumber);
    this.compress = options.compress || false;
    this.authPlugins = options.authPlugins;
    this.authSwitchHandler = options.authSwitchHandler;
    this.clientFlags = ConnectionConfig.mergeFlags(
      ConnectionConfig.getDefaultFlags(options),
      options.flags || ''
    );
    // Default connection attributes
    // https://dev.mysql.com/doc/refman/8.0/en/performance-schema-connection-attribute-tables.html
    const defaultConnectAttributes = {
      _client_name: 'Node-MySQL-2',
      _client_version: version,
    };
    this.connectAttributes = {
      ...defaultConnectAttributes,
      ...(options.connectAttributes || {}),
    };
    this.pipelining = ConnectionConfig.pipeliningDepth(
      options,
      this.clientFlags
    );
    const { maxPreparedStatements = 16000 } = options;
    if (!Number.isInteger(maxPreparedStatements) || maxPreparedStatements < 1) {
      throw new TypeError('maxPreparedStatements must be a positive integer');
    }
    this.maxPreparedStatements = maxPreparedStatements;
    const { maxAllowedPacket = DEFAULT_MAX_ALLOWED_PACKET } = options;
    if (!Number.isSafeInteger(maxAllowedPacket) || maxAllowedPacket < 1) {
      throw new TypeError('maxAllowedPacket must be a positive integer');
    }
    this.maxAllowedPacket = maxAllowedPacket;
    this.jsonStrings = options.jsonStrings || false;
    this.gracefulEnd = options.gracefulEnd || false;
  }

  // Same result as Object.assign({}, config, overrides), built from a
  // fixed-shape literal: one allocation instead of a transition per option,
  // and every later options read stays a monomorphic in-object load. The
  // key list mirrors the constructor above; test/unit/connection/
  // test-query-options.test.mts fails when the two drift apart.
  static queryOptions(config, overrides) {
    if (!(config instanceof ConnectionConfig)) {
      return Object.assign({}, config, overrides);
    }
    const options = {
      isServer: config.isServer,
      stream: config.stream,
      host: config.host,
      port: config.port,
      localAddress: config.localAddress,
      socketPath: config.socketPath,
      user: config.user,
      password: config.password,
      password2: config.password2,
      password3: config.password3,
      passwordSha1: config.passwordSha1,
      database: config.database,
      connectTimeout: config.connectTimeout,
      insecureAuth: config.insecureAuth,
      infileStreamFactory: config.infileStreamFactory,
      supportBigNumbers: config.supportBigNumbers,
      bigNumberStrings: config.bigNumberStrings,
      decimalNumbers: config.decimalNumbers,
      dateStrings: config.dateStrings,
      debug: config.debug,
      trace: config.trace,
      stringifyObjects: config.stringifyObjects,
      noBackslashEscapes: config.noBackslashEscapes,
      enableKeepAlive: config.enableKeepAlive,
      keepAliveInitialDelay: config.keepAliveInitialDelay,
      timezone: config.timezone,
      queryFormat: config.queryFormat,
      pool: config.pool,
      ssl: config.ssl,
      multipleStatements: config.multipleStatements,
      rowsAsArray: config.rowsAsArray,
      namedPlaceholders: config.namedPlaceholders,
      nestTables: config.nestTables,
      typeCast: config.typeCast,
      disableEval: config.disableEval,
      enableCleartextPlugin: config.enableCleartextPlugin,
      allowPublicKeyRetrieval: config.allowPublicKeyRetrieval,
      serverPublicKey: config.serverPublicKey,
      maxPacketSize: config.maxPacketSize,
      charsetNumber: config.charsetNumber,
      compress: config.compress,
      authPlugins: config.authPlugins,
      authSwitchHandler: config.authSwitchHandler,
      clientFlags: config.clientFlags,
      connectAttributes: config.connectAttributes,
      pipelining: config.pipelining,
      maxPreparedStatements: config.maxPreparedStatements,
      maxAllowedPacket: config.maxAllowedPacket,
      jsonStrings: config.jsonStrings,
      gracefulEnd: config.gracefulEnd,
    };
    Object.assign(options, overrides);
    options.timezone = resolveTimezoneAlias(options.timezone);
    return options;
  }

  static parseSecurityFlag(name, value) {
    if (value === true || value === 'true') {
      return true;
    }
    if (
      value === false ||
      value === 'false' ||
      value === undefined ||
      value === null
    ) {
      return false;
    }
    throw new TypeError(
      `The \`${name}\` option must be a boolean or the string 'true' or 'false', received ${typeof value}`
    );
  }

  static mergeFlags(default_flags, user_flags) {
    let flags = 0x0,
      i;
    if (!Array.isArray(user_flags)) {
      user_flags = String(user_flags || '')
        .toUpperCase()
        .split(',')
        .map((flag) => flag.trim());
    }
    // add default flags unless "blacklisted"
    for (i in default_flags) {
      if (user_flags.indexOf(`-${default_flags[i]}`) >= 0) {
        continue;
      }
      flags |= ClientConstants[default_flags[i]] || 0x0;
    }
    // add user flags unless already already added
    for (i in user_flags) {
      if (user_flags[i][0] === '-') {
        continue;
      }
      if (default_flags.indexOf(user_flags[i]) >= 0) {
        continue;
      }
      flags |= ClientConstants[user_flags[i]] || 0x0;
    }
    return flags;
  }

  // A LOAD DATA LOCAL request would make the server read the pipelined
  // commands behind it as file contents, so pipelining never negotiates
  // LOCAL_FILES.
  static requestedPipelining(options) {
    const requested = options ? options.pipelining : undefined;
    if (requested === undefined || requested === null || requested === false) {
      return 0;
    }
    const depth =
      requested === true
        ? 32
        : typeof requested === 'string' && /^\d+$/.test(requested)
          ? Number(requested)
          : requested;
    if (!Number.isInteger(depth) || depth < 0) {
      throw new TypeError(
        'pipelining must be a boolean or a non-negative integer'
      );
    }
    return depth < 2 ? 0 : depth;
  }

  static pipeliningDepth(options, clientFlags) {
    if (clientFlags & ClientConstants.LOCAL_FILES) {
      return 0;
    }
    return ConnectionConfig.requestedPipelining(options);
  }

  static getDefaultFlags(options) {
    const defaultFlags = [
      'LONG_PASSWORD',
      'FOUND_ROWS',
      'LONG_FLAG',
      'CONNECT_WITH_DB',
      'ODBC',
      ...(ConnectionConfig.requestedPipelining(options) ? [] : ['LOCAL_FILES']),
      'IGNORE_SPACE',
      'PROTOCOL_41',
      'IGNORE_SIGPIPE',
      'TRANSACTIONS',
      'RESERVED',
      'SECURE_CONNECTION',
      'MULTI_RESULTS',
      'TRANSACTIONS',
      'SESSION_TRACK',
      'CONNECT_ATTRS',
      'CLIENT_QUERY_ATTRIBUTES',
    ];
    if (options && options.multipleStatements) {
      defaultFlags.push('MULTI_STATEMENTS');
    }
    defaultFlags.push('PLUGIN_AUTH');
    defaultFlags.push('PLUGIN_AUTH_LENENC_CLIENT_DATA');

    return defaultFlags;
  }

  static getCharsetNumber(charset) {
    const key = charset.toUpperCase();
    if (!Object.prototype.hasOwnProperty.call(Charsets, key)) {
      throw new TypeError(`Unknown charset '${charset}'`);
    }
    return Charsets[key];
  }

  static assertSupportedCharset(charsetNumber) {
    const charset = CharsetToEncoding[charsetNumber];
    if (unsupportedCharsets.has(charset)) {
      throw new TypeError(
        `Unsupported charset '${charset}': use a connection charset such as UTF8MB4, the server converts ${charset} columns itself`
      );
    }
    if (
      charsetNumber > MAX_HANDSHAKE_CHARSET_NUMBER &&
      !setNamesBeyondHandshake.has(charsetNumber)
    ) {
      throw new TypeError(`Unknown charset number '${charsetNumber}'`);
    }
  }

  static getHandshakeCharsetNumber(charsetNumber) {
    return charsetNumber > MAX_HANDSHAKE_CHARSET_NUMBER
      ? Charsets.UTF8MB4_UNICODE_CI
      : charsetNumber;
  }

  static getSetNamesQuery(charsetNumber) {
    return setNamesBeyondHandshake.get(charsetNumber);
  }

  static getSSLProfile(name) {
    if (!SSLProfiles) {
      SSLProfiles = require('./constants/ssl_profiles.js');
    }
    if (!Object.prototype.hasOwnProperty.call(SSLProfiles, name)) {
      throw new TypeError(`Unknown SSL profile '${name}'`);
    }
    return SSLProfiles[name];
  }

  // Expands a connection string, or the `uri` option, into plain options.
  // The caller's object is copied rather than filled in, so it can be reused
  // with another `uri`.
  static resolveOptions(options) {
    if (typeof options === 'string') {
      return ConnectionConfig.parseUrl(options);
    }
    if (!options || !options.uri) {
      return options;
    }
    const resolved = { ...options };
    const uriOptions = ConnectionConfig.parseUrl(options.uri);
    for (const key in uriOptions) {
      if (!Object.prototype.hasOwnProperty.call(uriOptions, key)) continue;
      if (resolved[key]) continue;
      resolved[key] = uriOptions[key];
    }
    return resolved;
  }

  static parseUrl(url) {
    const parsedUrl = new URL(url);
    const { hostname } = parsedUrl;
    const options = {
      host: decodeURIComponent(
        hostname.startsWith('[') ? hostname.slice(1, -1) : hostname
      ),
      port: parseInt(parsedUrl.port, 10),
      database: decodeURIComponent(parsedUrl.pathname.slice(1)),
      user: decodeURIComponent(parsedUrl.username),
      password: decodeURIComponent(parsedUrl.password),
    };
    for (const [key, value] of parsedUrl.searchParams) {
      if (key in options) {
        continue;
      }
      try {
        // Try to parse this as a JSON expression first
        options[key] = JSON.parse(value);
      } catch {
        // Otherwise assume it is a plain string
        options[key] = value;
      }
    }
    return options;
  }
}

module.exports = ConnectionConfig;
