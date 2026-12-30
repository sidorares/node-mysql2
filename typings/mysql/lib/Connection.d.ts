// This file was modified by Oracle on November 04, 2021.
// Type definitions and corresponding descriptions were introduced for the
// connection options relevant for multifactor authentication.
// Modifications copyright (c) 2021, Oracle and/or its affiliates.

import { KeyLike, RsaPublicKey } from 'crypto';
import { EventEmitter } from 'events';
import { Readable } from 'stream';
import { PxfObject } from 'tls';
import { Timezone } from 'sql-escaper';
import { Query, QueryError } from './protocol/sequences/Query.js';
import { Prepare, PrepareStatementInfo } from './protocol/sequences/Prepare.js';
import {
  OkPacket,
  FieldPacket,
  RowDataPacket,
  ResultSetHeader,
  OkPacketParams,
  ErrorPacketParams,
} from './protocol/packets/index.js';
import { Connection as PromiseConnection } from '../../../promise.js';
import { AuthPlugin } from './Auth.js';
import { QueryableBase } from './protocol/sequences/QueryableBase.js';
import { ExecutableBase } from './protocol/sequences/ExecutableBase.js';
import { TypeCast } from './parsers/typeCast.js';

export interface SslOptions {
  /**
   * A string or buffer holding the PFX or PKCS12 encoded private key, certificate and CA certificates
   */
  pfx?: string | Buffer | Array<string | Buffer | PxfObject>;

  /**
   * Either a string/buffer or list of strings/Buffers holding the PEM encoded private key(s) to use
   */
  key?: string | string[] | Buffer | Buffer[];

  /**
   * A string of passphrase for the private key or pfx
   */
  passphrase?: string;

  /**
   * A string/buffer or list of strings/Buffers holding the PEM encoded certificate(s)
   */
  cert?: string | string[] | Buffer | Buffer[];

  /**
   * Either a string/Buffer or list of strings/Buffers of PEM encoded CA certificates to trust.
   */
  ca?: string | string[] | Buffer | Buffer[];

  /**
   * Either a string/Buffer or list of strings/Buffers of PEM encoded CRLs (Certificate Revocation List)
   */
  crl?: string | string[] | Buffer | Buffer[];

  /**
   * A string describing the ciphers to use or exclude
   */
  ciphers?: string;

  /**
   * A colon-separated list of the groups offered for the key exchange, in order of preference, e.g. `'P-256'` or `'X25519:P-256'`
   */
  ecdhCurve?: string;

  /**
   * A colon-separated list of the signature algorithms offered to the server, e.g. `'ECDSA+SHA256:RSA-PSS+SHA256'`
   */
  sigalgs?: string;

  /**
   * A bitmask of `SSL_OP_*` flags from `crypto.constants` that changes the OpenSSL protocol behavior, e.g. `crypto.constants.SSL_OP_NO_TLSv1_2`
   */
  secureOptions?: number;

  /**
   * You can also connect to a MySQL server without properly providing the appropriate CA to trust. You should not do this.
   */
  rejectUnauthorized?: boolean;

  /**
   * Configure the minimum supported version of SSL, the default is TLSv1.2.
   */
  minVersion?: string;

  /**
   * Configure the maximum supported version of SSL, the default is TLSv1.3.
   */
  maxVersion?: string;

  /**
   * You can verify the server name identity presented on the server certificate when connecting to a MySQL server.
   * You should enable this but it is disabled by default right now for backwards compatibility.
   */
  verifyIdentity?: boolean;
}

export interface ConnectionOptions {
  /**
   * DECIMAL and NEWDECIMAL types will be returned as numbers if this option is set to `true` ( default: `false`).
   */
  decimalNumbers?: boolean;

  /**
   * The MySQL user to authenticate as
   */
  user?: string;

  /**
   * The password of that MySQL user
   */
  password?: string;

  /**
   * Alias for the MySQL user password. Makes a bit more sense in a multifactor authentication setup (see
   * "password2" and "password3")
   */
  password1?: string;

  /**
   * 2nd factor authentication password. Mandatory when the authentication policy for the MySQL user account
   * requires an additional authentication method that needs a password.
   * https://dev.mysql.com/doc/refman/8.0/en/multifactor-authentication.html
   */
  password2?: string;

