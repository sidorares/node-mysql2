import { promisify } from 'node:util';
import { describe, it, strict } from 'poku';
import { createPoolCluster } from '../../common.test.mjs';

await describe('pool cluster add() after end()', async () => {
  const cluster = createPoolCluster();
  const closed = new Error('PoolCluster is closed.');
  cluster.add('NODE1', {});

  const ended = promisify(cluster.end).call(cluster);

  it('should throw while the cluster is ending', () => {
    strict.throws(() => cluster.add('NODE2', {}), closed);
  });

  await ended;

  it('should throw once the cluster has ended', () => {
    strict.throws(() => cluster.add('NODE3', {}), closed);
    strict.throws(() => cluster.add({}), closed);
    strict.throws(() => cluster.add('NODE1', {}), closed);
  });

  it('should not add a node', () => {
    // @ts-expect-error: internal access
    strict.deepEqual(cluster._serviceableNodeIds, ['NODE1']);
    // @ts-expect-error: internal access
    strict.deepEqual(Object.keys(cluster._nodes), ['NODE1']);
  });
});

await describe('pool cluster add() with Object.prototype property names', async () => {
  const cluster = createPoolCluster();
  const ids = ['__proto__', 'constructor', 'toString', 'valueOf'];

  it('should add a node for each id', () => {
    for (const id of ids) {
      strict.doesNotThrow(() => cluster.add(id, {}), id);
      // @ts-expect-error: internal access
      strict.equal(cluster._getNode(id)?.id, id, id);
    }
    // @ts-expect-error: internal access
    strict.deepEqual(cluster._serviceableNodeIds, ids);
    // @ts-expect-error: internal access
    strict.deepEqual(Object.keys(cluster._nodes), ids);
  });

  await promisify(cluster.end).call(cluster);
});
