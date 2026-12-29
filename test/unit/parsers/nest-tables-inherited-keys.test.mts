import { describe, it, strict } from 'poku';
import mysql from '../../../index.js';
import Packet from '../../../lib/packets/packet.js';
import getBinaryParser from '../../../lib/parsers/binary_parser.js';
import getStaticBinaryParser from '../../../lib/parsers/static_binary_parser.js';
import getStaticTextParser from '../../../lib/parsers/static_text_parser.js';
import getTextParser from '../../../lib/parsers/text_parser.js';

const { Types } = mysql;

type Field = {
  table: string;
  name: string;
  columnType: number;
  characterSet: number;
  encoding: string;
  flags: number;
  columnLength: number;
};

const value = 'PWNED';

const toPacket = (body: number[]) => {
  const buffer = Buffer.concat([Buffer.alloc(4), Buffer.from(body)]);

  return new Packet(0, buffer, 0, buffer.length);
};

const textRow = () => toPacket([value.length, ...Buffer.from(value)]);
const binaryRow = () =>
  toPacket([0x00, 0x00, value.length, ...Buffer.from(value)]);

const parsers = [
  { label: 'text', build: getTextParser, row: textRow },
  { label: 'static text', build: getStaticTextParser, row: textRow },
  { label: 'binary', build: getBinaryParser, row: binaryRow },
  { label: 'static binary', build: getStaticBinaryParser, row: binaryRow },
];

const targets = [
  { table: 'constructor', name: 'assign', owner: Object },
  {
    table: 'hasOwnProperty',
    name: 'call',
    owner: Object.prototype.hasOwnProperty,
  },
];

const parseRow = (
  parser: (typeof parsers)[number],
  table: string,
  name: string
) => {
  const field: Field = {
    table,
    name,
    columnType: Types.VAR_STRING,
    characterSet: 33,
    encoding: 'utf8',
    flags: 0,
    columnLength: 16,
  };
  const options = { nestTables: true, rowsAsArray: false, typeCast: true };
  const config = { typeCast: true, timezone: 'local' };
  const Parser = parser.build([field], options, config);
  const instance =
    typeof Parser === 'function'
      ? new Parser([field], options, config)
      : Parser;

  return instance.next(parser.row(), [field], options);
};

for (const parser of parsers) {
  describe(`${parser.label} parser: nestTables with inherited table names`, () => {
    for (const target of targets) {
      const descriptor = Object.getOwnPropertyDescriptor(
        target.owner,
        target.name
      );
      const row = parseRow(parser, target.table, target.name);
      const polluted =
        Object.getOwnPropertyDescriptor(target.owner, target.name)?.value !==
        descriptor?.value;

      if (descriptor) {
        Object.defineProperty(target.owner, target.name, descriptor);
      } else {
        Reflect.deleteProperty(target.owner, target.name);
      }

      it(`keeps ${target.table}.${target.name} intact`, () => {
        strict.strictEqual(polluted, false);
      });

      it(`nests ${target.table} as an own property of the row`, () => {
        strict.deepStrictEqual(Object.keys(row), [target.table]);
        strict.deepStrictEqual(row[target.table], { [target.name]: value });
      });
    }
  });
}
