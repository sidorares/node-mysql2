import type { RowDataPacket } from '../../../../index.js';
import process from 'node:process';
import { describe, it, skip, strict } from 'poku';
import { createConnection } from '../../../common.test.mjs';

if (`${process.env.MYSQL_CONNECTION_URL}`.includes('pscale_pw_')) {
  skip('PlanetScale: unsupported non-UTF8 charsets');
}

const PAYLOAD = "' OR 1=1 -- ";
const SQL =
  "SELECT COUNT(*) AS matches FROM (SELECT 1 UNION SELECT 2 UNION SELECT 3) AS candidates WHERE 'x' = ?";

const cases: [string, string, string][] = [
  ['SJIS', '¥', 'ｱ漢字'],
  ['CP932', '¥', 'ｱ漢字'],
  ['UJIS', '¥', 'ｱ漢字'],
  ['LATIN1', 'Ŝ', 'café'],
  ['ASCII', 'Ŝ', 'plain'],
  ['BINARY', 'Ŝ', 'plain'],
  ['BIG5', 'ê', '中文'],
  ['GB2312', '乗', '中文'],
  ['GBK', '¥', '中文'],
];

const asText = (value: string | Buffer) =>
  Buffer.isBuffer(value) ? value.toString('latin1') : value;

for (const [charset, character, text] of cases) {
  await describe(`Escaping on a ${charset} connection`, async () => {
    const connection = createConnection({ charset }).promise();

    await it('should keep a crafted value inside its string literal', async () => {
      const [rows] = await connection.query<RowDataPacket[]>(SQL, [
        `${character}${PAYLOAD}`,
      ]);

      strict.strictEqual(Number(rows[0].matches), 0);
    });

    await it('should read the substituted value back as one literal', async () => {
      const [rows] = await connection.query<RowDataPacket[]>(
        'SELECT ? AS value',
        [`${character}${PAYLOAD}`]
      );

      strict.strictEqual(asText(rows[0].value), `?${PAYLOAD}`);
    });

    await it('should keep characters the charset represents', async () => {
      const [rows] = await connection.query<RowDataPacket[]>(
        'SELECT ? AS value',
        [text]
      );

      strict.strictEqual(asText(rows[0].value), text);
    });

    await connection.end();
  });
}
