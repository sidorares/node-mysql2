'use strict';

const process = require('process');
const Timers = require('timers');

const Readable = require('stream').Readable;

const Command = require('./command.js');
const Packets = require('../packets/index.js');
const getTextParser = require('../parsers/text_parser.js');
const staticParser = require('../parsers/static_text_parser.js');
const ServerStatus = require('../constants/server_status.js');
const ClientConstants = require('../constants/client.js');
const ConnectionConfig = require('../connection_config.js');
const { mayChangeClientCharset } = require('../client_charset.js');

const createEmptyPacket = () =>
  new Packets.Packet(0, Buffer.allocUnsafe(4), 0, 4);

const ignoreLateStreamError = () => {};

// http://dev.mysql.com/doc/internals/en/com-query.html
class Query extends Command {
  constructor(options, callback) {
    super();
    this.sql = options.sql;
    this.values = options.values;
    this._queryOptions = options;
    this._mayChangeClientCharset = mayChangeClientCharset(options.sql);
    this.namedPlaceholders = Object.prototype.hasOwnProperty.call(
      options,
      'namedPlaceholders'
    )
      ? options.namedPlaceholders
      : undefined;
    this.onResult = callback;
    this.timeout = options.timeout;
    this.queryTimeout = null;
    this._fieldCount = 0;
    this._rowParser = null;
    this._rowError = null;
    this._fields = [];
    this._rows = [];
    this._currentRows = null;
    this._currentFields = null;
    this._receivedFieldsCount = 0;
    this._resultIndex = 0;
    this._localStreamResult = null;
    this._releaseStream = function () {};
    this._streamFactory = options.infileStreamFactory;
    this._connection = null;
    this._formattedSql = null;
    this._formatSqlMode = null;
    this._sqlForOtherMode = null;
    this._pipelinable = undefined;
    this._sqlForOtherModeError = null;
    this._traceContext = null;
  }

  then() {
    const err =
      "You have tried to call .then(), .catch(), or invoked await on the result of query that is not a promise, which is a programming error. Try calling con.promise().query(), or require('mysql2/promise') instead of 'mysql2' for a promise-compatible version of the query interface. To learn how to use async/await or Promises check out documentation at https://sidorares.github.io/node-mysql2/docs#using-promise-wrapper, or the mysql2 documentation at https://sidorares.github.io/node-mysql2/docs/documentation/promise-wrapper";

    console.log(err);
    throw new Error(err);
  }

  start(_packet, connection) {
    if (this._isFormattedForAnotherSqlMode(connection)) {
      if (this._sqlForOtherModeError !== null) {
        return this._failUnsent(this._sqlForOtherModeError);
      }
      this.sql = this._sqlForOtherMode;
      if (this._traceContext !== null) {
        this._traceContext.query = this.sql;
      }
    }
    this._sqlForOtherMode = null;
    if (connection.config.debug) {
      console.log('        Sending query command: %s', this.sql);
    }
    this._connection = connection;
    this.options = ConnectionConfig.queryOptions(
      connection.config,
      this._queryOptions
    );
    const clientFlags =
      connection.config.clientFlags & (connection.serverCapabilityFlags || 0);
    let packet;
    try {
      packet = new Packets.Query(
        this.sql,
        connection.config.charsetNumber,
        this._queryOptions.attributes,
        clientFlags
      ).toPacket(1);
    } catch (error) {
      return this._failUnsent(error);
    }
    this._setTimeout();
    if (this._mayChangeClientCharset) {
      connection._clientCharsetUnknown = true;
    }
    connection.writePacket(packet);
    return Query.prototype.resultsetHeader;
  }

  _isFormattedForAnotherSqlMode(connection) {
    return (
      (this._sqlForOtherMode !== null || this._sqlForOtherModeError !== null) &&
      this.sql === this._formattedSql &&
      this._formatSqlMode !== connection._sqlMode()
    );
  }

  _failUnsent(error) {
    if (this.onResult) {
      this.onResult(error);
    } else {
      this.emit('error', error);
    }
    return null;
  }

  done() {
    // if all ready timeout, return null directly
    if (this.timeout && !this.queryTimeout) {
      return null;
    }
    // else clear timer
    if (this.queryTimeout) {
      Timers.clearTimeout(this.queryTimeout);
      this.queryTimeout = null;
    }
    if (this._rowError) {
      if (this.onResult) {
        this.onResult(this._rowError);
      } else {
        this.emit('error', this._rowError);
      }
      return null;
    }
    if (this._localStreamError) {
      if (this.onResult) {
        this.onResult(this._localStreamError, this._localStreamResult);
      } else {
        this.emit('error', this._localStreamError);
      }
      return null;
    }
    if (this.onResult) {
      let rows, fields;
      if (this._resultIndex === 0) {
        rows = this._rows[0];
        fields = this._fields[0];
      } else {
        rows = this._rows;
        fields = this._fields;
      }
      if (fields) {
        process.nextTick(() => {
          this.onResult(null, rows, fields);
        });
      } else {
        process.nextTick(() => {
          this.onResult(null, rows);
        });
      }
    }
    return null;
  }

