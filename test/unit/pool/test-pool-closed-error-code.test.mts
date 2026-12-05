import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import { createServer } from '../../common.test.mjs';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

type PoolError = Error & { code?: string };

const rejection = (promise: Promise<unknown>): Promise<PoolError | null> =>
  promise.then(
    () => null,
    (err: PoolError) => err
  );

await describe('Pool closed error code', async () => {
  const server = await new Promise<ReturnType<typeof createServer>>(
    (resolve) => {
      const listening = createServer(() => resolve(listening));
    }
  );

  // @ts-expect-error: internal access
  const port: number = server._port;

  const pool = mysql.createPool({ port, connectionLimit: 1 }).promise();

  const connecting = rejection(pool.getConnection());
  const queued = rejection(pool.getConnection());
  const ended = pool.end();
  const closed = rejection(pool.getConnection());

  const [connectingError, queuedError, closedError] = await Promise.all([
    connecting,
    queued,
    closed,
  ]);

  await ended;

  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });

  it('should set the code when the pool ends before a connection is established', () => {
    strict.equal(connectingError?.message, 'Pool is closed.');
    strict.equal(connectingError?.code, 'POOL_CLOSED');
  });

  it('should set the code for requests queued when the pool ends', () => {
    strict.equal(queuedError?.message, 'Pool is closed.');
    strict.equal(queuedError?.code, 'POOL_CLOSED');
  });

  it('should set the code when getting a connection from a closed pool', () => {
    strict.equal(closedError?.message, 'Pool is closed.');
    strict.equal(closedError?.code, 'POOL_CLOSED');
  });
});
