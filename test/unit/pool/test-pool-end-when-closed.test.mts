import type { Pool } from '../../../index.js';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import { createServer } from '../../common.test.mjs';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

type EndError = NodeJS.ErrnoException | null | undefined;

const server = await new Promise<ReturnType<typeof createServer>>((resolve) => {
  const listening = createServer(() => resolve(listening));
});

// @ts-expect-error: internal access
const port: number = server._port;

const createPoolWithConnection = async (): Promise<Pool> => {
  const pool = mysql.createPool({ port, connectionLimit: 1 });
  (await pool.promise().getConnection()).release();
  return pool;
};

const end = (pool: Pool) => {
  let returned = false;
  const error = new Promise<[EndError, boolean]>((resolve) => {
    pool.end((err) => resolve([err, returned]));
  });
  returned = true;
  return error;
};

await describe('Pool end() called again with a callback', async () => {
  const pool = await createPoolWithConnection();

  const first = end(pool);
  const second = end(pool);
  const [[firstError], [secondError, calledAfterReturn]] = await Promise.all([
    first,
    second,
  ]);

  it('should end the pool on the first call', () => {
    strict.equal(firstError, undefined);
  });

  it('should call back without an error on the second call', () => {
    strict.equal(secondError, undefined);
  });

  it('should call back after the second call returns', () => {
    strict.equal(calledAfterReturn, true);
  });
});

await describe('Pool end() called again without a callback', async () => {
  const pool = await createPoolWithConnection();

  let thrown: unknown = null;
  pool.end();
  try {
    pool.end();
  } catch (err) {
    thrown = err;
  }

  it('should not throw', () => {
    strict.equal(thrown, null);
  });
});

await describe('Promise pool end() called again', async () => {
  const pool = (await createPoolWithConnection()).promise();

  await pool.end();

  await it('should resolve', async () => {
    await strict.doesNotReject(pool.end());
  });
});

await new Promise<void>((resolve) => {
  server.close(() => resolve());
});
