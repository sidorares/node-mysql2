import type { PoolCluster } from '../../../index.js';
import { promisify } from 'node:util';
import { describe, it, skip, strict } from 'poku';
import { createPoolCluster, createServer } from '../../common.test.mjs';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

const server = await new Promise<ReturnType<typeof createServer>>((resolve) => {
  const listening = createServer(() => resolve(listening));
});

// @ts-expect-error: internal access
const port: number = server._port;

const createEndedCluster = async (): Promise<PoolCluster> => {
  const cluster = createPoolCluster();
  cluster.add('NODE', { port });
  await new Promise<void>((resolve, reject) => {
    cluster.getConnection('NODE', (err, connection) => {
      if (err) return reject(err);
      connection.release();
      resolve();
    });
  });
  await promisify(cluster.end).call(cluster);
  return cluster;
};

await describe('pool cluster remove() after end()', async () => {
  const cluster = await createEndedCluster();

  let thrown: unknown = null;
  try {
    cluster.remove('NODE');
  } catch (err) {
    thrown = err;
  }

  it('should not throw', () => {
    strict.equal(thrown, null);
  });
});

await describe('pool cluster getConnection() after end()', async () => {
  const cluster = await createEndedCluster();
  cluster.on('warn', () => {});

  const error = await new Promise<NodeJS.ErrnoException | null>((resolve) => {
    cluster.getConnection('NODE', (err) => resolve(err));
  });

  it('should pass the closed pool error to the callback', () => {
    strict.equal(error?.message, 'Pool is closed.');
  });
});

await new Promise<void>((resolve) => {
  server.close(() => resolve());
});
