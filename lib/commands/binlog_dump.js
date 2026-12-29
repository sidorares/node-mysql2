'use strict';

const Iconv = require('iconv-lite');
const Command = require('./command');
const Packets = require('../packets');
const CharsetToEncoding = require('../constants/charset_encodings.js');

const queryEncoding = (charsetNumber) => {
  const encoding = CharsetToEncoding[charsetNumber];
  return encoding && Iconv.encodingExists(encoding) ? encoding : 'utf8';
};

const eventParsers = [];

const FORMAT_DESCRIPTION_EVENT = 15;
const CHECKSUM_ALG_OFF = 0;
const CHECKSUM_ALG_CRC32 = 1;
const CHECKSUM_LENGTH = 4;
const CHECKSUM_ALG_DESC_LENGTH = 1;

const versionProduct = (major, minor, patch) =>
  (major * 256 + minor) * 256 + patch;

const FIRST_CHECKSUM_VERSION_MYSQL = versionProduct(5, 6, 1);
const FIRST_CHECKSUM_VERSION_MARIADB = versionProduct(5, 3, 0);

const isChecksumAware = (serverVersion) => {
  const version = /^(\d{1,3})\.(\d{1,3})(?:\.(\d{1,3}))?/.exec(serverVersion);
  if (!version) {
    return false;
  }
  const product = versionProduct(
    Number(version[1]),
    Number(version[2]),
    Number(version[3] || 0)
  );
  const isMariaDB =
    serverVersion.includes('MariaDB') || serverVersion.includes('-maria-');
  return (
    product >=
    (isMariaDB ? FIRST_CHECKSUM_VERSION_MARIADB : FIRST_CHECKSUM_VERSION_MYSQL)
  );
};

const checksumAlgorithmOf = (declaredChecksum) =>
  String(declaredChecksum).toUpperCase() === 'CRC32'
    ? CHECKSUM_ALG_CRC32
    : CHECKSUM_ALG_OFF;

class BinlogEventHeader {
  constructor(packet) {
    this.timestamp = packet.readInt32();
    this.eventType = packet.readInt8();
    this.serverId = packet.readInt32();
    this.eventSize = packet.readInt32();
    this.logPos = packet.readInt32();
    this.flags = packet.readInt16();
  }
}

class BinlogDump extends Command {
  constructor(opts, declaredChecksum) {
    super();
    this.opts = opts;
    this.checksumAlgorithm = checksumAlgorithmOf(declaredChecksum);
  }

  start(packet, connection) {
    const newPacket = new Packets.BinlogDump(this.opts);
    connection.writePacket(newPacket.toPacket(1));
    return BinlogDump.prototype.binlogData;
  }

  binlogData(packet) {
    // ok - continue consuming events
    // error - error
    // eof - end of binlog
    if (packet.isEOF()) {
      this.emit('eof');
      return null;
    }
    // binlog event header
    packet.readInt8();
    const header = new BinlogEventHeader(packet);
    const isFormatDescription = header.eventType === FORMAT_DESCRIPTION_EVENT;
    if (!isFormatDescription && this.checksumAlgorithm === CHECKSUM_ALG_CRC32) {
      packet.ensureReadable(CHECKSUM_LENGTH);
      packet.end -= CHECKSUM_LENGTH;
    }
    const EventParser = eventParsers[header.eventType];
    let event;
    if (EventParser) {
      event = new EventParser(packet);
    } else {
      event = {
        name: 'UNKNOWN',
      };
    }
    if (isFormatDescription) {
      this.checksumAlgorithm = event.checksumAlgorithm;
    }
    event.header = header;
    this.emit('event', event);
    return BinlogDump.prototype.binlogData;
  }
}

class RotateEvent {
  constructor(packet) {
    this.pposition = packet.readInt32();
    // TODO: read uint64 here
    packet.readInt32(); // positionDword2
    this.nextBinlog = packet.readString(undefined, 'utf8');
    this.name = 'RotateEvent';
  }
}

class FormatDescriptionEvent {
  constructor(packet) {
    this.binlogVersion = packet.readInt16();
    const serverVersion = packet.readString(50, 'utf8');
    // biome-ignore lint/suspicious/noControlCharactersInRegex: the server version string is NUL-terminated
    this.serverVersion = serverVersion.replace(/\u0000.*/, '');
    this.createTimestamp = packet.readInt32();
    this.eventHeaderLength = packet.readInt8(); // should be 19
    const footerLength = isChecksumAware(this.serverVersion)
      ? CHECKSUM_ALG_DESC_LENGTH + CHECKSUM_LENGTH
      : 0;
    packet.ensureReadable(footerLength);
    this.eventsLength = packet.readBuffer(
      packet.end - packet.offset - footerLength
    );
    this.checksumAlgorithm = footerLength
      ? packet.readInt8()
      : CHECKSUM_ALG_OFF;
    this.name = 'FormatDescriptionEvent';
  }
}

class QueryEvent {
  constructor(packet) {
    const parseStatusVars = require('../packets/binlog_query_statusvars.js');
    this.slaveProxyId = packet.readInt32();
    this.executionTime = packet.readInt32();
    const schemaLength = packet.readInt8();
    this.errorCode = packet.readInt16();
    const statusVarsLength = packet.readInt16();
    const statusVars = packet.readBuffer(statusVarsLength);
    this.schema = packet.readString(schemaLength, 'utf8');
    packet.readInt8(); // should be zero
    this.statusVars = parseStatusVars(statusVars);
    this.query = packet.readString(
      undefined,
      queryEncoding(this.statusVars.clientCharset)
    );
    this.name = 'QueryEvent';
  }
}

class XidEvent {
  constructor(packet) {
    this.xid = packet.readInt64();
    this.name = 'XidEvent';
  }
}

eventParsers[2] = QueryEvent;
eventParsers[4] = RotateEvent;
eventParsers[FORMAT_DESCRIPTION_EVENT] = FormatDescriptionEvent;
eventParsers[16] = XidEvent;

module.exports = BinlogDump;
