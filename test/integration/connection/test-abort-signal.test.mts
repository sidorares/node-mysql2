import type { QueryError, RowDataPacket } from '../../../promise.js';
import { getEventListeners } from 'node:events';
import { describe, it, strict } from 'poku';
import { createConnection, createPool } from '../../common.test.mjs';

type ValueRow = RowDataPacket & { value: number };

const rejectionOf = async (promise: Promise<unknown>): Promise<QueryError> => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Error) return error as QueryError;
    throw error;
  }
  throw new Error('Expected a rejection');
};

const digits =
  '(SELECT 0 AS n UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9)';
const tenThousandRows = `SELECT a.n + b.n * 10 + c.n * 100 + d.n * 1000 AS value FROM ${digits} a, ${digits} b, ${digits} c, ${digits} d`;

await describe('AbortSignal against a server', async () => {
  const connection = createConnection();
  const conn = connection.promise();
  await conn.query('SELECT 1');

  await it('rejects a running query and keeps the connection usable', async () => {
    const controller = new AbortController();
    const running = conn.query({
      sql: 'SELECT SLEEP(0.3) AS value',
      signal: controller.signal,
    });
    controller.abort();

    const error = await rejectionOf(running);
    strict.equal(error.name, 'AbortError');
    strict.equal(error.sent, true);

    const [rows] = await conn.query<ValueRow[]>('SELECT 2 AS value');
    strict.deepEqual(rows, [{ value: 2 }]);
    strict.equal(getEventListeners(controller.signal, 'abort').length, 0);
  });

  await it('stops a stream part way and drains the rest of its rows', async () => {
    const controller = new AbortController();
    let received = 0;
    const streamError = new Promise<Error>((resolve) => {
      const stream = connection
        .query({ sql: tenThousandRows, signal: controller.signal })
        .stream();
      stream.on('data', () => {
        received++;
        if (received === 10) controller.abort();
      });
      stream.on('error', resolve);
    });

    const error = await streamError;
    strict.equal(error.name, 'AbortError');
    strict.equal(received, 10);

    const [rows] = await conn.query<ValueRow[]>('SELECT 3 AS value');
    strict.deepEqual(rows, [{ value: 3 }]);
  });

  await it('never runs an execute aborted while its prepare is in flight', async () => {
    const controller = new AbortController();
    const pending = conn.execute({
      sql: 'SELECT ? + 0 AS value',
      values: [4],
      signal: controller.signal,
    });
    controller.abort();

    const error = await rejectionOf(pending);
    strict.equal(error.sent, false);

    const [rows] = await conn.execute<ValueRow[]>('SELECT ? + 0 AS value', [5]);
    strict.deepEqual(rows, [{ value: 5 }]);
  });

  await it('skips an execute queued behind a running query', async () => {
    const head = conn.query<ValueRow[]>('SELECT SLEEP(0.1) AS value');
    const controller = new AbortController();
    const queued = conn.execute({
      sql: 'SELECT ? + 0 AS value',
      values: [6],
      signal: controller.signal,
    });
    controller.abort();

    const error = await rejectionOf(queued);
    strict.equal(error.sent, false);
    strict.deepEqual((await head)[0], [{ value: 0 }]);
  });

  await conn.end();
});

await describe('AbortSignal on a pool against a server', async () => {
  const pool = createPool({ connectionLimit: 1 }).promise();

  await it('gives the next caller a clean connection after an aborted query', async () => {
    const connection = await pool.getConnection();
    const controller = new AbortController();
    const running = connection.query({
      sql: 'SELECT SLEEP(0.3) AS value',
      signal: controller.signal,
    });
    controller.abort();
    const error = await rejectionOf(running);
    connection.release();

    const [rows] = await pool.query<ValueRow[]>('SELECT 7 AS value');
    strict.equal(error.sent, true);
    strict.deepEqual(rows, [{ value: 7 }]);
  });

  await pool.end();
});
