'use strict';

const Types = require('../constants/types');
const CursorType = require('../constants/cursor');
const CommandCodes = require('../constants/commands');
const FieldFlags = require('../constants/field_flags.js');
const Packet = require('./packet');
const StringParser = require('../parsers/string.js');

const NULL = 0;
const DOUBLE = 1;
const INTEGER = 2;
const STRING = 3;
const TINY = 4;
const DATE = 5;

const INTEGER_LIMITS = {
  [Types.TINY]: [1, -128, 127, 255],
  [Types.SHORT]: [2, -32768, 32767, 65535],
  [Types.LONG]: [4, -2147483648, 2147483647, 4294967295],
  [Types.LONGLONG]: [
    8,
    Number.MIN_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER,
  ],
};

const kinds = [];
const sizes = [];
const types = [];

function hintedInteger(value, hint) {
  if (!hint || !Number.isSafeInteger(value)) {
    return 0;
  }
  const limits = INTEGER_LIMITS[hint.columnType];
  if (limits === undefined) {
    return 0;
  }
  const unsigned = hint.flags & FieldFlags.UNSIGNED;
  if (value < (unsigned ? 0 : limits[1]) || value > limits[unsigned ? 3 : 2]) {
    return 0;
  }
  return limits[0];
}

function classify(parameters, definitions, utf8) {
  let length = 0;
  for (let i = 0; i < parameters.length; i++) {
    let value = parameters[i];
    const hint = definitions[i];
    switch (typeof value) {
      case 'number':
      case 'boolean': {
        const bytes = hintedInteger(
          typeof value === 'boolean' ? value | 0 : value,
          hint
        );
        if (bytes !== 0) {
          kinds[i] = INTEGER;
          sizes[i] = bytes;
          types[i] = hint.columnType;
        } else if (typeof value === 'boolean') {
          kinds[i] = TINY;
          sizes[i] = 1;
          types[i] = Types.TINY;
        } else {
          kinds[i] = DOUBLE;
          sizes[i] = 8;
          types[i] = Types.DOUBLE;
        }
        length += sizes[i];
        break;
      }
      case 'string':
        if (!utf8) {
          return -1;
        }
        value = Buffer.byteLength(value, 'utf8');
        kinds[i] = STRING;
        sizes[i] = value;
        types[i] = Types.VAR_STRING;
        length += Packet.lengthCodedNumberLength(value) + value;
        break;
      case 'object':
        if (
          value !== null &&
          Object.prototype.toString.call(value) === '[object Date]'
        ) {
          kinds[i] = DATE;
          sizes[i] = 12;
          types[i] = Types.DATETIME;
          length += 12;
          break;
        }
        if (value !== null) {
          return -1;
        }
        kinds[i] = NULL;
        sizes[i] = 0;
        types[i] = Types.NULL;
        break;
      default:
        return -1;
    }
  }
  return length;
}

function writeInteger(buffer, offset, value, bytes) {
  switch (bytes) {
    case 1:
      buffer[offset] = value & 0xff;
      return;
    case 2:
      buffer[offset] = value & 0xff;
      buffer[offset + 1] = (value >> 8) & 0xff;
      return;
    case 4:
      buffer.writeUInt32LE(value >>> 0, offset);
      return;
    default: {
      const high = Math.floor(value / 4294967296);
      buffer.writeUInt32LE(value - high * 4294967296, offset);
      buffer.writeInt32LE(high, offset + 4);
    }
  }
}

function fastExecutePacket(execute) {
  const parameters = execute.parameters;
  if (
    !parameters ||
    parameters.length === 0 ||
    (execute.attributes && Object.keys(execute.attributes).length > 0) ||
    !StringParser.hasFastUtf8Write
  ) {
    return null;
  }
  const count = parameters.length;
  const utf8 = execute.encoding === 'utf8' || execute.encoding === 'utf-8';
  const valuesLength = classify(parameters, execute.parameterDefinitions, utf8);
  if (valuesLength < 0) {
    return null;
  }
  const useCount = execute.clientFlags & 0x08000000;
  let length = 14 + ((count + 7) >> 3) + 1 + count * 2 + valuesLength;
  if (useCount) {
    length += Packet.lengthCodedNumberLength(count) + count;
  }
  const packet = new Packet(0, Buffer.allocUnsafe(length), 0, length);
  const buffer = packet.buffer;
  packet.offset = 4;
  packet.writeInt8(CommandCodes.STMT_EXECUTE);
  packet.writeInt32(execute.id);
  packet.writeInt8(
    useCount
      ? CursorType.NO_CURSOR | CursorType.PARAMETER_COUNT_AVAILABLE
      : CursorType.NO_CURSOR
  );
  packet.writeInt32(1);
  if (useCount) {
    packet.writeLengthCodedNumber(count);
  }
  let offset = packet.offset;
  for (let byte = 0; byte < count; byte += 8) {
    let bitmap = 0;
    for (let bit = 0; bit < 8 && byte + bit < count; bit++) {
      if (kinds[byte + bit] === NULL) {
        bitmap |= 1 << bit;
      }
    }
    buffer[offset++] = bitmap;
  }
  buffer[offset++] = 1;
  const definitions = execute.parameterDefinitions;
  for (let i = 0; i < count; i++) {
    buffer[offset++] = types[i];
    buffer[offset++] =
      kinds[i] === INTEGER && definitions[i].flags & FieldFlags.UNSIGNED
        ? 0x80
        : 0;
    if (useCount) {
      buffer[offset++] = 0;
    }
  }
  for (let i = 0; i < count; i++) {
    const value = parameters[i];
    switch (kinds[i]) {
      case DOUBLE:
        buffer.writeDoubleLE(value, offset);
        offset += 8;
        break;
      case INTEGER:
        writeInteger(
          buffer,
          offset,
          typeof value === 'boolean' ? value | 0 : value,
          sizes[i]
        );
        offset += sizes[i];
        break;
      case TINY:
        buffer[offset++] = value | 0;
        break;
      case DATE:
        packet.offset = offset;
        packet.writeDate(value, execute.timezone);
        offset = packet.offset;
        break;
      case STRING:
        packet.offset = offset;
        packet.writeLengthCodedNumber(sizes[i]);
        offset = packet.offset;
        buffer.utf8Write(value, offset, sizes[i]);
        offset += sizes[i];
        break;
      default:
        break;
    }
  }
  if (offset !== length) {
    throw new Error(
      `Internal error: COM_STMT_EXECUTE serialized ${offset - 4} bytes, expected ${length - 4}`
    );
  }
  packet.offset = offset;
  return packet;
}

module.exports = fastExecutePacket;
