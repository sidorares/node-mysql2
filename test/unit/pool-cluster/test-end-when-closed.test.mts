import type { PoolCluster } from '../../../index.js';
import { createServer as createNetServer } from 'node:net';
import { describe, it, skip, strict } from 'poku';
import { createPoolCluster, createServer } from '../../common.test.mjs';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

type EndError = NodeJS.ErrnoException | null | undefined;

const server = await new Promise<ReturnType<typeof createServer>>((resolve) => {
  const listening = createServer(() => resolve(listening));
});

// @ts-expect-error: internal access
const port: number = server._port;

const end = (cluster: PoolCluster) => {
  let returned = false;
  const result = new Promise<[EndError, boolean]>((resolve) => {
    cluster.end((err) => resolve([err, returned]));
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

await describe('PoolCluster end() called again once closed', async () => {
  const cluster = createPoolCluster();
  cluster.add('NODE', { port });
  await new Promise<void>((resolve) => {
    cluster.getConnection('NODE', (_err, connection) => {
      connection.release();
      resolve();
    });
  });

  const [firstError] = await end(cluster);
  const [secondError, calledAfterReturn] = await end(cluster);

  it('should end the cluster on the first call', () => {
    strict.equal(firstError, undefined);
  });

  it('should call back without an error after the call returns', () => {
    strict.equal(secondError, undefined);
    strict.equal(calledAfterReturn, true);
  });

  it('should not throw without a callback', () => {
    strict.doesNotThrow(() => cluster.end());
  });
});

await describe('PoolCluster end() called again without nodes', async () => {
  const cluster = createPoolCluster();
  const events: string[] = [];

  const [[firstError, firstAfterReturn], [secondError, secondAfterReturn]] =
    await Promise.all([
      end(cluster).then((result) => {
        events.push('first end');
        return result;
      }),
      end(cluster).then((result) => {
        events.push('second end');
        return result;
      }),
    ]);

  it('should call back after each call returns, without an error', () => {
    strict.deepEqual(
      [firstError, firstAfterReturn, secondError, secondAfterReturn],
      [undefined, true, undefined, true]
    );
  });

  it('should call back in call order', () => {
    strict.deepEqual(events, ['first end', 'second end']);
  });
});

await describe('PoolCluster end() called again while a query is running', async () => {
  const slowServer = await createSlowServer();
  const cluster = createPoolCluster();
  cluster.add('NODE', { port: slowServer.port });
  const events: string[] = [];

  const query = new Promise<void>((resolve) => {
    cluster.of('NODE').query('SELECT 1', () => {
      events.push('query');
      resolve();
    });
  });
  await slowServer.received;

  cluster.end(() => events.push('first end'));
  cluster.end(() => events.push('second end'));
  const third = end(cluster).then(() => events.push('third end'));
  await new Promise((resolve) => setImmediate(resolve));
  const beforeResponse = [...events];

  slowServer.respond();
  await Promise.all([query, third]);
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

await describe('PoolCluster end() with an idle node before a busy one', async () => {
  const slowServer = await createSlowServer();
  const cluster = createPoolCluster();
  cluster.add('IDLE', { port });
  cluster.add('BUSY', { port: slowServer.port });
  const events: string[] = [];

  const query = new Promise<void>((resolve) => {
    cluster.of('BUSY').query('SELECT 1', () => {
      events.push('query');
      resolve();
    });
  });
  await slowServer.received;

  const ended = end(cluster).then(() => events.push('end'));
  await new Promise((resolve) => setImmediate(resolve));
  const beforeResponse = [...events];

  slowServer.respond();
  await Promise.all([query, ended]);
  await slowServer.close();

  it('should not call back while the busy node is still closing', () => {
    strict.deepEqual(beforeResponse, []);
  });
});

await describe('PoolCluster end() called again after a callback that throws', async () => {
  const slowServer = await createSlowServer();
  const cluster = createPoolCluster();
  cluster.add('NODE', { port: slowServer.port });
  const events: string[] = [];
  const connectionError = new Promise<unknown>((resolve) => {
    cluster.getConnection('NODE', (_err, connection) => {
      connection.once('error', resolve);
      connection.query('SELECT SLEEP(1)', () => events.push('query'));
    });
  });
  await slowServer.received;

  const callbackError = new Error('bug in the first callback');
  cluster.end(() => {
    throw callbackError;
  });
  cluster.end(() => {
    throw new Error('bug in the second callback');
  });
  const third = end(cluster).then(([err]) => {
    events.push('third end');
    return err;
  });

  slowServer.respond();
  const [thirdError, thrown] = await Promise.all([third, connectionError]);
  await slowServer.close();

  it('should still call the queued end() after the query', () => {
    strict.deepEqual(events, ['query', 'third end']);
    strict.equal(thirdError, undefined);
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

await describe('PoolCluster end() called again before the first end() fails', async () => {
  const cluster = createPoolCluster({ canRetry: false });
  cluster.add('NODE', { port: closedPort });
  cluster.getConnection('NODE', () => {});

  const [[firstError], [secondError]] = await Promise.all([
    end(cluster),
    end(cluster),
  ]);
  const [thirdError] = await end(cluster);

  it('should pass the first error to the queued end()', () => {
    strict.ok(firstError);
    strict.equal(secondError, firstError);
  });

  it('should call back without an error once the cluster has closed', () => {
    strict.equal(thirdError, undefined);
  });
});

await describe('PoolCluster end() without a callback called again before it fails', async () => {
  const cluster = createPoolCluster({ canRetry: false });
  cluster.add('NODE', { port: closedPort });
  cluster.getConnection('NODE', () => {});

  const thrown = nextUncaughtException();
  cluster.end();
  const [firstError, [secondError]] = await Promise.all([thrown, end(cluster)]);

  it('should still throw the error of the end() without a callback', () => {
    strict.equal(
      (firstError as NodeJS.ErrnoException | undefined)?.code,
      'ECONNREFUSED'
    );
  });

  it('should call the queued end() with the same error', () => {
    strict.equal(secondError, firstError);
  });
});

await describe('PoolCluster end() without a callback called again with a callback that throws', async () => {
  const cluster = createPoolCluster({ canRetry: false });
  cluster.add('NODE', { port: closedPort });
  cluster.getConnection('NODE', () => {});

  const thrown = nextUncaughtException();
  cluster.end();
  cluster.end(() => {
    throw new Error('bug in the queued callback');
  });
  const [firstError, [thirdError]] = await Promise.all([thrown, end(cluster)]);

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

await new Promise<void>((resolve) => {
  server.close(() => resolve());
});