  // the server keeps sending its response after a failure, so the command
  // reads it to the end, reporting nothing more from it, and done() reports
  // the failure
  _failed() {
    return Boolean(this._rowError || this._localStreamError);
  }

  doneInsert(rs) {
    if (this._localStreamError && !this._localStreamResult) {
      this._localStreamResult = rs;
    }
    this._rows.push(rs);
    this._fields.push(void 0);
    if (!this._failed()) {
      this.emit('fields', void 0, this._resultIndex);
      this.emit('result', rs, this._resultIndex);
    }
    if (rs.serverStatus & ServerStatus.SERVER_MORE_RESULTS_EXISTS) {
      this._resultIndex++;
      return this.resultsetHeader;
    }
    return this.done();
  }

  resultsetHeader(packet, connection) {
    const rs = new Packets.ResultSetHeader(packet, connection);
    this._fieldCount = rs.fieldCount;
    if (connection.config.debug) {
      console.log(
        `        Resultset header received, expecting ${rs.fieldCount} column definition packets`
      );
    }
    if (this._fieldCount === 0) {
      return this.doneInsert(rs);
    }
    if (this._fieldCount === null) {
      if (!(connection.config.clientFlags & ClientConstants.LOCAL_FILES)) {
        const err = new Error(
          `The server requested the local file ${rs.infileName}, but LOCAL_FILES was not negotiated`
        );
        err.code = 'PROTOCOL_UNREQUESTED_LOCAL_INFILE';
        throw err;
      }
      return this._streamLocalInfile(connection, rs.infileName);
    }
    this._receivedFieldsCount = 0;
    this._currentRows = [];
    this._currentFields = [];
    this._rows.push(this._currentRows);
    this._fields.push(this._currentFields);
    return this.readField;
  }

  _streamLocalInfile(connection, path) {
    // the server waits for a file it asked for; a failed command sends none
    if (this._failed()) {
      connection.writePacket(createEmptyPacket());
      return this.infileOk;
    }
    if (!this._streamFactory) {
      this._localStreamError = new Error(
        `As a result of LOCAL INFILE command server wants to read ${path} file, but as of v2.0 you must provide streamFactory option returning ReadStream.`
      );
      connection.writePacket(createEmptyPacket());
      return this.infileOk;
    }

    const stream = this._streamFactory(path);

    const onDrain = () => {
      stream.resume();
    };
    const onPause = () => {
      stream.pause();
    };
    const writeUnlessFailed = (packet) => {
      if (connection._fatalError) {
        releaseStream();
        return;
      }
      connection.writePacket(packet);
    };
    let sentData = false;
    const onData = function (data) {
      const dataWithHeader = Buffer.allocUnsafe(data.length + 4);
      data.copy(dataWithHeader, 4);
      sentData = true;
      writeUnlessFailed(
        new Packets.Packet(0, dataWithHeader, 0, dataWithHeader.length)
      );
    };
    // the file is terminated once: a stream that fails after it ended has
    // already been sent in full
    let terminated = false;
    const onEnd = () => {
      if (terminated) {
        return;
      }
      terminated = true;
      connection.removeListener('error', releaseStream);
      writeUnlessFailed(createEmptyPacket());
    };
    const onError = (err) => {
      if (terminated) {
        return;
      }
      terminated = true;
      // the server loads whatever it received once the file is terminated
      if (sentData) {
        releaseStream();
        this._abandonPartialFile(connection, err);
        return;
      }
      this._localStreamError = err;
      stream.removeListener('data', onData);
      connection.removeListener('error', releaseStream);
      writeUnlessFailed(createEmptyPacket());
    };
    const releaseStream = () => {
      this._releaseStream = () => {};
      this.removeListener('end', releaseStream);
      connection.stream.removeListener('close', releaseStream);
      connection.stream.removeListener('pause', onPause);
      connection.stream.removeListener('drain', onDrain);
      connection.removeListener('error', releaseStream);
      stream.removeListener('data', onData);
      stream.removeListener('end', onEnd);
      stream.removeListener('error', onError);
      stream.removeListener('error', ignoreLateStreamError);
      stream.on('error', ignoreLateStreamError);
    };
    stream.on('data', onData);
    stream.on('end', onEnd);
    stream.on('error', onError);
    this._releaseStream = releaseStream;
    this.once('end', releaseStream);
    connection.stream.once('close', releaseStream);
    connection.stream.on('pause', onPause);
    connection.stream.on('drain', onDrain);
    connection.once('error', releaseStream);
    return this.infileOk;
  }

  _abandonPartialFile(connection, streamError) {
    if (connection._fatalError) {
      return;
    }
    if (this.queryTimeout) {
      Timers.clearTimeout(this.queryTimeout);
      this.queryTimeout = null;
    }
    const err = new Error(
      `LOCAL INFILE stream failed after part of the file was sent: ${streamError && streamError.message}. The connection was closed so the server aborts the load instead of completing it with a partial file.`
    );
    err.code = 'LOCAL_INFILE_STREAM_ERROR';
    err.cause = streamError;
    connection._handleFatalError(err);
    connection.stream.destroy();
  }

