import type { PoolCluster } from '../../../promise.js';
import { describe, it, skip, strict } from 'poku';
import { createPoolCluster } from '../../../promise.js';
import { createServer } from '../../common.test.mjs';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

const server = await new Promise<ReturnType<typeof createServer>>((resolve) => {
  const listening = createServer(() => resolve(listening));
});

// @ts-expect-error: internal access
const port: number = server._port;

const createEndedCluster = async (): Promise<PoolCluster> => {
  const cluster = createPoolCluster();
  cluster.add('NODE', { port });
  (await cluster.getConnection('NODE')).release();
  await cluster.end();
  return cluster;
};

await describe('pool cluster remove() after end()', async () => {
  const cluster = await createEndedCluster();

  it('should not throw', () => {
    // @ts-expect-error: TODO: implement typings
    strict.doesNotThrow(() => cluster.remove('NODE'));
  });
});

await describe('pool cluster getConnection() after end()', async () => {
  const cluster = await createEndedCluster();
  cluster.on('warn', () => {});

  await it('should reject with the closed pool error', async () => {
    await strict.rejects(cluster.getConnection('NODE'), {
      message: 'Pool is closed.',
    });
  });
});

await new Promise<void>((resolve) => {
  server.close(() => resolve());
});