  /**
   * 3rd factor authentication password. Mandatory when the authentication policy for the MySQL user account
   * requires two additional authentication methods and the last one needs a password.
   * https://dev.mysql.com/doc/refman/8.0/en/multifactor-authentication.html
   */
  password3?: string;

  /**
   * Name of the database to use for this connection
   */
  database?: string;

  /**
   * The charset for the connection. This is called 'collation' in the SQL-level of MySQL (like utf8mb4_unicode_ci).
   * A charset name (like utf8mb4) uses a fixed collation (utf8mb4_general_ci), not the server's default.
   * ARMSCII8, DEC8, EUCJPMS, GEOSTD8, KEYBCS2 and SWE7 are rejected with a TypeError: no available encoder
   * matches the server's table for them. Columns in those charsets still work over a UTF8MB4 connection.
   * A collation with an id above 255 (like utf8mb4_de_pb_0900_ai_ci) does not fit the handshake: the connection
   * authenticates with UTF8MB4_UNICODE_CI, then runs SET NAMES before it is ready, one extra round trip.
   * (Default: 'UTF8MB4_UNICODE_CI')
   */
  charset?: string;

  /**
   * The hostname of the database you are connecting to. (Default: localhost)
   */
  host?: string;

  /**
   * The port number to connect to. (Default: 3306)
   */
  port?: number;

  /**
   * The source IP address to use for TCP connection
   */
  localAddress?: string;

  /**
   * The path to a unix domain socket to connect to. When used host and port are ignored
   */
  socketPath?: string;

  /**
   * The timezone used to store local dates: 'local', 'Z', 'UTC' (the same as 'Z') or an offset such as '+05:30'.
   * (Default: 'local')
   */
  timezone?: Timezone;

  /**
   * The milliseconds before a timeout occurs during the initial connection to the MySQL server. (Default: 10 seconds)
   */
  connectTimeout?: number;

  /**
   * Stringify objects instead of converting to values. (Default: 'false')
   */
  stringifyObjects?: boolean;

  /**
   * Escape every value in a form that reads the same with or without the `NO_BACKSLASH_ESCAPES` SQL mode, whatever the server's status flags report. Enable it when the server may run in that mode. (Default: false)
   */
  noBackslashEscapes?: boolean;

  /**
   * Allow connecting to MySQL instances that ask for the old (insecure) authentication method. (Default: false)
   */
  insecureAuth?: boolean;

  /**
   * By specifying a function that returns a readable stream, an arbitrary stream can be sent when sending a local fs file.
   */
  infileStreamFactory?: (path: string) => Readable;

  /**
   * Determines if column values should be converted to native JavaScript types.
   *
   * @default true
   *
   * It is not recommended (and may go away / change in the future) to disable type casting, but you can currently do so on either the connection or query level.
   *
   * ---
   *
   * You can also specify a function to do the type casting yourself:
   * ```ts
   * (field: Field, next: () => unknown) => {
   *   return next();
   * }
   * ```
   *
   * ---
   *
   * **WARNING:**
   *
   * YOU MUST INVOKE the parser using one of these three field functions in your custom typeCast callback. They can only be called once:
   *
   * ```js
   * field.string();
   * field.buffer();
   * field.geometry();
   * ```

   * Which are aliases for:
   *
   * ```js
   * parser.parseLengthCodedString();
   * parser.parseLengthCodedBuffer();
   * parser.parseGeometryValue();
   * ```
   *
   * You can find which field function you need to use by looking at `RowDataPacket.prototype._typeCast`.
   */
  typeCast?: TypeCast;

  /**
   * A custom query format function
   */
  queryFormat?: (query: string, values: any) => void;

  /**
   * When dealing with big numbers (BIGINT and DECIMAL columns) in the database, you should enable this option
   * (Default: false).
   *
   * Also applies inside parsed JSON columns: integers that cannot be accurately represented with JavaScript
   * Number objects (beyond the [-2^53, +2^53] range) are returned as exact String objects instead of being
   * silently rounded by JSON.parse. Exactness inside JSON requires Node.js 22+ (JSON.parse source access);
   * older runtimes fall back to plain JSON.parse behaviour. Has no effect when jsonStrings is enabled, where
   * the raw JSON text (always exact) is returned instead.
   */
  supportBigNumbers?: boolean;

