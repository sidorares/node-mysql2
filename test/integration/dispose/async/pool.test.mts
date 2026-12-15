import type { RowDataPacket } from '../../../../index.js';
import type { PoolConnection } from '../../../../promise.js';
import { createServer as createNetServer } from 'node:net';
import { describe, it, skip, strict } from 'poku';
import { createPool } from '../../../../promise.js';
import { config } from '../../../common.test.mjs';

if (!('asyncDispose' in Symbol)) {
  skip('Symbol.asyncDispose is not supported in this runtime');
}

await describe('PromisePoolConnection should implement Symbol.asyncDispose', async () => {
  await using pool = createPool({ ...config, connectionLimit: 1 });
  await using conn: PoolConnection = await pool.getConnection();

  it('should be a function', () => {
    strict.strictEqual(typeof conn[Symbol.asyncDispose], 'function');
  });
});

await describe('PromisePool should implement Symbol.asyncDispose', async () => {
  await using pool = createPool({ ...config, connectionLimit: 1 });

  it('should be a function', () => {
    strict.strictEqual(typeof pool[Symbol.asyncDispose], 'function');
  });
});

await describe('await using should release the connection back to the pool', async () => {
  await using pool = createPool({ ...config, connectionLimit: 1 });

  await it('should use and dispose the connection', async () => {
    await using conn: PoolConnection = await pool.getConnection();

    const [rows] = await conn.query<RowDataPacket[]>('SELECT 1');

    strict.deepStrictEqual(rows, [{ 1: 1 }]);
  });

  it('should have returned the connection to the free pool', () => {
    // @ts-expect-error: internal access
    strict.strictEqual(pool.pool._freeConnections.length, 1);
  });
});

await describe('Pool should serve a new connection after await using releases the previous one', async () => {
  await using pool = createPool({ ...config, connectionLimit: 1 });

  await it('should use and dispose the first connection', async () => {
    await using conn: PoolConnection = await pool.getConnection();

    const [rows] = await conn.query<RowDataPacket[]>('SELECT 1');

    strict.deepStrictEqual(rows, [{ 1: 1 }]);
  });

  await it('should use and dispose the second connection', async () => {
    await using conn: PoolConnection = await pool.getConnection();

    const [rows] = await conn.query<RowDataPacket[]>('SELECT 1');

    strict.deepStrictEqual(rows, [{ 1: 1 }]);
  });

  it('should have served both connections with a single pool slot', () => {
    // @ts-expect-error: internal access
    strict.strictEqual(pool.pool._allConnections.length, 1);
  });
});

await describe('asyncDispose should end the pool', async () => {
  await using pool = createPool({ ...config, connectionLimit: 1 });
  const [rows] = await pool.query<RowDataPacket[]>('SELECT 1');

  await pool[Symbol.asyncDispose]();

  it('should have received the query result', () => {
    strict.deepStrictEqual(rows, [{ 1: 1 }]);
  });

  it('should have closed the pool', () => {
    // @ts-expect-error: internal access
    strict.strictEqual(pool.pool._closed, true);
  });
});

await describe('asyncDispose should handle manual end before asyncDispose on pool', async () => {
  await using pool = createPool({ ...config, connectionLimit: 1 });

  await pool.end();
  await pool[Symbol.asyncDispose]();

  it('should have closed the pool', () => {
    // @ts-expect-error: internal access
    strict.strictEqual(pool.pool._closed, true);
  });
});

await describe('asyncDispose should wait for a pool that is still closing', async () => {
  await using pool = createPool({ ...config, connectionLimit: 1 });
  const conn: PoolConnection = await pool.getConnection();
  const query = conn.query('SELECT SLEEP(0.1)');

  let ended = false;
  const end = pool.end().then(() => {
    ended = true;
  });
  await pool[Symbol.asyncDispose]();
  const endedBeforeDispose = ended;
  await Promise.all([query, end]);

  it('should resolve only after the pool has closed', () => {
    strict.strictEqual(endedBeforeDispose, true);
  });
});

await describe('asyncDispose should not rethrow a handled end() error', async () => {
  const closedPort = await new Promise<number>((resolve) => {
    const probe = createNetServer().listen(0, () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });

  await it('should leave the scope without an error', async () => {
    await strict.doesNotReject(async () => {
      await using pool = createPool({ host: '127.0.0.1', port: closedPort });
      pool.getConnection().catch(() => {});

      await pool.end().catch(() => {});
    });
  });
});

await describe('await using should handle manual `destroy` before automatic dispose on pool connection', async () => {
  await using pool = createPool({ ...config, connectionLimit: 1 });

  await it('should not error when connection is destroyed within await using', async () => {
    await using conn: PoolConnection = await pool.getConnection();

    const [rows] = await conn.query<RowDataPacket[]>('SELECT 1');

    strict.deepStrictEqual(rows, [{ 1: 1 }]);
    conn.destroy();
  });

  it('should have removed the destroyed connection from the pool', () => {
    // @ts-expect-error: internal access
    strict.strictEqual(pool.pool._allConnections.length, 0);
  });
});
