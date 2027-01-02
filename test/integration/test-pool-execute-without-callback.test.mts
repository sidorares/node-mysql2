import type { QueryError, RowDataPacket } from '../../index.js';
import { describe, it, strict } from 'poku';
import { createPool } from '../common.test.mjs';

type NumberRow = RowDataPacket & { n: number };

await describe('pool.execute() without a callback', async () => {
  const pool = createPool({ connectionLimit: 1 });

  await it('emits the rows on the returned command', async () => {
    const rows = await new Promise<NumberRow[]>((resolve, reject) => {
      const received: NumberRow[] = [];
      pool
        .execute('SELECT ? AS n', [1])
        .on('result', (row: NumberRow) => received.push(row))
        .on('error', reject)
        .on('end', () => resolve(received));
    });

    strict.deepEqual(rows, [{ n: 1 }]);
  });

  await it('streams the rows', async () => {
    const rows: NumberRow[] = [];
    const stream = pool
      .execute('SELECT 1 AS n UNION ALL SELECT ? AS n', [2])
      .stream();

    for await (const row of stream) {
      rows.push(row);
    }

    strict.deepEqual(rows, [{ n: 1 }, { n: 2 }]);
  });

  await it('emits a server error and gives the connection back', async () => {
    const error = await new Promise<QueryError>((resolve) => {
      pool.execute('SELECT missing_column').once('error', resolve);
    });
    const [rows] = await pool.promise().query<NumberRow[]>('SELECT 3 AS n');

    strict.equal(error.code, 'ER_BAD_FIELD_ERROR');
    strict.deepEqual(rows, [{ n: 3 }]);
  });

  await it('emits an error for values that cannot be bound', async () => {
    const error = await new Promise<QueryError>((resolve) => {
      pool
        // @ts-expect-error: testing a value the typings reject
        .execute('SELECT ?', [undefined])
        .once('error', resolve);
    });
    const [rows] = await pool.promise().query<NumberRow[]>('SELECT 4 AS n');

    strict.match(error.message, /must not contain undefined/);
    strict.deepEqual(rows, [{ n: 4 }]);
  });

  await pool.promise().end();

  await it('emits an error once the pool is closed', async () => {
    const error = await new Promise<QueryError>((resolve) => {
      pool.execute('SELECT 1').once('error', resolve);
    });

    strict.equal(error.message, 'Pool is closed.');
  });
});
