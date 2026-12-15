import type { RowDataPacket } from '../../../promise.js';
import { describe, it, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

type ValueRow = RowDataPacket & { value: number };

const sql = 'SELECT ? AS value';

await describe('Regression #805: prepare() does not share statements with the execute() cache', async () => {
  await describe('closing a prepared statement', async () => {
    const connection = createConnection().promise();
    const statement = await connection.prepare(sql);

    await statement.close();

    await it('should keep execute() working for the same SQL', async () => {
      const [rows] = await connection.execute<ValueRow[]>(sql, [1]);

      strict.deepEqual(rows, [{ value: 1 }]);
    });

    const fresh = await connection.prepare(sql);

    await it('should prepare a new statement for the same SQL', async () => {
      const [rows] = await fresh.execute([2]);

      strict.deepEqual(rows, [{ value: 2 }]);
    });

    await fresh.close();
    await connection.end();
  });

  await describe('closing a prepared statement whose SQL execute() already cached', async () => {
    const connection = createConnection().promise();

    await connection.execute(sql, [3]);
    const statement = await connection.prepare(sql);
    await statement.close();

    await it('should not close the statement execute() reuses', async () => {
      const [rows] = await connection.execute<ValueRow[]>(sql, [4]);

      strict.deepEqual(rows, [{ value: 4 }]);
    });

    await connection.end();
  });

  await describe('execute() evicting statements from a full cache', async () => {
    const connection = createConnection({ maxPreparedStatements: 1 }).promise();
    const statement = await connection.prepare(sql);

    await connection.execute('SELECT 1');
    await connection.execute('SELECT 2');

    await it('should keep the prepared statement open', async () => {
      const [rows] = await statement.execute([5]);

      strict.deepEqual(rows, [{ value: 5 }]);
    });

    await statement.close();
    await connection.end();
  });

  await describe('unprepare() with the SQL of a prepared statement', async () => {
    const connection = createConnection().promise();
    const statement = await connection.prepare(sql);

    connection.unprepare(sql);

    await it('should keep the prepared statement open', async () => {
      const [rows] = await statement.execute([6]);

      strict.deepEqual(rows, [{ value: 6 }]);
    });

    await statement.close();
    await connection.end();
  });

  await describe('two prepared statements for the same SQL', async () => {
    const connection = createConnection().promise();
    const first = await connection.prepare(sql);
    const second = await connection.prepare(sql);

    await first.close();

    await it('should keep the second statement open', async () => {
      const [rows] = await second.execute([7]);

      strict.deepEqual(rows, [{ value: 7 }]);
    });

    await second.close();
    await connection.end();
  });
});
