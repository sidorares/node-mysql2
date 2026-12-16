'use strict';

const Packet = require('../packets/packet.js');
const ColumnDefinition = require('../packets/column_definition.js');

// The column definition packets of the last result a prepared statement
// returned, kept as one copy of their bytes. A later result reuses the
// definitions parsed from that copy only for packets whose bytes are equal,
// and hands every result definitions of its own.
class ResultMetadata {
  constructor(bytes, ends, clientEncoding, mariadbExtendedMetadata) {
    this.bytes = bytes;
    this.ends = ends;
    this.clientEncoding = clientEncoding;
    this.mariadbExtendedMetadata = mariadbExtendedMetadata;
    this.parserEntry = null;
    this.fields = new Array(ends.length);
    for (let i = 0; i < ends.length; ++i) {
      this.fields[i] = new ColumnDefinition(
        new Packet(0, bytes, this.start(i), ends[i]),
        clientEncoding,
        mariadbExtendedMetadata
      );
    }
  }

  static fromPackets(parts, clientEncoding, mariadbExtendedMetadata) {
    const ends = new Array(parts.length);
    let end = 0;
    for (let i = 0; i < parts.length; ++i) {
      end += parts[i].length;
      ends[i] = end;
    }
    return new ResultMetadata(
      Buffer.concat(parts, end),
      ends,
      clientEncoding,
      mariadbExtendedMetadata
    );
  }

  start(index) {
    return index === 0 ? 0 : this.ends[index - 1];
  }

  fits(fieldCount, connection) {
    return (
      this.ends.length === fieldCount &&
      this.clientEncoding === connection.clientEncoding &&
      this.mariadbExtendedMetadata === connection._mariadbExtendedMetadata
    );
  }

  // whether every packet, headers included, follows the one at start
  // inside buffer with the same bytes
  matchesBlock(buffer, start) {
    const length = this.bytes.length;
    return (
      start + length <= buffer.length &&
      buffer.compare(this.bytes, 0, length, start, start + length) === 0
    );
  }

  matchesPayload(index, packet) {
    const start = this.start(index) + 4;
    const end = this.ends[index];
    const buffer = packet.buffer;
    let offset = packet.start + 4;
    if (packet.end - offset !== end - start) {
      return false;
    }
    const bytes = this.bytes;
    for (let i = start; i < end; ++i, ++offset) {
      if (bytes[i] !== buffer[offset]) {
        return false;
      }
    }
    return true;
  }

  prefix(index) {
    const parts = new Array(index);
    for (let i = 0; i < index; ++i) {
      parts[i] = this.bytes.subarray(this.start(i), this.ends[i]);
    }
    return parts;
  }
}

module.exports = ResultMetadata;
