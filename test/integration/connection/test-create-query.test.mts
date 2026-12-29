import type { Query, QueryError, RowDataPacket } from '../../../index.js';
import { describe, it, strict } from 'poku';
import { Connection } from '../../../index.js';
import { createConnection } from '../../common.test.mjs';

await describe('Connection.createQuery without a config', async () => {
  const connection = createConnection();

  const run = (
    create: (
      callback: (err: QueryError | null, rows: RowDataPacket[]) => void
    ) => Query
  ) =>
    new Promise<RowDataPacket[]>((resolve, reject) => {
      const query = create((err, rows) => (err ? reject(err) : resolve(rows)));
      connection.query(query);
    });

  await it('should build a runnable query from sql and a callback', async () => {
    const rows = await run((callback) =>
      Connection.createQuery('SELECT 1 + 1 AS result', callback)
    );

    strict.deepEqual(rows, [{ result: 2 }]);
  });

  await it('should build a runnable query from sql, values and a callback', async () => {
    const rows = await run((callback) =>
      Connection.createQuery('SELECT ? + ? AS result', [1, 2], callback)
    );

    strict.deepEqual(rows, [{ result: 3 }]);
  });

  it('should build a query from sql alone', () => {
    const query = Connection.createQuery('SELECT 1');

    strict.equal(query.sql, 'SELECT 1');
  });

  connection.end();
});
