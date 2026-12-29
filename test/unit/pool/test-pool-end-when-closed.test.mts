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

const createSlowServer = async () => {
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
  const slowPort: number = slowServer._port;

  return {
    port: slowPort,
    received,
    respond: () => respond(),
    close: () =>
      new Promise<void>((resolve) => {
        slowServer.close(() => resolve());
      }),
  };
};

// a callback-less end() rethrows its error; catch it here instead of poku
const nextUncaughtException = () => {
  const listeners = process.listeners('uncaughtException');
  process.removeAllListeners('uncaughtException');
  return new Promise<unknown>((resolve) => {
    process.once('uncaughtException', (err) => {
      for (const listener of listeners) {
        process.on('uncaughtException', listener);
      }
      resolve(err);
    });
  });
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

  it('should fail the first end()', () => {
    strict.ok(firstError);
  });

  it('should call back without an error once the pool has closed', () => {
    strict.equal(secondError, undefined);
  });
});

await describe('Pool end() called again while a query is running', async () => {
  const slowServer = await createSlowServer();
  const pool = mysql.createPool({ port: slowServer.port, connectionLimit: 1 });
  const events: string[] = [];

  const query = new Promise<void>((resolve) => {
    pool.query('SELECT 1', () => {
      events.push('query');
      resolve();
    });
  });
  await slowServer.received;

  pool.end(() => events.push('first end'));
  pool.end(() => events.push('second end'));
  const thirdEnd = pool
    .promise()
    .end()
    .then(() => events.push('third end'));
  await new Promise((resolve) => setImmediate(resolve));
  const beforeResponse = [...events];

  slowServer.respond();
  await Promise.all([query, thirdEnd]);
  await slowServer.close();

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

await describe('Pool end() called again after a callback that throws', async () => {
  const slowServer = await createSlowServer();
  const pool = mysql.createPool({ port: slowServer.port, connectionLimit: 1 });
  const connection = await pool.promise().getConnection();
  const connectionError = new Promise<unknown>((resolve) => {
    connection.connection.once('error', resolve);
  });
  const query = connection.query('SELECT SLEEP(1)');
  await slowServer.received;

  const callbackError = new Error('bug in the first callback');
  pool.end(() => {
    throw callbackError;
  });
  pool.end(() => {
    throw new Error('bug in the second callback');
  });
  const third = pool.promise().end();

  slowServer.respond();
  const [, , thrown] = await Promise.all([query, third, connectionError]);
  await slowServer.close();

  await it('should still settle the queued end()', async () => {
    await strict.doesNotReject(third);
  });

  it('should rethrow the error of the first callback', () => {
    strict.equal(thrown, callbackError);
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

  const thrown = nextUncaughtException();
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

await describe('Pool end() without a callback called again with a callback that throws', async () => {
  const pool = mysql.createPool({ port: closedPort, connectionLimit: 1 });
  pool.getConnection(() => {});

  const thrown = nextUncaughtException();
  pool.end();
  pool.end(() => {
    throw new Error('bug in the queued callback');
  });
  const [firstError, [thirdError]] = await Promise.all([thrown, end(pool)]);

  it('should throw the error of the end() without a callback', () => {
    strict.equal(
      (firstError as NodeJS.ErrnoException | undefined)?.code,
      'ECONNREFUSED'
    );
  });

  it('should still call the end() queued after the one that throws', () => {
    strict.equal(thirdError, firstError);
  });
});

await describe('Pool end() whose callback rethrows called again before it fails', async () => {
  const pool = mysql.createPool({ port: closedPort, connectionLimit: 1 });
  pool.getConnection(() => {});

  const thrown = nextUncaughtException();
  pool.end((err) => {
    if (err) {
      throw err;
    }
  });
  const [[firstError], [secondError]] = await Promise.all([
    thrown.then((err): [unknown] => [err]),
    end(pool),
  ]);

  it('should still call the queued end() with the same error', () => {
    strict.ok(firstError);
    strict.equal(secondError, firstError);
  });
});

await new Promise<void>((resolve) => {
  server.close(() => resolve());
});