  readField(packet, connection) {
    this._receivedFieldsCount++;
    // Often there is much more data in the column definition than in the row itself
    // If you set manually _fields[0] to array of ColumnDefinition's (from previous call)
    // you can 'cache' result of parsing. Field packets still received, but ignored in that case
    // this is the reason _receivedFieldsCount exist (otherwise we could just use current length of fields array)
    if (this._fields[this._resultIndex].length !== this._fieldCount) {
      const field = new Packets.ColumnDefinition(
        packet,
        connection.clientEncoding,
        connection._mariadbExtendedMetadata
      );
      this._fields[this._resultIndex].push(field);
      if (connection.config.debug) {
        console.log('        Column definition:');
        console.log(`          name: ${field.name}`);
        console.log(`          type: ${field.columnType}`);
        console.log(`         flags: ${field.flags}`);
      }
    }
    // last field received
    if (this._receivedFieldsCount === this._fieldCount) {
      const fields = this._fields[this._resultIndex];
      if (!this._failed()) {
        this.emit('fields', fields, this._resultIndex);
      }
      if (this.options.disableEval) {
        this._rowParser = staticParser(fields, this.options, connection.config);
      } else {
        this._rowParser = new (getTextParser(
          fields,
          this.options,
          connection.config
        ))(fields);
      }
      return Query.prototype.fieldsEOF;
    }
    return Query.prototype.readField;
  }

  fieldsEOF(packet, connection) {
    // check EOF
    if (!packet.isEOF()) {
      return connection.protocolError('Expected EOF packet');
    }
    return this.row;
  }

  row(packet, connection) {
    if (packet.isEOF()) {
      const status = packet.eofStatusFlags();
      connection.serverStatus = status;
      const moreResults = status & ServerStatus.SERVER_MORE_RESULTS_EXISTS;
      if (moreResults) {
        this._resultIndex++;
        return Query.prototype.resultsetHeader;
      }
      return this.done();
    }
    if (this._failed()) {
      return Query.prototype.row;
    }
    let row;
    try {
      row = this._rowParser.next(packet, this._currentFields, this.options);
    } catch (err) {
      this._rowError = err || new Error('Row parsing failed');
      return Query.prototype.row;
    }
    if (this.onResult) {
      this._currentRows.push(row);
    } else {
      this.emit('result', row, this._resultIndex);
    }
    return Query.prototype.row;
  }

  infileOk(packet, connection) {
    const rs = new Packets.ResultSetHeader(packet, connection);
    this._releaseStream();
    return this.doneInsert(rs);
  }

  stream(options) {
    options = options || Object.create(null);
    options.objectMode = true;

    const stream = new Readable({
      ...options,
      emitClose: true,
      autoDestroy: true,
      read: () => {
        this._connection && this._connection.resume();
      },
    });

    // Prevent a breaking change for users that rely on `end` event
    stream.once('close', () => {
      if (!stream.readableEnded) {
        stream.emit('end');
      }
    });

    const onResult = (row, index) => {
      if (stream.destroyed) return;

      if (!stream.push(row)) {
        this._connection && this._connection.pause();
      }

      stream.emit('result', row, index); // replicate old emitter
    };

    const onFields = (fields, index) => {
      if (stream.destroyed) return;

      stream.emit('fields', fields, index); // replicate old emitter
    };

    const onEnd = () => {
      if (stream.destroyed) return;

      stream.push(null); // pushing null, indicating EOF
    };

    const onError = (err) => {
      stream.destroy(err);
    };

    stream._destroy = (err, cb) => {
      this._connection && this._connection.resume();

      this.removeListener('result', onResult);
      this.removeListener('fields', onFields);
      this.removeListener('end', onEnd);
      this.removeListener('error', onError);

      cb(err); // Pass on any errors
    };

    this.on('result', onResult);
    this.on('fields', onFields);
    this.on('end', onEnd);
    this.on('error', onError);

    return stream;
  }

  _setTimeout() {
    if (this.timeout) {
      const timeoutHandler = this._handleTimeoutError.bind(this);
      this.queryTimeout = Timers.setTimeout(timeoutHandler, this.timeout);
    }
  }

  _handleTimeoutError() {
    if (this.queryTimeout) {
      Timers.clearTimeout(this.queryTimeout);
      this.queryTimeout = null;
    }

    const err = new Error('Query inactivity timeout');
    err.errorno = 'PROTOCOL_SEQUENCE_TIMEOUT';
    err.code = 'PROTOCOL_SEQUENCE_TIMEOUT';
    err.syscall = 'query';

    if (this.onResult) {
      this.onResult(err);
    } else {
      this.emit('error', err);
    }
  }
}

Query.prototype.catch = Query.prototype.then;

module.exports = Query;
