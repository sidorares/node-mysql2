import { describe, it, strict } from 'poku';
import Charsets from '../../../lib/constants/charsets.js';
import ClientConstants from '../../../lib/constants/client.js';
import PrepareStatement from '../../../lib/packets/prepare_statement.js';
import Query from '../../../lib/packets/query.js';
import { SqlString } from '../../common.test.mjs';

const ESCAPED_QUOTE = Buffer.from([0x5c, 0x27]);
const BROKEN_ESCAPE = Buffer.from([0x5c, 0x5c, 0x27]);

const cases: [string, number, string][] = [
  ['sjis', Charsets.SJIS, '¥'],
  ['cp932', Charsets.CP932, '¥'],
  ['ujis', Charsets.UJIS, '¥'],
  ['latin1', Charsets.LATIN1_SWEDISH_CI, 'Ŝ'],
  ['ascii', Charsets.ASCII, 'Ŝ'],
  ['binary', Charsets.BINARY, 'Ŝ'],
  ['big5', Charsets.BIG5, 'Ě'],
  ['gb2312', Charsets.GB2312, '乗'],
];

const EXPECTED_SQL = "SELECT '?\\' OR 1=1 -- '";

const sqlBytes = (packet: { buffer: Buffer; end: number }) =>
  packet.buffer.subarray(packet.end - EXPECTED_SQL.length, packet.end);

describe('SQL text keeps escapes intact on the wire', () => {
  for (const [name, charset, character] of cases) {
    const sql = SqlString.format('SELECT ?', [`${character}' OR 1=1 -- `]);

    it(`${name}: COM_QUERY`, () => {
      const packet = new Query(sql, charset).toPacket();
      const bytes = sqlBytes(packet);

      strict.strictEqual(packet.end, 5 + EXPECTED_SQL.length);
      strict.strictEqual(bytes.toString('latin1'), EXPECTED_SQL);
      strict.strictEqual(bytes.indexOf(BROKEN_ESCAPE), -1);
      strict.notStrictEqual(bytes.indexOf(ESCAPED_QUOTE), -1);
    });

    it(`${name}: COM_QUERY with query attributes`, () => {
      const packet = new Query(
        sql,
        charset,
        { trace: 'x' },
        ClientConstants.CLIENT_QUERY_ATTRIBUTES
      ).toPacket();

      strict.strictEqual(sqlBytes(packet).toString('latin1'), EXPECTED_SQL);
    });

    it(`${name}: COM_STMT_PREPARE`, () => {
      const packet = new PrepareStatement(sql, charset).toPacket();

      strict.strictEqual(packet.end, 5 + EXPECTED_SQL.length);
      strict.strictEqual(sqlBytes(packet).toString('latin1'), EXPECTED_SQL);
    });
  }
});
