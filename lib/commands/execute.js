'use strict';

const Timers = require('timers');
const SqlString = require('sql-escaper');

const Command = require('./command.js');
const Query = require('./query.js');
const Packets = require('../packets/index.js');
const ConnectionConfig = require('../connection_config.js');
const { mayChangeClientCharset } = require('../client_charset.js');

const ResultMetadata = require('./result_metadata.js');
const ParserCache = require('../parsers/parser_cache.js');
const { getBinaryParserEntry } = require('../parsers/binary_parser.js');
const getStaticBinaryParser = require('../parsers/static_binary_parser.js');

class Execute extends Command {
  constructor(options, callback) {
    super();
    if (options.values) {
      for (let index = 0; index < options.values.length; index++) {
        if (SqlString.isExpand(options.values[index])) {
          throw new TypeError(
            'Bind parameters must not contain expand() marks. Use query() instead'
          );
        }
      }
    }

    this.statement = options.statement;
    this.sql = options.sql;
    this.values = options.values;
    this.onResult = callback;
    this.parameters = options.values;
    this.insertId = 0;
    this.timeout = options.timeout;
    this.queryTimeout = null;
    this._rows = [];
    this._fields = [];
    this._currentRows = null;
    this._currentFields = null;
    this._result = [];
    this._fieldCount = 0;
    this._rowParser = null;
    this._rowError = null;
    this._executeOptions = options;
    this._resultIndex = 0;
    this._localStreamResult = null;
    this._releaseStream = function () {};
    this._streamFactory = options.infileStreamFactory;
    this._connection = null;
    this._metadata = null;
    this._metadataBuffer = null;
    this._metadataStart = 0;
    this._metadataParts = null;
  }

  buildParserFromFields(fields, connection, metadata = null) {
    if (this.options.disableEval) {
      return getStaticBinaryParser(fields, this.options, connection.config);
    }
    if (metadata !== null && metadata.parserEntry !== null) {
      const parser = ParserCache.reuseParser(
        metadata.parserEntry,
        'binary',
        this.options,
        connection.config
      );
      if (parser !== null) {
        return parser;
      }
    }
    const entry = getBinaryParserEntry(fields, this.options, connection.config);
    if (metadata !== null) {
      metadata.parserEntry = entry;
    }
    return entry.parser;
  }

  // the first result of a statement executed before compares its column
  // definitions with the bytes kept from the last one; a statement seen for
  // the first time keeps nothing
  _startMetadata(packet, connection) {
    const statement = this.statement;
    const kept = statement._resultMetadata;
    this._metadata = null;
    this._metadataBuffer = null;
    this._metadataParts = null;
    if (this._resultIndex !== 0) {
      return;
    }
    if (kept === undefined) {
      statement._resultMetadata = null;
      return;
    }
    if (kept !== null && kept.fits(this._fieldCount, connection)) {
      this._metadata = kept;
      if (kept.matchesBlock(packet.buffer, packet.start)) {
        this._metadataBuffer = packet.buffer;
        this._metadataStart = packet.start;
      }
      return;
    }
    this._metadataParts = [];
  }

  _reusesField(index, packet) {
    const metadata = this._metadata;
    if (
      packet.buffer === this._metadataBuffer &&
      packet.start === this._metadataStart + metadata.start(index) &&
      packet.end === this._metadataStart + metadata.ends[index]
    ) {
      return true;
    }
    this._metadataBuffer = null;
    if (metadata.matchesPayload(index, packet)) {
      return true;
    }
    this._metadataParts = metadata.prefix(index);
    this._metadata = null;
    return false;
  }

