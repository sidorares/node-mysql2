// This file was modified by Oracle on June 1, 2021.
// The changes involve new logic to handle an additional ERR Packet sent by
// the MySQL server when the connection is closed unexpectedly.
// Modifications copyright (c) 2021, Oracle and/or its affiliates.

// This file was modified by Oracle on June 17, 2021.
// The changes involve logic to ensure the socket connection is closed when
// there is a fatal error.
// Modifications copyright (c) 2021, Oracle and/or its affiliates.

// This file was modified by Oracle on September 21, 2021.
// The changes involve passing additional authentication factor passwords
// to the ChangeUser Command instance.
// Modifications copyright (c) 2021, Oracle and/or its affiliates.

'use strict';

const Net = require('net');
const sharedLookup = require('../shared_lookup.js');
const Tls = require('tls');
const Timers = require('timers');
const EventEmitter = require('events').EventEmitter;
const Readable = require('stream').Readable;
const Queue = require('../ring_queue.js');
const SqlString = require('sql-escaper');
const PacketParser = require('../packet_parser.js');
const Packets = require('../packets/index.js');
const Commands = require('../commands/index.js');
const ConnectionConfig = require('../connection_config.js');
const {
  READ_CLIENT_CHARSET_SQL,
  clientCharsetNumberOf,
} = require('../client_charset.js');
const TlsSessionSlot = require('../tls_session_cache.js');
const { getSecureContext } = require('../tls_secure_context.js');
const createStatementCache = require('../statement_cache.js');
const CharsetToEncoding = require('../constants/charset_encodings.js');
const ServerStatus = require('../constants/server_status.js');
const Pipelining = require('../pipelining.js');
const { NO_BACKSLASH_ESCAPES, BACKSLASH_ESCAPES } = require('../sql_mode.js');
const {
  traceCallback,
  tracePromise,
  getServerContext,
  shouldTrace,
  queryChannel,
  executeChannel,
  connectChannel,
} = require('../tracing.js');

let _connectionId = 0;

const statementTraceContext = (config, sql, values) => {
  const server = getServerContext(config);

  return {
    query: sql,
    values,
    database: config.database || '',
    serverAddress: server.serverAddress,
    serverPort: server.serverPort,
  };
};

class BaseConnection extends EventEmitter {
  constructor(opts) {
    super();
    this.config = opts.config;
    // TODO: fill defaults
    // if no params, connect to /var/lib/mysql/mysql.sock ( /tmp/mysql.sock on OSX )
    // if host is given, connect to host:3306
    // TODO: use `/usr/local/mysql/bin/mysql_config --socket` output? as default socketPath
    // if there is no host/port and no socketPath parameters?
    if (!opts.config.stream) {
      if (opts.config.socketPath) {
        this.stream = Net.connect(opts.config.socketPath);
      } else {
        this.stream = this.config.ssl
          ? Net.connect({
              port: opts.config.port,
              host: opts.config.host,
              lookup: sharedLookup,
            })
          : Net.connect({
              port: opts.config.port,
              host: opts.config.host,
              lookup: sharedLookup,
              onread: {
                buffer: Buffer.allocUnsafe(65536),
                callback: (nread, buffer) => {
                  const chunk = Buffer.allocUnsafe(nread);
                  buffer.copy(chunk, 0, 0, nread);
                  this._onSocketData(chunk);
                },
              },
            });

        // Optionally enable keep-alive on the socket.
        if (this.config.enableKeepAlive) {
          this.stream.on('connect', () => {
            this.stream.setKeepAlive(true, this.config.keepAliveInitialDelay);
          });
        }

        // Enable TCP_NODELAY flag. This is needed so that the network packets
        // are sent immediately to the server
        this.stream.setNoDelay(true);
      }
      // if stream is a function, treat it as "stream agent / factory"
    } else if (typeof opts.config.stream === 'function') {
      this.stream = opts.config.stream(opts);
    } else {
      this.stream = opts.config.stream;
    }

    this._internalId = _connectionId++;
    this._commands = new Queue();
    this._pipelinedCount = 0;
    this._fillingPipeline = false;
    this._pipelineRefillRequested = false;
    this._pipelineFillScheduled = false;
    this._adoptServerSequenceId = false;
    this._command = null;
    this._paused = false;
    this._paused_packets = new Queue();
    this._statements = createStatementCache(this.config.maxPreparedStatements);
    this.serverCapabilityFlags = 0;
    this.serverStatus = 0;
    this._sqlModeOverride = null;
    this._clientCharsetUnknown = false;
    this._isMariaDB = false;
    this._mariadbExtendedMetadata = false;
    this.authorized = false;
    this.sequenceId = 0;
    this.compressedSequenceId = 0;
    this.threadId = null;
    this._handshakePacket = null;
    this._fatalError = null;
    this._protocolError = null;
    this.clientEncoding = CharsetToEncoding[this.config.charsetNumber];
    this.stream.on('error', this._handleNetworkError.bind(this));
    // see https://gist.github.com/khoomeister/4985691#use-that-instead-of-bind
    this.packetParser = new PacketParser(
      (p) => {
        this.handlePacket(p);
      },
      4,
      this._packetParserOptions()
    );
    this.stream.on('data', (data) => this._onSocketData(data));
    this.stream.on('end', () => {
      // emit the end event so that the pooled connection can close the connection
      this.emit('end');
    });
    this.stream.on('close', () => {
      // we need to set this flag everywhere where we want connection to close
      if (this._closing) {
        return;
      }
      if (!this._protocolError) {
        // no particular error message before disconnect
        this._protocolError = new Error(
          'Connection lost: The server closed the connection.'
        );
        this._protocolError.fatal = true;
        this._protocolError.code = 'PROTOCOL_CONNECTION_LOST';
      }
      this._notifyError(this._protocolError);
    });
    let handshakeCommand;
    if (!this.config.isServer) {
      handshakeCommand = new Commands.ClientHandshake(this.config.clientFlags);
      handshakeCommand.on('end', () => {
        if (this.connectTimeout) {
          Timers.clearTimeout(this.connectTimeout);
          this.connectTimeout = null;
        }
        // this happens when handshake finishes early either because there was
        // some fatal error or the server sent an error packet instead of
        // an hello packet (for example, 'Too many connections' error)
        if (
          !handshakeCommand.handshake ||
          this._fatalError ||
          this._protocolError
        ) {
          return;
        }
        this._handshakePacket = handshakeCommand.handshake;
        this.threadId = handshakeCommand.handshake.connectionId;
        this.emit('connect', handshakeCommand.handshake);
      });
      handshakeCommand.on('error', (err) => {
        this._closing = true;
        this._notifyError(err);
      });
      this.addCommand(handshakeCommand);

      // Trace the connection handshake
      if (shouldTrace(connectChannel)) {
        const config = this.config;
        tracePromise(
          connectChannel,
          () =>
            new Promise((resolve, reject) => {
              let onConnect, onError;
              onConnect = (param) => {
                this.removeListener('error', onError);
                resolve(param);
              };
              onError = (err) => {
                this.removeListener('connect', onConnect);
                reject(err);
              };
              this.once('connect', onConnect);
              this.once('error', onError);
            }),
          () => {
            const server = getServerContext(config);
            return {
              database: config.database || '',
              serverAddress: server.serverAddress,
              serverPort: server.serverPort,
              user: config.user || '',
            };
          }
        ).catch(() => {
          // errors are already handled by the handshake error listener
        });
      }
    }
    // in case there was no initial handshake but we need to read string, assume it utf-8
    // most common example: "Too many connections" error ( packet is sent immediately on connection attempt, we don't know server encoding yet)
    // will be overwritten with actual encoding value as soon as server handshake packet is received
    this.serverEncoding = 'utf8';
    if (this.config.connectTimeout) {
      const timeoutHandler = this._handleTimeoutError.bind(this);
      this.connectTimeout = Timers.setTimeout(
        timeoutHandler,
        this.config.connectTimeout
      );
    }
  }

