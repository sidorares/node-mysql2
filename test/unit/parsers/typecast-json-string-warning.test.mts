import type { TypeCast } from '../../../index.js';
import { Buffer } from 'node:buffer';
import { describe, it, strict } from 'poku';
import mysql from '../../../index.js';
import Charsets from '../../../lib/constants/charsets.js';
import Packet from '../../../lib/packets/packet.js';
import getBinaryParser from '../../../lib/parsers/binary_parser.js';
import getStaticBinaryParser from '../../../lib/parsers/static_binary_parser.js';
import getStaticTextParser from '../../../lib/parsers/static_text_parser.js';
import getTextParser from '../../../lib/parsers/text_parser.js';

const { Types } = mysql;

// MySQL reports computed JSON (JSON_OBJECT, JSON_ARRAYAGG) in the connection
// charset (utf8mb4 here), and JSON columns with the BINARY charset
const utf8JsonField = {
  name: 'j',
  columnType: Types.JSON,
  characterSet: Charsets.UTF8MB4_GENERAL_CI,
  encoding: 'utf8',
  flags: 0,
  decimals: 0,
  columnLength: 4294967295,
  schema: '',
  table: '',
  orgName: '',
  orgTable: '',
};

const binaryJsonField = {
  ...utf8JsonField,
  characterSet: Charsets.BINARY,
  encoding: 'binary',
};

const raw = Buffer.from('{"a":1}', 'utf8');

const textRowPacket = () => {
  const buf = Buffer.concat([Buffer.alloc(4), Buffer.from([raw.length]), raw]);
  return new Packet(0, buf, 0, buf.length);
};

const binaryRowPacket = () => {
  const buf = Buffer.concat([
    Buffer.alloc(4),
    Buffer.from([0]), // status byte
    Buffer.from([0]), // null bitmap
    Buffer.from([raw.length]),
    raw,
  ]);
  return new Packet(0, buf, 0, buf.length);
};

const parsers = {
  text: (fields: object[], options: object) =>
    new (getTextParser(fields, options, {}))(fields).next(
      textRowPacket(),
      fields,
      options
    ),
  binary: (fields: object[], options: object) =>
    new (getBinaryParser(fields, options, {}))(fields).next(
      binaryRowPacket(),
      fields,
      options
    ),
  'static text': (fields: object[], options: object) =>
    getStaticTextParser(fields, options, {}).next(
      textRowPacket(),
      fields,
      options
    ),
  'static binary': (fields: object[], options: object) =>
    new (getStaticBinaryParser(fields, options, {}))().next(
      binaryRowPacket(),
      fields,
      options
    ),
};

const readWithWarnings = (read: () => object) => {
  const warnings: string[] = [];
  const { warn } = console;

  console.warn = (message: string) => warnings.push(message);
  try {
    const row = read() as { j: unknown };
    return { value: row.j, warnings };
  } finally {
    console.warn = warn;
  }
};

const utf8TypeCast: TypeCast = (field, next) =>
  field.type === 'JSON' ? field.string('utf8') : next();

const defaultTypeCast: TypeCast = (field, next) =>
  field.type === 'JSON' ? field.string() : next();

describe('typeCast field.string() on JSON columns', () => {
  for (const [name, parse] of Object.entries(parsers)) {
    it(`${name} parser should not warn for a utf8 JSON column`, () => {
      const { value, warnings } = readWithWarnings(() =>
        parse([utf8JsonField], { typeCast: utf8TypeCast })
      );

      strict.equal(value, '{"a":1}');
      strict.deepEqual(warnings, []);
    });

    it(`${name} parser should warn for a BINARY JSON column read as binary`, () => {
      const { warnings } = readWithWarnings(() =>
        parse([binaryJsonField], { typeCast: defaultTypeCast })
      );

      strict.equal(warnings.length, 1);
      strict.match(warnings[0], /is interpreted as BINARY by default/);
    });

    it(`${name} parser should not warn for a BINARY JSON column read as utf8`, () => {
      const { value, warnings } = readWithWarnings(() =>
        parse([binaryJsonField], { typeCast: utf8TypeCast })
      );

      strict.equal(value, '{"a":1}');
      strict.deepEqual(warnings, []);
    });
  }
});