  /**
   * Enabling both supportBigNumbers and bigNumberStrings forces big numbers (BIGINT and DECIMAL columns) to be
   * always returned as JavaScript String objects (Default: false). Enabling supportBigNumbers but leaving
   * bigNumberStrings disabled will return big numbers as String objects only when they cannot be accurately
   * represented with [JavaScript Number objects](https://262.ecma-international.org/5.1/#sec-8.5)
   * (which happens when they exceed the [-2^53, +2^53] range), otherwise they will be returned as Number objects.
   * This option is ignored if supportBigNumbers is disabled.
   */
  bigNumberStrings?: boolean;

  /**
   * Force date types (TIMESTAMP, DATETIME, DATE) to be returned as strings rather then inflated into JavaScript Date
   * objects. Can be true/false or an array of type names to keep as strings.
   *
   * (Default: false)
   */
  dateStrings?: boolean | Array<'TIMESTAMP' | 'DATETIME' | 'DATE'>;

  /**
   * This will print all incoming and outgoing packets on stdout.
   * You can also restrict debugging to packet types by passing an array of types (strings) to debug;
   *
   * (Default: false)
   */
  debug?: any;

  /**
   * Generates stack traces on Error to include call site of library entrance ('long stack traces'). Slight
   * performance penalty for most calls. (Default: true)
   */
  trace?: boolean;

  /**
   * Allow multiple mysql statements per query. Be careful with this, it exposes you to SQL injection attacks. (Default: false)
   */
  multipleStatements?: boolean;

  /**
   * List of connection flags to use other than the default ones. It is also possible to blacklist default ones
   */
  flags?: Array<string>;

  /**
   * object with ssl parameters or a string containing name of ssl profile
   */
  ssl?: string | SslOptions;

  /**
   * Return each row as an array, not as an object.
   * This is useful when you have duplicate column names.
   * This can also be set in the `QueryOption` object to be applied per-query.
   */
  rowsAsArray?: boolean;

  /**
   * Enable keep-alive on the socket. (Default: true)
   */
  enableKeepAlive?: boolean;

  /**
   * If keep-alive is enabled users can supply an initial delay. (Default: 0)
   */
  keepAliveInitialDelay?: number;

  charsetNumber?: number;

  compress?: boolean;

  authSwitchHandler?: (data: any, callback: () => void) => any;

  connectAttributes?: { [param: string]: any };

  isServer?: boolean;

  /**
   * Maximum number of prepared statements cached per connection. The cache grows
   * as statements are prepared, and the least recently used statement is closed
   * once the limit is reached. Must be a positive integer.
   *
   * (Default: 16000)
   */
  maxPreparedStatements?: number;

  /**
   * Maximum size, in bytes, of a packet received from the server, including
   * one the server splits across several 16 MiB fragments. A larger packet
   * fails the connection with a fatal `ER_NET_PACKET_TOO_LARGE` error, so a
   * hostile server cannot exhaust the client's memory. Must be a positive
   * integer.
   *
   * (Default: 1073741824, the largest `max_allowed_packet` a MySQL server allows)
   */
  maxAllowedPacket?: number;

  /**
   * Experimental. Lets a connection write queued commands without waiting for
   * earlier results: `true` allows up to 32 commands in flight, a number sets
   * the limit (2 or more). Only `execute()` with an already prepared
   * statement, `prepare()` of ASCII SQL, and `query()` whose formatted SQL is
   * ASCII and the same in every escaping mode are pipelined, and only for
   * statements such as SELECT, INSERT, UPDATE or DELETE outside a
   * transaction. Session changes such as SET or USE, transaction statements
   * and anything else wait as before. Enabling it stops
   * advertising `LOCAL_FILES`, so `LOAD DATA LOCAL INFILE` is refused, and it
   * has no effect with an explicit `LOCAL_FILES` flag.
   * Commands are pipelined per connection: a pool still hands each connection
   * to one caller at a time.
   */
  pipelining?: boolean | number;

  /**
   * Allow `:name` placeholders, with their values passed as an object. This can also be set per-query.
   *
   * (Default: false)
   */
  namedPlaceholders?: boolean;

  /**
   * Keep columns that share a name apart when joining tables. If true, each row holds one nested object per table.
   * If a string (e.g. '_'), it separates the table and column names in each key, as in `users_id`.
   * This can also be set per-query.
   */
  nestTables?: boolean | string;

  passwordSha1?: string;

  pool?: any;

  stream?: any;

  /**
   * Connection string, e.g. `mysql://user:password@host:3306/database`. Options that are also set explicitly take
   * precedence over the ones in the string.
   */
  uri?: string;