  start(packet, connection) {
    this._connection = connection;
    this.options = ConnectionConfig.queryOptions(
      connection.config,
      this._executeOptions
    );
    this._setTimeout();
    if (mayChangeClientCharset(this.statement.query)) {
      connection._clientCharsetUnknown = true;
    }
    const clientFlags =
      connection.config.clientFlags & (connection.serverCapabilityFlags || 0);
    const executePacket = new Packets.Execute(
      this.statement.id,
      this.parameters,
      connection.config.charsetNumber,
      connection.config.timezone,
      this._executeOptions.attributes,
      clientFlags,
      connection._isMariaDB,
      this.statement.parameters
    );
    //For reasons why this try-catch is here, please see
    // https://github.com/sidorares/node-mysql2/pull/689
    //For additional discussion, see
    // 1. https://github.com/sidorares/node-mysql2/issues/493
    // 2. https://github.com/sidorares/node-mysql2/issues/187
    // 3. https://github.com/sidorares/node-mysql2/issues/480
    try {
      if (
        this.parameters &&
        this.parameters.length > this.statement.parameterCount
      ) {
        throw new RangeError(
          `Too many bind parameters: expected at most ${this.statement.parameterCount}, received ${this.parameters.length}`
        );
      }
      connection.writePacket(executePacket.toPacket(1));
    } catch (error) {
      if (this.queryTimeout) {
        Timers.clearTimeout(this.queryTimeout);
        this.queryTimeout = null;
      }
      if (this.onResult) {
        this.onResult(error);
      } else {
        this.emit('error', error);
      }
      return null;
    }
    return Execute.prototype.resultsetHeader;
  }

  readField(packet, connection) {
    let fields;
    // the definitions a prepare reports can be missing or wrong (#169), so
    // only the bytes of an earlier execute result are trusted for reuse
    const index = this._receivedFieldsCount;
    if (index === 0) {
      this._startMetadata(packet, connection);
    }
    let field;
    if (this._metadata !== null && this._reusesField(index, packet)) {
      field = this._metadata.fields[index].copy();
    } else {
      field = new Packets.ColumnDefinition(
        packet,
        connection.clientEncoding,
        connection._mariadbExtendedMetadata
      );
      if (this._metadataParts !== null) {
        this._metadataParts.push(
          Buffer.from(packet.buffer.subarray(packet.start, packet.end))
        );
      }
    }
    this._receivedFieldsCount++;
    this._fields[this._resultIndex].push(field);
    if (this._receivedFieldsCount === this._fieldCount) {
      fields = this._fields[this._resultIndex];
      if (!this._failed()) {
        this.emit('fields', fields, this._resultIndex);
      }
      return Execute.prototype.fieldsEOF;
    }
    return Execute.prototype.readField;
  }

  fieldsEOF(packet, connection) {
    // check EOF
    if (!packet.isEOF()) {
      return connection.protocolError('Expected EOF packet');
    }
    const fields = this._fields[this._resultIndex];
    let metadata = this._metadata;
    if (this._metadataParts !== null) {
      metadata = ResultMetadata.fromPackets(
        this._metadataParts,
        connection.clientEncoding,
        connection._mariadbExtendedMetadata
      );
      this._metadataParts = null;
      this.statement._resultMetadata = metadata;
    }
    this._metadata = null;
    this._metadataBuffer = null;
    this._rowParser = new (this.buildParserFromFields(
      fields,
      connection,
      metadata
    ))(fields);
    return Execute.prototype.row;
  }
}

Execute.prototype.done = Query.prototype.done;
Execute.prototype._failed = Query.prototype._failed;
Execute.prototype.doneInsert = Query.prototype.doneInsert;
Execute.prototype.infileOk = Query.prototype.infileOk;
Execute.prototype.resultsetHeader = Query.prototype.resultsetHeader;
Execute.prototype._findOrCreateReadStream =
  Query.prototype._findOrCreateReadStream;
Execute.prototype._streamLocalInfile = Query.prototype._streamLocalInfile;
Execute.prototype._setTimeout = Query.prototype._setTimeout;
Execute.prototype._handleTimeoutError = Query.prototype._handleTimeoutError;
Execute.prototype.row = Query.prototype.row;
Execute.prototype.stream = Query.prototype.stream;

module.exports = Execute;
