import type { Pool } from '../../../index.js';
import { createServer as createNetServer } from 'node:net';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import { createServer } from '../../common.test.mjs';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

type EndError = NodeJS.ErrnoException | null | undefined;

const server = await new Promise<ReturnType<typeof createServer>>((resolve) => {
  const listening = createServer(() => resolve(listening));
});

// @ts-expect-error: internal access
const port: number = server._port;

const createPoolWithConnection = async (): Promise<Pool> => {
  const pool = mysql.createPool({ port, connectionLimit: 1 });
  (await pool.promise().getConnection()).release();
  return pool;
};

const end = (pool: Pool) => {
  let returned = false;
  const result = new Promise<[EndError, boolean]>((resolve) => {
    pool.end((err) => resolve([err, returned]));
  });
  returned = true;
  return result;
};

await describe('Pool end() called again with a callback', async () => {
  const pool = await createPoolWithConnection();

  const first = end(pool);
  const second = end(pool);
  const [[firstError], [secondError, calledAfterReturn]] = await Promise.all([
    first,
    second,
  ]);

  it('should end the pool on the first call', () => {
    strict.equal(firstError, undefined);
  });

  it('should call back without an error on the second call', () => {
    strict.equal(secondError, undefined);
  });

  it('should call back after the second call returns', () => {
    strict.equal(calledAfterReturn, true);
  });
});

await describe('Pool end() called again without a callback', async () => {
  const pool = await createPoolWithConnection();

  pool.end();

  it('should not throw', () => {
    strict.doesNotThrow(() => pool.end());
  });
});

await describe('Promise pool end() called again', async () => {
  const pool = (await createPoolWithConnection()).promise();

  await pool.end();

  await it('should resolve', async () => {
    await strict.doesNotReject(pool.end());
  });
});

await describe('Pool end() called again after the first end() failed', async () => {
  const pool = mysql.createPool({ port, connectionLimit: 1 });
  const connection = await pool.promise().getConnection();
  // @ts-expect-error: internal access
  connection.connection._realEnd();

  const [[firstError], [secondError]] = await Promise.all([
    end(pool),
    end(pool),
  ]);
  const [laterError] = await end(pool);

  it('should fail the first end()', () => {
    strict.ok(firstError);
  });

  it('should pass the same error to every later end()', () => {
    strict.equal(secondError, firstError);
    strict.equal(laterError, firstError);
  });
});

await describe('Pool end() called again while a query is running', async () => {
  let respond = () => {};
  let queryReceived = () => {};
  const received = new Promise<void>((resolve) => {
    queryReceived = resolve;
  });
  const slowServer = await new Promise<ReturnType<typeof createServer>>(
    (resolve) => {
      const listening = createServer(
        () => resolve(listening),
        (conn) => {
          conn.on('query', () => {
            respond = () => conn.writeOk();
            queryReceived();
          });
        }
      );
    }
  );
  // @ts-expect-error: internal access
  const pool = mysql.createPool({ port: slowServer._port, connectionLimit: 1 });
  const events: string[] = [];

  const query = new Promise<void>((resolve) => {
    pool.query('SELECT 1', () => {
      events.push('query');
      resolve();
    });
  });
  await received;

  pool.end(() => events.push('first end'));
  pool.end(() => events.push('second end'));
  const thirdEnd = pool
    .promise()
    .end()
    .then(() => events.push('third end'));
  await new Promise((resolve) => setImmediate(resolve));
  const beforeResponse = [...events];

  respond();
  await Promise.all([query, thirdEnd]);

  await new Promise<void>((resolve) => {
    slowServer.close(() => resolve());
  });

  it('should not call back while the query is still running', () => {
    strict.deepEqual(beforeResponse, []);
  });

  it('should call back after the first end(), in call order', () => {
    strict.deepEqual(
      events.filter((event) => event !== 'query'),
      ['first end', 'second end', 'third end']
    );
  });
});

const closedPort = await new Promise<number>((resolve) => {
  const probe = createNetServer().listen(0, () => {
    const { port } = probe.address() as { port: number };
    probe.close(() => resolve(port));
  });
});

await describe('Pool end() called again before the first end() fails', async () => {
  const pool = mysql.createPool({ port: closedPort, connectionLimit: 1 });
  pool.getConnection(() => {});

  const [[firstError], [secondError]] = await Promise.all([
    end(pool),
    end(pool),
  ]);

  it('should pass the first error to the queued end()', () => {
    strict.ok(firstError);
    strict.equal(secondError, firstError);
  });
});

await describe('Pool end() without a callback called again before it fails', async () => {
  const pool = mysql.createPool({ port: closedPort, connectionLimit: 1 });
  pool.getConnection(() => {});

  const listeners = process.listeners('uncaughtException');
  process.removeAllListeners('uncaughtException');
  const thrown = new Promise<unknown>((resolve) => {
    process.once('uncaughtException', (err) => {
      for (const listener of listeners) {
        process.on('uncaughtException', listener);
      }
      resolve(err);
    });
  });
  pool.end();
  const second = pool
    .promise()
    .end()
    .then(
      () => null,
      (err: unknown) => err
    );

  const [firstError, secondError] = await Promise.all([thrown, second]);

  it('should still throw the error of the end() without a callback', () => {
    strict.ok(firstError);
  });

  it('should reject the queued end() with the same error', () => {
    strict.equal(secondError, firstError);
  });
});

await new Promise<void>((resolve) => {
  server.close(() => resolve());
});
