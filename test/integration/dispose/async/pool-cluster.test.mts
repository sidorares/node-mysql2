import type { RowDataPacket } from '../../../../index.js';
import type { PoolConnection } from '../../../../promise.js';
import { createServer as createNetServer } from 'node:net';
import { describe, it, skip, strict } from 'poku';
import { createPoolCluster } from '../../../../promise.js';
import { config } from '../../../common.test.mjs';

if (!('asyncDispose' in Symbol)) {
  skip('Symbol.asyncDispose is not supported in this runtime');
}

await describe('PromisePoolCluster should implement Symbol.asyncDispose', async () => {
  await using cluster = createPoolCluster();

  cluster.add('MASTER', config);

  it('should be a function', () => {
    strict.strictEqual(typeof cluster[Symbol.asyncDispose], 'function');
  });
});

await describe('asyncDispose should end the pool cluster', async () => {
  await using cluster = createPoolCluster();

  cluster.add('MASTER', config);

  const [rows] = await cluster.of('*').query<RowDataPacket[]>('SELECT 1');

  await cluster[Symbol.asyncDispose]();

  it('should have received the query result', () => {
    strict.deepStrictEqual(rows, [{ 1: 1 }]);
  });

  it('should have closed the pool cluster', () => {
    // @ts-expect-error: internal access
    strict.strictEqual(cluster.poolCluster._closed, true);
  });
});

await describe('asyncDispose should handle manual end before asyncDispose on pool cluster', async () => {
  await using cluster = createPoolCluster();

  cluster.add('MASTER', config);
  await cluster.end();
  await cluster[Symbol.asyncDispose]();

  it('should have closed the pool cluster', () => {
    // @ts-expect-error: internal access
    strict.strictEqual(cluster.poolCluster._closed, true);
  });
});

await describe('asyncDispose should wait for a pool cluster that is still closing', async () => {
  await using cluster = createPoolCluster();

  cluster.add('MASTER', config);

  const conn: PoolConnection = await cluster.getConnection('MASTER');
  const query = conn.query('SELECT SLEEP(0.1)');

  let ended = false;
  const end = cluster.end().then(() => {
    ended = true;
  });
  await cluster[Symbol.asyncDispose]();
  const endedBeforeDispose = ended;
  await Promise.all([query, end]);

  it('should resolve only after the pool cluster has closed', () => {
    strict.strictEqual(endedBeforeDispose, true);
  });
});

await describe('asyncDispose should not rethrow a handled end() error on pool cluster', async () => {
  const closedPort = await new Promise<number>((resolve) => {
    const probe = createNetServer().listen(0, () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });

  await it('should leave the scope without an error', async () => {
    await strict.doesNotReject(async () => {
      await using cluster = createPoolCluster({ canRetry: false });

      cluster.add('MASTER', { host: '127.0.0.1', port: closedPort });
      cluster.getConnection('MASTER').catch(() => {});

      await cluster.end().catch(() => {});
    });
  });
});
