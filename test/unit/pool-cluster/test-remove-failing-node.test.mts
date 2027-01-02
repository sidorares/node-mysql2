import type { PoolCluster } from '../../../index.js';
import { describe, it, skip, strict } from 'poku';
import { createPoolCluster, createServer } from '../../common.test.mjs';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

const unreachableNode = { host: '127.0.0.1', port: 9 };

const listen = () =>
  new Promise<ReturnType<typeof createServer>>((resolve) => {
    const server = createServer(() => resolve(server));
  });

const close = (cluster: PoolCluster, server: ReturnType<typeof createServer>) =>
  new Promise<void>((resolve, reject) => {
    cluster.end((err) => {
      server.close(() => (err ? reject(err) : resolve()));
    });
  });

const getNodeId = (cluster: PoolCluster) =>
  new Promise<string>((resolve, reject) => {
    cluster.of('*', 'ORDER').getConnection((err, connection) => {
      if (err) return reject(err);
      connection.release();
      // @ts-expect-error: internal access
      resolve(connection._clusterId);
    });
  });

await describe('pool cluster removes a node while its connections are failing', async () => {
  const server = await listen();
  const cluster = createPoolCluster({ removeNodeErrorCount: 1 });
  const removed: string[] = [];
  const warnings: Error[] = [];

  cluster.on('remove', (id: string) => removed.push(id));
  cluster.on('warn', (err) => warnings.push(err));
  cluster.add('DOWN', unreachableNode);
  // @ts-expect-error: internal access
  cluster.add('UP', { host: '127.0.0.1', port: server._port });

  await it('should serve every request from the remaining node', async () => {
    const nodeIds = await Promise.all([
      getNodeId(cluster),
      getNodeId(cluster),
      getNodeId(cluster),
    ]);

    strict.deepEqual(nodeIds, ['UP', 'UP', 'UP']);
  });

  it('should emit remove once', () => {
    strict.deepEqual(removed, ['DOWN']);
  });

  it('should emit the error of the closing pool as a warning', () => {
    const retriedRequests = 3;

    strict.equal(warnings.length, retriedRequests + 1);
  });

  await close(cluster, server);
});

await describe('pool cluster node added again under the id of a removed one', async () => {
  const server = await listen();
  const cluster = createPoolCluster({ removeNodeErrorCount: 1 });

  cluster.once('remove', (id: string) => {
    // @ts-expect-error: internal access
    cluster.add(id, { host: '127.0.0.1', port: server._port });
  });
  cluster.add('NODE', unreachableNode);

  await it('should not be removed by late errors of the old node', async () => {
    const nodeIds = await Promise.all([getNodeId(cluster), getNodeId(cluster)]);

    strict.deepEqual(nodeIds, ['NODE', 'NODE']);
    // @ts-expect-error: internal access
    strict.deepEqual(cluster._serviceableNodeIds, ['NODE']);
  });

  await close(cluster, server);
});
