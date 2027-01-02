import type { RowDataPacket } from '../../../../index.js';
import process from 'node:process';
import { describe, it, skip, strict } from 'poku';
import { createConnection } from '../../../common.test.mjs';

if (`${process.env.MYSQL_CONNECTION_URL}`.includes('pscale_pw_')) {
  skip('PlanetScale: unsupported non-UTF8 charsets');
}

type DecodedRow = RowDataPacket & { text: string };
type EchoRow = RowDataPacket & { bytes: string; text: string };

await describe('LATIN1 connections follow the server latin1 table', async () => {
  const bytes = Array.from({ length: 256 }, (_, byte) =>
    byte.toString(16).toUpperCase().padStart(2, '0')
  ).join('');

  const utf8Connection = createConnection().promise();
  const [[{ text }]] = await utf8Connection.query<DecodedRow[]>(
    `SELECT CONVERT(CONVERT(X'${bytes}' USING latin1) USING utf8mb4) AS text`
  );
  await utf8Connection.end();

  const connection = createConnection({ charset: 'LATIN1' }).promise();
  const sql = 'SELECT HEX(?) AS bytes, ? AS text';

  for (const method of ['query', 'execute'] as const) {
    const echo = async (values: string[]) => {
      const [rows] =
        method === 'query'
          ? await connection.query<EchoRow[]>(sql, values)
          : await connection.execute<EchoRow[]>(sql, values);

      return rows[0];
    };

    await it(`${method}() sends and reads every latin1 character`, async () => {
      const row = await echo([text, text]);

      strict.equal(row.bytes, bytes);
      strict.equal(row.text, text);
    });

    await it(`${method}() sends "?" for a character latin1 lacks`, async () => {
      const row = await echo(['ł', '日本']);

      strict.equal(row.bytes, '3F');
      strict.equal(row.text, '??');
    });
  }

  await it('reads a column name in latin1', async () => {
    const [rows] = await connection.query<RowDataPacket[]>('SELECT 1 AS `€`');

    strict.deepEqual(rows, [{ '€': 1 }]);
  });

  await connection.end();
});
