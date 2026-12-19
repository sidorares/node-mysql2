import type { PoolCluster, PoolOptions } from '../../../index.js';
import { describe, it, skip, strict } from 'poku';
import { createPoolCluster } from '../../../promise.js';
import { createServer } from '../../common.test.mjs';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

const server = await new Promise<ReturnType<typeof createServer>>((resolve) => {
  const listening = createServer(() => resolve(listening));
});
// @ts-expect-error: internal access
const port: number = server._port;

const cases: { code: string; options: PoolOptions }[] = [
  { code: 'POOL_CONNLIMIT', options: { waitForConnections: false } },
  { code: 'POOL_ENQUEUELIMIT', options: { queueLimit: 1 } },
];

for (const { code, options } of cases) {
  await describe(`pool cluster with a full node pool (${code})`, async () => {
    const cluster = createPoolCluster();
    // @ts-expect-error: internal access
    const corePoolCluster: PoolCluster = cluster.poolCluster;
    corePoolCluster.add('MASTER', { port, connectionLimit: 1, ...options });

    const removed: string[] = [];
    cluster.on('remove', (nodeId) => removed.push(nodeId));

    const held = await cluster.getConnection('MASTER');
    const queued =
      code === 'POOL_ENQUEUELIMIT' ? cluster.getConnection('MASTER') : null;

    await it('should pass the pool error to the caller', async () => {
      await strict.rejects(cluster.getConnection('MASTER'), { code });
    });

    await it('should keep the node and its connections', () => {
      strict.deepEqual(removed, []);
      // @ts-expect-error: internal access
      strict.notEqual(corePoolCluster._getNode('MASTER'), null);
      // @ts-expect-error: internal access
      strict.ok(!held.connection._closing);
    });

    held.release();

    if (queued) {
      await it('should hand the released connection to the queued caller', async () => {
        (await queued).release();
      });
    }

    await it('should serve the next getConnection', async () => {
      (await cluster.getConnection('MASTER')).release();
    });

    await cluster.end();
  });
}

for (const { code, options } of cases) {
  await describe(`pool cluster with a full node and a free node (${code})`, async () => {
    const cluster = createPoolCluster();
    // @ts-expect-error: internal access
    const corePoolCluster: PoolCluster = cluster.poolCluster;
    corePoolCluster.add('PRIMARY', { port, connectionLimit: 1, ...options });
    corePoolCluster.add('REPLICA', { port, connectionLimit: 1, ...options });

    const removed: string[] = [];
    cluster.on('remove', (nodeId) => removed.push(nodeId));

    const held = await cluster.getConnection('PRIMARY');
    const queued =
      code === 'POOL_ENQUEUELIMIT' ? cluster.getConnection('PRIMARY') : null;

    await it('should give the caller a connection from the free node', async () => {
      const connection = await cluster.getConnection('*', 'ORDER');
      // @ts-expect-error: internal access
      const clusterId: string = connection.connection._clusterId;
      connection.release();

      strict.equal(clusterId, 'REPLICA');
    });

    await it('should keep the full node and its connections', () => {
      strict.deepEqual(removed, []);
      // @ts-expect-error: internal access
      strict.equal(corePoolCluster._getNode('PRIMARY').errorCount, 0);
      // @ts-expect-error: internal access
      strict.ok(!held.connection._closing);
    });

    held.release();

    if (queued) {
      await it('should hand the released connection to the queued caller', async () => {
        (await queued).release();
      });
    }

    await cluster.end();
  });
}

await new Promise<void>((resolve) => {
  server.close(() => resolve());
});