  _addCommandClosedState(cmd) {
    const err = new Error(
      "Can't add new command when connection is in closed state"
    );
    err.fatal = true;
    if (cmd.onResult) {
      cmd.onResult(err);
    } else {
      this.emit('error', err);
    }
  }

  _handleFatalError(err) {
    err.fatal = true;
    // stop receiving packets
    this.stream.removeAllListeners('data');
    this.addCommand = this._addCommandClosedState;
    this.write = () => {
      this.emit('error', new Error("Can't write in closed state"));
    };
    this._notifyError(err);
    this._fatalError = err;
  }

  _packetParserOptions() {
    return {
      maxAllowedPacket: this.config.maxAllowedPacket,
      onError: (err) => {
        this._handleFatalError(err);
        this.stream.destroy();
      },
    };
  }

  _handleNetworkError(err) {
    if (this.connectTimeout) {
      Timers.clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
    // Do not throw an error when a connection ends with a RST,ACK packet
    if (err.code === 'ECONNRESET' && this._closing) {
      return;
    }
    this._handleFatalError(err);
  }

  _handleTimeoutError() {
    if (this.connectTimeout) {
      Timers.clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
    this.stream.destroy && this.stream.destroy();
    const err = new Error('connect ETIMEDOUT');
    err.errorno = 'ETIMEDOUT';
    err.code = 'ETIMEDOUT';
    err.syscall = 'connect';
    this._handleNetworkError(err);
  }

  // notify all commands in the queue and bubble error as connection "error"
  // called on stream error or unexpected termination
  _notifyError(err) {
    if (this.connectTimeout) {
      Timers.clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
    // prevent from emitting 'PROTOCOL_CONNECTION_LOST' after EPIPE or ECONNRESET
    if (this._fatalError) {
      return;
    }
    let command;
    // if there is no active command, notify connection
    // if there are commands and all of them have callbacks, pass error via callback
    let bubbleErrorToConnection = !this._command;
    if (this._command && this._command.onResult) {
      this._command.onResult(err);
      this._command = null;
      // connection handshake is special because we allow it to be implicit
      // if error happened during handshake, but there are others commands in queue
      // then bubble error to other commands and not to connection
    } else if (!(
      this._command &&
      this._command.constructor === Commands.ClientHandshake &&
      this._commands.length > 0
    )) {
      bubbleErrorToConnection = true;
    }
    this._pipelinedCount = 0;
    while ((command = this._commands.shift())) {
      if (command.onResult) {
        command.onResult(err);
      } else {
        bubbleErrorToConnection = true;
      }
    }
    // notify connection if some commands in the queue did not have callbacks
    // or if this is pool connection ( so it can be removed from pool )
    if (bubbleErrorToConnection || this._pool) {
      this.emit('error', err);
    }
    // close connection after emitting the event in case of a fatal error
    if (err.fatal) {
      this.close();
    }
  }

  _onSocketData(data) {
    // Server-side connections do not run ClientHandshake.
    if (this.connectTimeout && this.config.isServer) {
      Timers.clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
    this.packetParser.execute(data);
  }

  write(buffer) {
    const result = this.stream.write(buffer, (err) => {
      if (err) {
        this._handleNetworkError(err);
      }
    });

    if (!result) {
      this.stream.emit('pause');
    }
  }

  // http://dev.mysql.com/doc/internals/en/sequence-id.html
  //
  // The sequence-id is incremented with each packet and may wrap around.
  // It starts at 0 and is reset to 0 when a new command
  // begins in the Command Phase.
  // http://dev.mysql.com/doc/internals/en/example-several-mysql-packets.html
  _resetSequenceId() {
    this.sequenceId = 0;
    this.compressedSequenceId = 0;
  }

  _bumpCompressedSequenceId(numPackets) {
    this.compressedSequenceId += numPackets;
    this.compressedSequenceId %= 256;
  }

  _bumpSequenceId(numPackets) {
    this.sequenceId += numPackets;
    this.sequenceId %= 256;
  }

  _verifySequenceId(packet) {
    if (this.sequenceId !== packet.sequenceId) {
      this._warnPacketsOutOfOrder(this.sequenceId, packet.sequenceId);
    }
  }

  _warnPacketsOutOfOrder(expected, received) {
    const err = new Error(
      `Warning: got packets out of order. Expected ${expected} but received ${received}`
    );
    err.expected = expected;
    err.received = received;
    this.emit('warn', err); // REVIEW
    console.error(err.message);
  }

  writePacket(packet) {
    const MAX_PACKET_LENGTH = 16777215;
    const length = packet.length();
    let chunk, offset, header;
    if (length < MAX_PACKET_LENGTH) {
      packet.writeHeader(this.sequenceId);
      if (this.config.debug) {
        console.log(
          `${this._internalId} ${this.connectionId} <== ${this._command._commandName}#${this._command.stateName()}(${[this.sequenceId, packet._name, packet.length()].join(',')})`
        );
        console.log(
          `${this._internalId} ${this.connectionId} <== ${packet.buffer.toString('hex')}`
        );
      }
      this._bumpSequenceId(1);
      this.write(packet.buffer);
    } else {
      if (this.config.debug) {
        console.log(
          `${this._internalId} ${this.connectionId} <== Writing large packet, raw content not written:`
        );
        console.log(
          `${this._internalId} ${this.connectionId} <== ${this._command._commandName}#${this._command.stateName()}(${[this.sequenceId, packet._name, packet.length()].join(',')})`
        );
      }
      for (offset = 4; offset <= length; offset += MAX_PACKET_LENGTH) {
        chunk = packet.buffer.slice(offset, offset + MAX_PACKET_LENGTH);
        if (chunk.length === MAX_PACKET_LENGTH) {
          header = Buffer.from([0xff, 0xff, 0xff, this.sequenceId]);
        } else {
          header = Buffer.from([
            chunk.length & 0xff,
            (chunk.length >> 8) & 0xff,
            (chunk.length >> 16) & 0xff,
            this.sequenceId,
          ]);
        }
        this._bumpSequenceId(1);
        this.write(header);
        this.write(chunk);
      }
    }
  }

  // 0.11+ environment
  startTLS(onSecure) {
    if (this.config.debug) {
      console.log('Upgrading connection to TLS');
    }
    const secureContext = getSecureContext(this.config.ssl);
    const rejectUnauthorized = this.config.ssl.rejectUnauthorized;
    const verifyIdentity = this.config.ssl.verifyIdentity;
    const servername = Net.isIP(this.config.host)
      ? undefined
      : this.config.host;

    const sessionSlot = new TlsSessionSlot(
      this.config.ssl,
      this.config.host,
      this.config.port,
      rejectUnauthorized,
      verifyIdentity
    );
    let secureEstablished = false;
    let peerAccepted = false;
    let issuedSession = null;
    this.stream.removeAllListeners('data');
    const secureSocket = Tls.connect(
      {
        rejectUnauthorized,
        requestCert: rejectUnauthorized,
        checkServerIdentity: verifyIdentity
          ? Tls.checkServerIdentity
          : function () {
              return undefined;
            },
        secureContext,
        session: sessionSlot.get(),
        isServer: false,
        socket: this.stream,
        servername,
      },
      () => {
        secureEstablished = true;
        if (rejectUnauthorized && !secureSocket.isSessionReused()) {
          if (typeof servername === 'string' && verifyIdentity) {
            const cert = secureSocket.getPeerCertificate(true);
            const serverIdentityCheckError = Tls.checkServerIdentity(
              servername,
              cert
            );
            if (serverIdentityCheckError) {
              sessionSlot.delete();
              onSecure(serverIdentityCheckError);
              return;
            }
          }
        }
        peerAccepted = true;
        if (issuedSession !== null) {
          sessionSlot.set(issuedSession);
        }
        onSecure();
      }
    );
    secureSocket.on('session', (session) => {
      if (peerAccepted) {
        sessionSlot.set(session);
      } else {
        issuedSession = session;
      }
    });
    // error handler for secure socket
    secureSocket.on('error', (err) => {
      if (secureEstablished) {
        this._handleNetworkError(err);
      } else {
        sessionSlot.delete();
        onSecure(err);
      }
    });
    secureSocket.on('data', (data) => {
      this.packetParser.execute(data);
    });
    this.stream = secureSocket;
  }

  protocolError(message, code) {
    // Starting with MySQL 8.0.24, if the client closes the connection
    // unexpectedly, the server will send a last ERR Packet, which we can
    // safely ignore.
    // https://dev.mysql.com/worklog/task/?id=12999
    if (this._closing) {
      return;
    }

    const err = new Error(message);
    err.fatal = true;
    err.code = code || 'PROTOCOL_ERROR';
    this.emit('error', err);
  }

  get state() {
    // Error state has highest priority
    if (this._fatalError || this._protocolError) {
      return 'error';
    }

    // Closing state has second priority
    if (this._closing || (this.stream && this.stream.destroyed)) {
      return 'disconnected';
    }

    // Authenticated state has third priority
    if (this.authorized) {
      return 'authenticated';
    }

    // Connected state: handshake completed but not yet authorized
    // This matches the original mysql driver's 'connected' state
    if (this._handshakePacket) {
      return 'connected';
    }

    // Protocol handshake state: connection established, handshake in progress
    if (this.stream && !this.stream.destroyed) {
      return 'protocol_handshake';
    }

    // Default: not connected
    return 'disconnected';
  }

  get fatalError() {
    return this._fatalError;
  }

  handlePacket(packet) {
    if (this._paused) {
      // the parser reuses its packet instance; keep a stable copy when
      // queueing for later
      this._paused_packets.push(packet ? packet.clone() : packet);
      return;
    }
    if (this.config.debug) {
      if (packet) {
        console.log(
          ` raw: ${packet.buffer
            .slice(packet.offset, packet.offset + packet.length())
            .toString('hex')}`
        );
        console.trace();
        const commandName = this._command
          ? this._command._commandName
          : '(no command)';
        const stateName = this._command
          ? this._command.stateName()
          : '(no command)';
        console.log(
          `${this._internalId} ${this.connectionId} ==> ${commandName}#${stateName}(${[packet.sequenceId, packet.type(), packet.length()].join(',')})`
        );
      }
    }
    if (!this._command) {
      const marker = packet.peekByte();
      // If it's an Err Packet, we should use it.
      if (marker === 0xff) {
        const error = Packets.Error.fromPacket(packet);
        this.protocolError(error.message, error.code);
      } else {
        // Otherwise, it means it's some other unexpected packet.
        this.protocolError(
          'Unexpected packet while no commands in the queue',
          'PROTOCOL_UNEXPECTED_PACKET'
        );
      }
      this.close();
      return;
    }
    if (packet) {
      // Note: when server closes connection due to inactivity, Err packet ER_CLIENT_INTERACTION_TIMEOUT from MySQL 8.0.24, sequenceId will be 0
      if (this._adoptServerSequenceId) {
        this._adoptServerSequenceId = false;
        this.sequenceId = packet.sequenceId;
      }
      this._verifySequenceId(packet);
      this._bumpSequenceId(packet.numPackets);
    }
    try {
      if (this._fatalError) {
        // skip remaining packets after client is in the error state
        return;
      }
      let done = this._command.execute(packet, this);
      if (!done) {
        return;
      }
      while (done) {
        this._command = this._nextCommand(this._command);
        if (!this._command) {
          return;
        }
        if (this._command._pipelinedSequenceId !== undefined) {
          this._pipelinedCount--;
          this.sequenceId = this._command._pipelinedSequenceId;
          this._adoptServerSequenceId = true;
          if (this._command._pipelinedTimeout) {
            this._command._pipelinedTimeout = false;
            this._command._setTimeout();
          }
          break;
        }
        this.sequenceId = 0;
        this.compressedSequenceId = 0;
        if (this._paused) {
          this._paused_packets.push(undefined);
          return;
        }
        if (this._fatalError) {
          return;
        }
        done = this._command.execute(undefined, this);
      }
      if (this.config.pipelining) {
        this._fillPipeline();
      }
    } catch (err) {
      this._handleFatalError(err);
      this.stream.destroy();
    }
  }

  _nextCommand(finishedCommand) {
    if (!this._clientCharsetUnknown) {
      return this._commands.shift();
    }
    if (finishedCommand._readsClientCharset) {
      const err = new Error(
        'Could not determine the character_set_client of the session, so values cannot be escaped safely'
      );
      err.code = 'CLIENT_CHARSET_UNKNOWN';
      throw err;
    }
    if (this._pipelinedCount > 0) {
      return this._commands.shift();
    }
    return this._readClientCharsetCommand();
  }

  _readClientCharsetCommand() {
    const command = new Commands.Query({
      sql: READ_CLIENT_CHARSET_SQL,
      rowsAsArray: true,
      nestTables: false,
      typeCast: (_field, next) => next(),
    });
    command._readsClientCharset = true;
    command.on('result', (row) => {
      const charsetNumber = Array.isArray(row)
        ? clientCharsetNumberOf(row[0], this.config.charsetNumber)
        : undefined;
      if (charsetNumber !== undefined) {
        this.config.charsetNumber = charsetNumber;
        this._clientCharsetUnknown = false;
      }
    });
    command.on('error', () => {});
    return command;
  }

  addCommand(cmd) {
    if (this.config.debug) {
      const commandName = cmd.constructor.name;
      console.log(`Add command: ${commandName}`);
      cmd._commandName = commandName;
    }
    if (!this._command) {
      this._command = cmd;
      this.handlePacket();
    } else {
      this._commands.push(cmd);
      if (this.config.pipelining) {
        this._fillPipelineAfterCaller();
      }
    }
    return cmd;
  }

  _fillPipelineAfterCaller() {
    if (this._pipelineFillScheduled) {
      return;
    }
    this._pipelineFillScheduled = true;
    process.nextTick(() => {
      this._pipelineFillScheduled = false;
      this._fillPipeline();
    });
  }

  _isSessionNeutral(cmd) {
    if (cmd instanceof Commands.Query) {
      return Pipelining.isSessionNeutral(
        cmd.sql,
        this.config.multipleStatements
      );
    }
    if (cmd instanceof Commands.Execute) {
      return Pipelining.isSessionNeutral(
        cmd.statement.query,
        this.config.multipleStatements
      );
    }
    return cmd instanceof Commands.Prepare;
  }

  _canPipeline(cmd) {
    if (cmd instanceof Commands.CloseStatement) {
      return true;
    }
    if (cmd._batch !== undefined && cmd._batch.open) {
      return (
        cmd instanceof Commands.Query &&
        this._isFormattedForEverySqlMode(cmd) &&
        Pipelining.isCharsetIndependent(cmd.sql)
      );
    }
    if (cmd instanceof Commands.Execute) {
      return Boolean(cmd.statement) && this._isSessionNeutral(cmd);
    }
    if (cmd instanceof Commands.Query) {
      if (cmd._pipelinable === undefined) {
        cmd._pipelinable =
          this._isFormattedForEverySqlMode(cmd) &&
          Pipelining.isCharsetIndependent(cmd.sql) &&
          this._isSessionNeutral(cmd);
      }
      return cmd._pipelinable;
    }
    return (
      cmd instanceof Commands.Prepare &&
      Pipelining.isCharsetIndependent(cmd.query)
    );
  }

  _isFormattedForEverySqlMode(query) {
    if (typeof this.config.queryFormat === 'function') {
      return false;
    }
    if (this.config.noBackslashEscapes) {
      return true;
    }
    return (
      query._formattedSql !== null &&
      query._sqlForOtherMode === query._formattedSql
    );
  }

  _acceptsPipelinedCommands() {
    const head = this._command;
    return (
      Boolean(head) &&
      this.authorized &&
      !this._closing &&
      !this._fatalError &&
      !this._paused &&
      ((head._batch !== undefined && head._batch.open) ||
        (!Pipelining.isTransactionOpen(this.serverStatus) &&
          (head instanceof Commands.Query ||
            head instanceof Commands.Execute ||
            head instanceof Commands.Prepare) &&
          this._isSessionNeutral(head)))
    );
  }

  transactionBatch(statements, cb) {
    for (const statement of statements) {
      if (
        !Pipelining.isSessionNeutral(
          statement.sql,
          this.config.multipleStatements
        )
      ) {
        process.nextTick(
          cb,
          new Error(`Not allowed in a transaction batch: ${statement.sql}`)
        );
        return;
      }
    }
    const batch = { open: true };
    const results = new Array(statements.length);
    let failure = null;
    let pending = statements.length + 1;
    const settle = () => {
      if (--pending > 0) {
        return;
      }
      batch.open = false;
      this.query(failure ? 'ROLLBACK' : 'COMMIT', (err) =>
        cb(failure || err || null, failure ? undefined : results)
      );
    };
    const begin = this.query('START TRANSACTION', (err) => {
      failure = failure || err;
      settle();
    });
    begin._batch = batch;
    statements.forEach((statement, i) => {
      const cmd = this.query(statement.sql, statement.values, (err, rows) => {
        failure = failure || err;
        results[i] = rows;
        settle();
      });
      cmd._batch = batch;
    });
    this._fillPipeline();
  }

  _fillPipeline() {
    if (this._fillingPipeline) {
      this._pipelineRefillRequested = true;
      return;
    }
    this._fillingPipeline = true;
    try {
      do {
        this._pipelineRefillRequested = false;
        this._writePipelinedCommands();
      } while (this._pipelineRefillRequested);
    } finally {
      this._fillingPipeline = false;
    }
  }

  _writePipelinedCommands() {
    if (!this._acceptsPipelinedCommands()) {
      return;
    }
    while (
      this._pipelinedCount < this._commands.length &&
      this._pipelinedCount + 1 < this.config.pipelining &&
      !this._closing &&
      !this._fatalError &&
      !this._paused
    ) {
      const cmd = this._commands.get(this._pipelinedCount);
      if (!this._canPipeline(cmd)) {
        return;
      }
      this._corkForTick();
      const headSequenceId = this.sequenceId;
      const headCompressedSequenceId = this.compressedSequenceId;
      let done;
      try {
        done = cmd.execute(null, this);
      } catch (err) {
        this._handleFatalError(err);
        this.stream.destroy();
        return;
      }
      const sentSequenceId = this.sequenceId;
      this.sequenceId = headSequenceId;
      this.compressedSequenceId = headCompressedSequenceId;
      if (done) {
        this._commands.removeOne(this._pipelinedCount);
        continue;
      }
      cmd._pipelinedSequenceId = sentSequenceId;
      if (cmd.queryTimeout) {
        clearTimeout(cmd.queryTimeout);
        cmd.queryTimeout = null;
        cmd._pipelinedTimeout = true;
      }
      this._pipelinedCount++;
    }
  }

  _corkForTick() {
    if (this._pipelineCorked || typeof this.stream.cork !== 'function') {
      return;
    }
    this._pipelineCorked = true;
    this.stream.cork();
    process.nextTick(() => {
      this._pipelineCorked = false;
      this.stream.uncork();
    });
  }

  format(sql, values, namedPlaceholders) {
    if (typeof this.config.queryFormat === 'function') {
      return this.config.queryFormat.call(
        this,
        sql,
        values,
        this.config.timezone
      );
    }
    const opts = {
      sql: sql,
      values: values,
    };
    if (typeof namedPlaceholders !== 'undefined') {
      opts.namedPlaceholders = namedPlaceholders;
    }
    this._resolveNamedPlaceholders(opts);
    return SqlString.format(
      opts.sql,
      opts.values,
      this.config.stringifyObjects,
      this.config.timezone,
      this._sqlMode()
    );
  }

  escape(value) {
    return SqlString.escape(
      value,
      false,
      this.config.timezone,
      this._sqlMode()
    );
  }

  _sqlMode() {
    if (this._sqlModeOverride !== null) {
      return this._sqlModeOverride;
    }
    return this.config.noBackslashEscapes ||
      this.serverStatus & ServerStatus.SERVER_STATUS_NO_BACKSLASH_ESCAPES
      ? NO_BACKSLASH_ESCAPES
      : BACKSLASH_ESCAPES;
  }

  _formatForSqlMode(sqlMode, sql, values, namedPlaceholders) {
    const outerSqlModeOverride = this._sqlModeOverride;
    this._sqlModeOverride = sqlMode;
    try {
      return this.format(sql, values, namedPlaceholders);
    } finally {
      this._sqlModeOverride = outerSqlModeOverride;
    }
  }

  escapeId(value) {
    return SqlString.escapeId(value, false);
  }

  raw(sql) {
    return SqlString.raw(sql);
  }

  _resolveNamedPlaceholders(options) {
    if (typeof options.namedPlaceholders === 'undefined') {
      options.namedPlaceholders = this.config.namedPlaceholders;
    }
    if (!options.namedPlaceholders || Array.isArray(options.values)) {
      return;
    }
    const positional = SqlString.toPositional(
      options.sql,
      options.values,
      this._sqlMode()
    );
    options.sql = positional.sql;
    options.values = positional.values;
  }

  query(sql, values, cb) {
    let cmdQuery;
    if (sql.constructor === Commands.Query) {
      cmdQuery = sql;
    } else {
      cmdQuery = BaseConnection.createQuery(sql, values, cb, this.config);
    }
    this._resolveNamedPlaceholders(cmdQuery);
    const unformattedSql = cmdQuery.sql;
    const queryValues = cmdQuery.values !== undefined ? cmdQuery.values : [];
    const sqlMode = this._sqlMode();
    cmdQuery.sql = this.format(
      unformattedSql,
      queryValues,
      cmdQuery.namedPlaceholders
    );
    if (
      this._command &&
      typeof this.config.queryFormat !== 'function' &&
      !this.config.noBackslashEscapes
    ) {
      cmdQuery._formattedSql = cmdQuery.sql;
      cmdQuery._formatSqlMode = sqlMode;
      try {
        cmdQuery._sqlForOtherMode = this._formatForSqlMode(
          sqlMode === NO_BACKSLASH_ESCAPES
            ? BACKSLASH_ESCAPES
            : NO_BACKSLASH_ESCAPES,
          unformattedSql,
          queryValues,
          cmdQuery.namedPlaceholders
        );
      } catch (error) {
        cmdQuery._sqlForOtherModeError = error;
      }
    }
    const traceContext = () => {
      cmdQuery._traceContext = statementTraceContext(
        this.config,
        cmdQuery.sql,
        cmdQuery.values
      );
      return cmdQuery._traceContext;
    };

    if (cmdQuery.onResult) {
      // Callback mode: traceCallback wraps the callback with tracing lifecycle, or calls through directly when no subscribers are registered
      traceCallback(
        queryChannel,
        (wrappedCb) => {
          cmdQuery.onResult = wrappedCb;
          this.addCommand(cmdQuery);
        },
        0,
        traceContext,
        null,
        cmdQuery.onResult
      );
    } else if (shouldTrace(queryChannel)) {
      // Event-emitter mode: tracePromise wraps the async lifecycle
      tracePromise(
        queryChannel,
        () =>
          new Promise((resolve, reject) => {
            cmdQuery.once('error', reject);
            cmdQuery.once('end', () => resolve());
            this.addCommand(cmdQuery);
          }),
        traceContext
      ).catch(() => {
        // errors are already emitted on the command
      });
    } else {
      this.addCommand(cmdQuery);
    }

    return cmdQuery;
  }

  pause() {
    this._paused = true;
    this.stream.pause();
  }

  resume() {
    let packet;
    this._paused = false;
    while ((packet = this._paused_packets.shift())) {
      this.handlePacket(packet);
      // don't resume if packet handler paused connection
      if (this._paused) {
        return;
      }
    }
    this.stream.resume();
  }

  // TODO: named placeholders support
  prepare(options, cb) {
    if (typeof options === 'string') {
      options = { sql: options };
    }
    return this.addCommand(new Commands.Prepare(options, cb));
  }

  unprepare(sql) {
    let options = {};
    if (typeof sql === 'object') {
      options = sql;
    } else {
      options.sql = sql;
    }
    const key = BaseConnection.statementKey(options);
    const stmt = this._statements.get(key);
    if (stmt) {
      this._statements.delete(key);
      stmt.close();
    }
    return stmt;
  }

  execute(sql, values, cb) {
    let options = {
      infileStreamFactory: this.config.infileStreamFactory,
    };
    if (typeof sql === 'object') {
      // execute(options, cb)
      options = {
        ...options,
        ...sql,
        sql: sql.sql,
        values: sql.values,
      };
      if (typeof values === 'function') {
        cb = values;
      } else {
        options.values = options.values || values;
      }
    } else if (typeof values === 'function') {
      // execute(sql, cb)
      cb = values;
      options.sql = sql;
      options.values = undefined;
    } else {
      // execute(sql, values, cb)
      options.sql = sql;
      options.values = values;
    }
    this._resolveNamedPlaceholders(options);
    // check for values containing undefined
    if (options.values) {
      //If namedPlaceholder is not enabled and object is passed as bind parameters
      if (!Array.isArray(options.values)) {
        throw new TypeError(
          'Bind parameters must be array if namedPlaceholders parameter is not enabled'
        );
      }
      options.values.forEach((val) => {
        if (val === undefined) {
          throw new TypeError(
            'Bind parameters must not contain undefined. To pass SQL NULL specify JS null'
          );
        }
        if (typeof val === 'function') {
          throw new TypeError(
            'Bind parameters must not contain function(s). To pass the body of a function as a string call .toString() first'
          );
        }
      });
    }
    const executeCommand = new Commands.Execute(options, cb);

    const prepareAndExecute = (errorCb) => {
      const prepareCommand = new Commands.Prepare(options, (err, stmt) => {
        if (err) {
          // skip execute command if prepare failed
          executeCommand.start = function () {
            return null;
          };
          errorCb(err);
          executeCommand.emit('end');
          return;
        }
        executeCommand.statement = stmt;
      });
      prepareCommand.useCache = true;
      this.addCommand(prepareCommand);
      this.addCommand(executeCommand);
    };

    const traceContext = () =>
      statementTraceContext(this.config, options.sql, options.values);

    if (executeCommand.onResult) {
      // Callback mode: traceCallback wraps the callback with tracing lifecycle, or calls through directly when no subscribers are registered
      const origExecCb = executeCommand.onResult;
      traceCallback(
        executeChannel,
        (wrappedCb) => {
          executeCommand.onResult = wrappedCb;
          prepareAndExecute(wrappedCb);
        },
        0,
        traceContext,
        null,
        origExecCb
      );
    } else if (shouldTrace(executeChannel)) {
      // Event-emitter mode: tracePromise wraps the async lifecycle
      tracePromise(
        executeChannel,
        () =>
          new Promise((resolve, reject) => {
            prepareAndExecute((err) => {
              executeCommand.emit('error', err);
            });
            executeCommand.once('error', reject);
            executeCommand.once('end', () => resolve());
          }),
        traceContext
      ).catch(() => {
        // errors are already emitted on the command
      });
    } else {
      prepareAndExecute((err) => {
        executeCommand.emit('error', err);
      });
    }

    return executeCommand;
  }

  changeUser(options, callback) {
    if (!callback && typeof options === 'function') {
      callback = options;
      options = {};
    }
    const charsetNumber = options.charset
      ? ConnectionConfig.getCharsetNumber(options.charset)
      : this.config.charsetNumber;
    ConnectionConfig.assertSupportedCharset(charsetNumber);
    // for the purpose of multi-factor authentication, or not, the main
    // password (used for the 1st authentication factor) can also be
    // provided via the "password1" option
    const password = options.password ?? options.password1;
    return this.addCommand(
      new Commands.ChangeUser(
        {
          user: options.user || this.config.user,
          password: password ?? this.config.password ?? this.config.password1,
          password2: options.password2 ?? this.config.password2,
          password3: options.password3 ?? this.config.password3,
          passwordSha1:
            password === undefined || password === null
              ? (options.passwordSha1 ?? this.config.passwordSha1)
              : options.passwordSha1,
          database: options.database || this.config.database,
          timeout: options.timeout,
          charsetNumber: charsetNumber,
          currentConfig: this.config,
        },
        (err) => {
          if (err) {
            err.fatal = true;
          }
          if (callback) {
            callback(err);
          }
        }
      )
    );
  }

  // transaction helpers
  beginTransaction(cb) {
    return this.query('START TRANSACTION', cb);
  }

  commit(cb) {
    return this.query('COMMIT', cb);
  }

  rollback(cb) {
    return this.query('ROLLBACK', cb);
  }

  ping(cb) {
    return this.addCommand(new Commands.Ping(cb));
  }

  reset(cb) {
    return this.addCommand(new Commands.ResetConnection(cb));
  }

  _registerSlave(opts, cb) {
    return this.addCommand(new Commands.RegisterSlave(opts, cb));
  }

  _binlogDump(opts, cb) {
    return this.addCommand(new Commands.BinlogDump(opts, cb));
  }

  // currently just alias to close
  destroy() {
    this.close();
  }

  close() {
    if (this.connectTimeout) {
      Timers.clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
    this._closing = true;
    this.stream.end();
    this.addCommand = this._addCommandClosedState;
  }

  createBinlogStream(opts) {
    // TODO: create proper stream class
    // TODO: use through2
    const stream = new Readable({ objectMode: true });
    stream._read = () => {};
    this._registerSlave(opts, () => {
      const dumpCmd = this._binlogDump(opts);
      dumpCmd.on('event', (ev) => {
        stream.push(ev);
      });
      dumpCmd.on('eof', () => {
        stream.push(null);
        // if non-blocking, then close stream to prevent errors
        if (opts.flags && opts.flags & 0x01) {
          this.close();
        }
      });
      // TODO: pipe errors as well
    });
    return stream;
  }

  connect(cb) {
    if (!cb) {
      return;
    }

    if (this._fatalError || this._protocolError) {
      return cb(this._fatalError || this._protocolError);
    }

    if (this._handshakePacket) {
      return cb(null, this);
    }

    let onError, onConnect;

    onError = (param) => {
      this.removeListener('connect', onConnect);
      cb(param);
    };

    onConnect = (param) => {
      this.removeListener('error', onError);
      cb(null, param);
    };

    this.once('error', onError);
    this.once('connect', onConnect);
  }

  // ===================================
  // outgoing server connection methods
  // ===================================
  writeColumns(columns) {
    this.writePacket(Packets.ResultSetHeader.toPacket(columns.length));
    columns.forEach((column) => {
      this.writePacket(
        Packets.ColumnDefinition.toPacket(column, this.serverConfig.encoding)
      );
    });
    this.writeEof();
  }

  // row is array of columns, not hash
  writeTextRow(column) {
    this.writePacket(
      Packets.TextRow.toPacket(column, this.serverConfig.encoding)
    );
  }

  writeBinaryRow(column) {
    this.writePacket(
      Packets.BinaryRow.toPacket(column, this.serverConfig.encoding)
    );
  }

  writeTextResult(rows, columns, binary = false) {
    this.writeColumns(columns);
    rows.forEach((row) => {
      const arrayRow = new Array(columns.length);
      columns.forEach((column) => {
        arrayRow.push(row[column.name]);
      });
      if (binary) {
        this.writeBinaryRow(arrayRow);
      } else this.writeTextRow(arrayRow);
    });
    this.writeEof();
  }

  writeEof(warnings, statusFlags) {
    this.writePacket(Packets.EOF.toPacket(warnings, statusFlags));
  }

  writeOk(args) {
    if (!args) {
      args = { affectedRows: 0 };
    }
    this.writePacket(Packets.OK.toPacket(args, this.serverConfig.encoding));
  }

  writeError(args) {
    // if we want to send error before initial hello was sent, use default encoding
    const encoding = this.serverConfig ? this.serverConfig.encoding : 'cesu8';
    this.writePacket(Packets.Error.toPacket(args, encoding));
  }

  serverHandshake(args) {
    this.serverConfig = args;
    this.serverConfig.encoding =
      CharsetToEncoding[this.serverConfig.characterSet];
    return this.addCommand(new Commands.ServerHandshake(args));
  }

  [Symbol.dispose]() {
    if (!this._closing) {
      this.end();
    }
  }

  // ===============================================================
  end(callback) {
    if (this.config.isServer) {
      this._closing = true;
      const quitCmd = new EventEmitter();
      setImmediate(() => {
        this.stream.end();
        quitCmd.emit('end');
      });
      return quitCmd;
    }
    // trigger error if more commands enqueued after end command
    const quitCmd = this.addCommand(new Commands.Quit(callback));
    this.addCommand = this._addCommandClosedState;
    return quitCmd;
  }

  static createQuery(sql, values, cb, config = {}) {
    let options = {
      rowsAsArray: config.rowsAsArray,
      infileStreamFactory: config.infileStreamFactory,
    };
    if (typeof sql === 'object') {
      // query(options, cb)
      options = {
        ...options,
        ...sql,
        sql: sql.sql,
        values: sql.values,
      };
      if (typeof values === 'function') {
        cb = values;
      } else if (values !== undefined) {
        options.values = values;
      }
    } else if (typeof values === 'function') {
      // query(sql, cb)
      cb = values;
      options.sql = sql;
      options.values = undefined;
    } else {
      // query(sql, values, cb)
      options.sql = sql;
      options.values = values;
    }
    return new Commands.Query(options, cb);
  }

  static statementKey(options) {
    return `${typeof options.nestTables}/${options.nestTables}/${options.rowsAsArray}${options.sql}`;
  }
}

module.exports = BaseConnection;