  connectionLimit?: number;

  maxIdle?: number;

  idleTimeout?: number;

  Promise?: any;

  queueLimit?: number;

  waitForConnections?: boolean;

  /**
   * Parse rows without generating code at runtime, for environments that forbid `eval`, such as Cloudflare Workers.
   *
   * (Default: false)
   */
  disableEval?: boolean;

  /**
   * Enable the `mysql_clear_password` authentication plugin, which sends the
   * password in plaintext. Disabled by default for security — only enable
   * over secure connections (TLS/SSL).
   *
   * Providing a custom `mysql_clear_password` function via `authPlugins`
   * implicitly enables cleartext authentication without this flag.
   *
   * (Default: false)
   */
  enableCleartextPlugin?: boolean;

  /**
   * Allow the `caching_sha2_password` and `sha256_password` plugins to request
   * the server's RSA public key over a connection without TLS. The key cannot
   * be verified, so anyone on the network path can substitute their own and
   * recover the password. Prefer TLS (`ssl`) or a pinned `serverPublicKey`.
   *
   * Connections over TLS or a Unix socket never need this flag.
   *
   * (Default: false)
   */
  allowPublicKeyRetrieval?: boolean;

  /**
   * The server's trusted RSA public key (PEM), used by `caching_sha2_password`
   * and `sha256_password` to encrypt the password without requesting the key
   * from the server.
   */
  serverPublicKey?: RsaPublicKey | KeyLike;

  authPlugins?: {
    [key: string]: AuthPlugin;
  };

  /**
   * Force JSON to be returned as string
   *
   * (Default: false)
   */
  jsonStrings?: boolean;

  /**
   * Make `end()` on a pooled connection close it, instead of releasing it back to the pool with a warning.
   *
   * (Default: false)
   */
  gracefulEnd?: boolean;
}

export type ConnectionState =
  | 'disconnected'
  | 'protocol_handshake'
  | 'connected'
  | 'authenticated'
  | 'error';

declare class Connection extends QueryableBase(ExecutableBase(EventEmitter)) {
  config: ConnectionOptions;

  threadId: number;

  authorized: boolean;

  readonly state: ConnectionState;

  static createQuery<
    T extends
      | RowDataPacket[][]
      | RowDataPacket[]
      | OkPacket
      | OkPacket[]
      | ResultSetHeader,
  >(
    sql: string,
    callback?: (err: QueryError | null, result: T, fields: FieldPacket[]) => any
  ): Query;
  static createQuery<
    T extends
      | RowDataPacket[][]
      | RowDataPacket[]
      | OkPacket
      | OkPacket[]
      | ResultSetHeader,
  >(
    sql: string,
    values: any | any[] | { [param: string]: any },
    callback?: (err: QueryError | null, result: T, fields: FieldPacket[]) => any
  ): Query;

  beginTransaction(callback: (err: QueryError | null) => void): void;

  connect(callback?: (err: QueryError | null) => void): void;

  commit(callback?: (err: QueryError | null) => void): void;

  changeUser(
    options: ConnectionOptions,
    callback?: (err: QueryError | null) => void
  ): void;

  end(callback?: (err: QueryError | null) => void): void;
  end(options: any, callback?: (err: QueryError | null) => void): void;

  [Symbol.dispose](): void;

  destroy(): void;

  pause(): void;

  resume(): void;

  escape(value: any): string;

  escapeId(value: string): string;
  escapeId(values: string[]): string;

  format(sql: string, values?: any | any[] | { [param: string]: any }): string;

  on(event: string, listener: (...args: any[]) => void): this;

  rollback(callback: (err: QueryError | null) => void): void;

  prepare(
    sql: string,
    callback?: (err: QueryError | null, statement: PrepareStatementInfo) => any
  ): Prepare;

  unprepare(sql: string): PrepareStatementInfo;

  serverHandshake(args: any): any;

  promise(promiseImpl?: PromiseConstructor): PromiseConnection;

  ping(callback?: (err: QueryError | null) => any): void;

  reset(callback?: (err: QueryError | null) => any): void;

  writeOk(args?: OkPacketParams): void;

  writeError(args?: ErrorPacketParams): void;

  writeEof(warnings?: number, statusFlags?: number): void;

  writeTextResult(rows?: Array<any>, columns?: Array<any>): void;

  writePacket(packet: any): void;

  sequenceId: number;
}

export { Connection };
