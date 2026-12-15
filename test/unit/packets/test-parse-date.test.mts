import { describe, it, strict } from 'poku';
import mysql from '../../../index.js';
import Packet from '../../../lib/packets/packet.js';
import getStaticTextParser from '../../../lib/parsers/static_text_parser.js';
import getTextParser from '../../../lib/parsers/text_parser.js';

const { Types } = mysql;

const lengthCoded = (value: string) =>
  Buffer.concat([Buffer.from([value.length]), Buffer.from(value, 'latin1')]);

const packetOf = (...values: string[]) => {
  const buffer = Buffer.concat([Buffer.alloc(4), ...values.map(lengthCoded)]);

  return new Packet(0, buffer, 0, buffer.length);
};

describe('parseDate: a DATE value of unexpected length', () => {
  it('parses a YYYY-MM-DD value', () => {
    const date = packetOf('2024-02-29').parseDate('Z');

    strict.strictEqual(date?.toISOString(), '2024-02-29T00:00:00.000Z');
  });

  it('returns an invalid date and moves past the value', () => {
    const packet = packetOf('20240229', 'next');
    const date = packet.parseDate('Z');

    strict.ok(date instanceof Date && Number.isNaN(date.getTime()));
    strict.strictEqual(packet.readLengthCodedString('utf8'), 'next');
  });
});

const field = (name: string, columnType: number) => ({
  table: 't',
  name,
  columnType,
  characterSet: 33,
  encoding: 'utf8',
  flags: 0,
  columnLength: 10,
  decimals: 0,
});

for (const [label, build] of [
  ['text', getTextParser],
  ['static text', getStaticTextParser],
] as const) {
  describe(`${label} parser: columns after a malformed DATE`, () => {
    it('reads the next column from its own bytes', () => {
      const fields = [field('d', Types.DATE), field('s', Types.VAR_STRING)];
      const options = { rowsAsArray: false, typeCast: true };
      const config = { typeCast: true, timezone: 'Z' };
      const Parser = build(fields, options, config);
      const parser =
        typeof Parser === 'function'
          ? new Parser(fields, options, config)
          : Parser;
      const row = parser.next(packetOf('20240229', 'next'), fields, options);

      strict.ok(Number.isNaN(row.d.getTime()));
      strict.strictEqual(row.s, 'next');
    });
  });
}
