import type { ResultSetHeader, RowDataPacket } from '../../../index.js';
import { describe, it, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

type BoundRow = RowDataPacket & { bound: Date | null };
type StoredRow = RowDataPacket & { created_at: Date | null };

await describe('Bind an invalid Date', async () => {
  const connection = createConnection().promise();
  const values = [new Date('2026-13-01')];

  await connection.query(
    'CREATE TEMPORARY TABLE invalid_dates (created_at DATETIME)'
  );

  for (const method of ['query', 'execute'] as const) {
    const run = <T extends ResultSetHeader | RowDataPacket[]>(sql: string) =>
      method === 'query'
        ? connection.query<T>(sql, values)
        : connection.execute<T>(sql, values);

    await it(`${method}() binds it as NULL`, async () => {
      const [rows] = await run<BoundRow[]>('SELECT ? AS bound');

      strict.equal(rows[0].bound, null);
    });

    await it(`${method}() stores it as NULL`, async () => {
      await connection.query('DELETE FROM invalid_dates');
      await run('INSERT INTO invalid_dates VALUES (?)');
      const [rows] = await connection.query<StoredRow[]>(
        'SELECT created_at FROM invalid_dates'
      );

      strict.equal(rows.length, 1);
      strict.equal(rows[0].created_at, null);
    });

    await it(`${method}() matches no rows when comparing with it`, async () => {
      await connection.query('DELETE FROM invalid_dates');
      await connection.query(
        "INSERT INTO invalid_dates VALUES ('2026-01-01'), ('2026-12-01')"
      );
      const [result] = await run<ResultSetHeader>(
        'DELETE FROM invalid_dates WHERE created_at >= ?'
      );

      strict.equal(result.affectedRows, 0);
    });
  }

  await connection.end();
});
