import { describe, it, strict } from 'poku';
import mysql from '../../../index.js';
import Packet from '../../../lib/packets/packet.js';
import getBinaryParser from '../../../lib/parsers/binary_parser.js';
import getTextParser from '../../../lib/parsers/text_parser.js';

const parsers = [
  { label: 'text', build: getTextParser, header: () => 0 },
  {
    label: 'binary',
    build: getBinaryParser,
    header: (columns: number) => 1 + Math.floor((columns + 7 + 2) / 8),
  },
];

const readRow = (
  { build, header }: (typeof parsers)[number],
  names: string[],
  options: { nestTables?: boolean | string } = {}
) => {
  const fields = names.map((name) => ({
    name,
    table: 't',
    columnType: mysql.Types.VAR_STRING,
    characterSet: 33,
    encoding: 'utf8',
  }));
  const RowParser = build(fields, options, {});
  const buffer = Buffer.concat([
    Buffer.alloc(4 + header(names.length)),
    Buffer.from(names.map((_, i) => `\u0003${100 + i}`).join('')),
  ]);
  const packet = new Packet(0, buffer, 0, buffer.length);

  return new RowParser(fields).next(packet, fields, options);
};

const wideNames = Array.from({ length: 600 }, (_, i) => `column_${i}`);

for (const parser of parsers) {
  describe(`${parser.label} parser: rows are plain objects`, () => {
    it('has the prototype and constructor of an object literal', () => {
      const row = readRow(parser, ['id', 'name']);

      strict.strictEqual(Object.getPrototypeOf(row), Object.prototype);
      strict.strictEqual(row.constructor, Object);
      strict.deepStrictEqual(row, { id: '100', name: '101' });
    });

    it('can be copied and serialized', () => {
      const row = readRow(parser, ['id', 'name']);

      strict.deepStrictEqual({ ...row }, { id: '100', name: '101' });
      strict.deepStrictEqual(structuredClone(row), { id: '100', name: '101' });
      strict.strictEqual(JSON.stringify(row), '{"id":"100","name":"101"}');
    });

    it('keeps nested tables plain', () => {
      const row = readRow(parser, ['id', 'name'], { nestTables: true });

      strict.strictEqual(Object.getPrototypeOf(row.t), Object.prototype);
      strict.deepStrictEqual(row, { t: { id: '100', name: '101' } });
    });

    it('accepts names of inherited properties, numbers and duplicates', () => {
      strict.deepStrictEqual(
        Object.entries(readRow(parser, ['constructor', 'b', '10', 'b'])),
        [
          ['10', '102'],
          ['constructor', '100'],
          ['b', '103'],
        ]
      );
      strict.strictEqual({}.constructor, Object);
    });

    it('accepts no columns and many columns', () => {
      strict.deepStrictEqual(readRow(parser, []), {});
      strict.deepStrictEqual(
        Object.keys(readRow(parser, wideNames)),
        wideNames
      );
    });
  });
}
