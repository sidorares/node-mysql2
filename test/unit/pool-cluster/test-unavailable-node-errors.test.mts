import type { PoolCluster } from '../../../index.js';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { describe, it, strict } from 'poku';
import { createPoolCluster as createPromisePoolCluster } from '../../../promise.js';
import { createPoolCluster } from '../../common.test.mjs';

const clusterOptions = { removeNodeErrorCount: 1, restoreNodeTimeout: 60000 };
const unreachableNode = { host: '127.0.0.1', port: 9 };

const cases = [
  { code: 'POOL_NOEXIST', pattern: 'MISSING*' },
  { code: 'POOL_NONEONLINE', pattern: 'OFFLINE' },
];

const addOfflineNode = (cluster: PoolCluster) => {
  cluster.add('OFFLINE', unreachableNode);
  // @ts-expect-error: internal access
  cluster._increaseErrorCount(cluster._getNode('OFFLINE'));
};

const callbackAfterReturn = (
  call: (callback: (err: NodeJS.ErrnoException | null) => void) => void
) => {
  let returned = false;
  const result = new Promise<[NodeJS.ErrnoException | null, boolean]>(
    (resolve) => call((err) => resolve([err, returned]))
  );
  returned = true;
  return result;
};

for (const { code, pattern } of cases) {
  await describe(`pool cluster ${code} in the callback API`, async () => {
    const cluster = createPoolCluster(clusterOptions);
    addOfflineNode(cluster);

    await it('should emit the error on a query listened to after the call', async () => {
      const query = cluster.of(pattern).query('SELECT 1');
      const [error]: NodeJS.ErrnoException[] = await once(query, 'error');

      strict.equal(error.code, code);
    });

    await it('should pass the error to the query callback asynchronously', async () => {
      const [error, calledAfterReturn] = await callbackAfterReturn((cb) =>
        cluster.of(pattern).query('SELECT 1', cb)
      );

      strict.equal(error?.code, code);
      strict.equal(calledAfterReturn, true);
    });

    await it('should pass the error to the execute callback asynchronously', async () => {
      const [error, calledAfterReturn] = await callbackAfterReturn((cb) =>
        cluster.of(pattern).execute('SELECT 1', [], cb)
      );

      strict.equal(error?.code, code);
      strict.equal(calledAfterReturn, true);
    });

    await it('should pass the error to the getConnection callback asynchronously', async () => {
      const [error, calledAfterReturn] = await callbackAfterReturn((cb) =>
        cluster.getConnection(pattern, cb)
      );

      strict.equal(error?.code, code);
      strict.equal(calledAfterReturn, true);
    });

    await promisify(cluster.end).call(cluster);
  });

  await describe(`pool cluster ${code} in the Promise API`, async () => {
    const cluster = createPromisePoolCluster(clusterOptions);
    // @ts-expect-error: internal access
    const corePoolCluster: PoolCluster = cluster.poolCluster;
    addOfflineNode(corePoolCluster);

    await it('should reject query, execute and getConnection', async () => {
      await strict.rejects(cluster.of(pattern).query('SELECT 1'), { code });
      await strict.rejects(cluster.of(pattern).execute('SELECT 1'), { code });
      await strict.rejects(cluster.getConnection(pattern), { code });
    });

    await cluster.end();
  });
}
