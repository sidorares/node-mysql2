import type { Pool } from '../../../index.js';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import { createServer } from '../../common.test.mjs';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

type PoolError = NodeJS.ErrnoException | null;

const getConnectionError = (pool: Pool) => {
  let synchronous = true;
  let calledSynchronously = false;

  const error = new Promise<PoolError>((resolve) => {
    pool.getConnection((err, connection) => {
      calledSynchronously = synchronous;
      connection?.release();
      resolve(err);
    });
  });

  synchronous = false;

  return { error, calledSynchronously: () => calledSynchronously };
};

const queryError = (pool: Pool) => {
  let thrown: unknown = null;

  const error = new Promise<PoolError>((resolve) => {
    try {
      pool.query('SELECT 1').on('error', resolve);
    } catch (err) {
      thrown = err;
      resolve(null);
    }
  });

  return { error, thrown: () => thrown };
};

const promiseError = (pool: Pool) =>
  pool
    .promise()
    .getConnection()
    .then(
      (connection) => {
        connection.release();
        return null;
      },
      (err: NodeJS.ErrnoException) => err
    );

const server = await new Promise<ReturnType<typeof createServer>>((resolve) => {
  const listening = createServer(() => resolve(listening));
});

// @ts-expect-error: internal access
const port: number = server._port;

await describe('Pool queueLimit reached', async () => {
  const pool = mysql.createPool({ port, connectionLimit: 1, queueLimit: 1 });
  const held = await pool.promise().getConnection();
  const queued = pool.promise().getConnection();

  const callback = getConnectionError(pool);
  const query = queryError(pool);
  const promise = promiseError(pool);

  const [callbackError, queryErr, promiseErr] = await Promise.all([
    callback.error,
    query.error,
    promise,
  ]);

  held.release();
  (await queued).release();
  await pool.promise().end();

  it('should not throw from pool.query() without a callback', () => {
    strict.equal(query.thrown(), null);
  });

  it('should emit the error to a listener attached after pool.query()', () => {
    strict.equal(queryErr?.message, 'Queue limit reached.');
    strict.equal(queryErr?.code, 'POOL_ENQUEUELIMIT');
  });

  it('should not call the getConnection callback synchronously', () => {
    strict.equal(callback.calledSynchronously(), false);
  });

  it('should set the code on the getConnection error', () => {
    strict.equal(callbackError?.message, 'Queue limit reached.');
    strict.equal(callbackError?.code, 'POOL_ENQUEUELIMIT');
  });

  it('should set the code on the promise getConnection rejection', () => {
    strict.equal(promiseErr?.message, 'Queue limit reached.');
    strict.equal(promiseErr?.code, 'POOL_ENQUEUELIMIT');
  });
});

await describe('Pool without waitForConnections', async () => {
  const pool = mysql.createPool({
    port,
    connectionLimit: 1,
    waitForConnections: false,
  });
  const held = await pool.promise().getConnection();

  const callback = getConnectionError(pool);
  const query = queryError(pool);
  const promise = promiseError(pool);

  const [callbackError, queryErr, promiseErr] = await Promise.all([
    callback.error,
    query.error,
    promise,
  ]);

  held.release();
  await pool.promise().end();

  it('should not call the getConnection callback synchronously', () => {
    strict.equal(callback.calledSynchronously(), false);
  });

  it('should set the code on the getConnection error', () => {
    strict.equal(callbackError?.message, 'No connections available.');
    strict.equal(callbackError?.code, 'POOL_CONNLIMIT');
  });

  it('should emit the coded error from pool.query()', () => {
    strict.equal(query.thrown(), null);
    strict.equal(queryErr?.code, 'POOL_CONNLIMIT');
  });

  it('should set the code on the promise getConnection rejection', () => {
    strict.equal(promiseErr?.code, 'POOL_CONNLIMIT');
  });
});

await new Promise<void>((resolve) => {
  server.close(() => resolve());
});
