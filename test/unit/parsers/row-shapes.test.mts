import process from 'node:process';
import v8 from 'node:v8';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import Packet from '../../../lib/packets/packet.js';
import getBinaryParser from '../../../lib/parsers/binary_parser.js';
import getTextParser from '../../../lib/parsers/text_parser.js';

if (process.versions.bun || process.versions.deno) {
  skip('Needs the native functions of V8 in Node.js');
}

v8.setFlagsFromString('--allow-natives-syntax');

const haveSameShape = new Function('a', 'b', 'return %HaveSameMap(a, b)');

const parsers = [
  { label: 'text', build: getTextParser, header: () => 0 },
  {
    label: 'binary',
    build: getBinaryParser,
    header: (columns: number) => 1 + Math.floor((columns + 7 + 2) / 8),
  },
];

const readRows = (
  { build, header }: (typeof parsers)[number],
  names: string[],
  nestTables: boolean
) => {
  const fields = names.map((name) => ({
    name,
    table: 't',
    columnType: mysql.Types.VAR_STRING,
    characterSet: 33,
    encoding: 'utf8',
  }));
  const options = { nestTables };
  const RowParser = build(fields, options, {});
  const parser = new RowParser(fields);
  const buffer = Buffer.concat([
    Buffer.alloc(4 + header(names.length)),
    Buffer.from('\u0005value'.repeat(names.length)),
  ]);

  return Array.from({ length: 20 }, () => {
    const packet = new Packet(0, buffer, 0, buffer.length);
    const row = parser.next(packet, fields, options);

    return nestTables ? row.t : row;
  });
};

for (const parser of parsers) {
  for (const nestTables of [false, true]) {
    describe(`${parser.label} parser: row shapes, nestTables: ${nestTables}`, () => {
      const rowsInUse = Array.from({ length: 2000 }, (_, i) =>
        readRows(parser, [`first_${i}`, 'second'], nestTables)
      );
      const names = Array.from({ length: 50 }, (_, i) => `column_${i}`);
      const rows = readRows(parser, names, nestTables);

      it('rows of one query share a shape after many other queries', () => {
        strict.strictEqual(rowsInUse.length, 2000);
        strict.strictEqual(haveSameShape(rows[18], rows[19]), true);
      });

      it('objects of the application still share a shape', () => {
        const createObject = () => {
          const object: Record<string, number> = {};
          object[`app_${parser.label}_${nestTables}`] = 1;
          return object;
        };

        strict.strictEqual(haveSameShape(createObject(), createObject()), true);
      });
    });
  }
}
