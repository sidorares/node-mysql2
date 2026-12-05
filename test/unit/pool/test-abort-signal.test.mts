import type {
  PoolConnection,
  QueryError,
  RowDataPacket,
} from '../../../index.js';
import { getEventListeners } from 'node:events';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import ClientFlags from '../../../lib/constants/client.js';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

type HeldQuery = { sql: string; reply: () => void };

type SqlRow = RowDataPacket & { sql: string };

const sqlColumn = {
  catalog: 'def',
  schema: '',
  table: '',
  orgTable: '',
  name: 'sql',
  orgName: '',
  characterSet: 33,
  columnLength: 1024,
  columnType: 253,
  flags: 0,
  decimals: 0,
};

const startServer = async () => {
  const held: HeldQuery[] = [];
  const waiting: ((query: HeldQuery) => void)[] = [];
  const received: string[] = [];

  const server = mysql.createServer((conn) => {
    conn.on('error', () => {});
    conn.serverHandshake({
      protocolVersion: 10,
      serverVersion: '8.0.0-abort-signal-test',
      connectionId: 1,
      statusFlags: 2,
      characterSet: 8,
      capabilityFlags: 0xffffff ^ (ClientFlags.COMPRESS | ClientFlags.SSL),
    });
    conn.on('query', (sql: string) => {
      received.push(sql);
      const query: HeldQuery = {
        sql,
        reply: () => conn.writeTextResult([{ sql }], [sqlColumn]),
      };
      const take = waiting.shift();
      if (take) take(query);
      else held.push(query);
    });
  });

  const port = await new Promise<number>((resolve) => {
    // @ts-expect-error: TODO: implement typings
    server.listen(0, () => {
      // @ts-expect-error: internal access
      resolve(server._server.address().port);
    });
  });

  const nextQuery = () =>
    new Promise<HeldQuery>((resolve) => {
      const query = held.shift();
      if (query) resolve(query);
      else waiting.push(resolve);
    });

  const close = () =>
    new Promise<void>((resolve) => {
      // @ts-expect-error: internal access
      server._server.close(() => resolve());
    });

  return { port, received, nextQuery, close };
};

const rejectionOf = async (promise: Promise<unknown>): Promise<QueryError> => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Error) return error as QueryError;
    throw error;
  }
  throw new Error('Expected a rejection');
};

const abortListeners = (signal: AbortSignal) =>
  getEventListeners(signal, 'abort').length;

const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve));

await describe('AbortSignal on a pool', async () => {
  const server = await startServer();
  const corePool = mysql.createPool({
    host: 'localhost',
    port: server.port,
    user: 'test',
    connectionLimit: 1,
  });
  const pool = corePool.promise();

  const warmup = pool.query('SELECT warmup');
  (await server.nextQuery()).reply();
  await warmup;

  await it('takes an aborted pool.query off the queue before it gets a connection', async () => {
    const head = pool.query<SqlRow[]>('SELECT head');
    const heldHead = await server.nextQuery();
    const controller = new AbortController();
    const waiting = pool.query({
      sql: 'SELECT waiting',
      signal: controller.signal,
    });
    const waitingExecute = pool.execute({
      sql: 'SELECT ?',
      values: [1],
      signal: controller.signal,
    });
    // @ts-expect-error: internal access
    strict.equal(corePool._connectionQueue.length, 2);
    controller.abort();

    const queryError = await rejectionOf(waiting);
    const executeError = await rejectionOf(waitingExecute);
    strict.equal(queryError.name, 'AbortError');
    strict.equal(queryError.sent, false);
    strict.equal(executeError.name, 'AbortError');
    strict.equal(executeError.sent, false);
    // @ts-expect-error: internal access
    strict.equal(corePool._connectionQueue.length, 0);
    strict.equal(abortListeners(controller.signal), 0);

    heldHead.reply();
    await head;
    const after = pool.query<SqlRow[]>('SELECT after');
    const next = await server.nextQuery();
    strict.equal(next.sql, 'SELECT after');
    next.reply();
    strict.deepEqual((await after)[0], [{ sql: 'SELECT after' }]);
    strict.equal(server.received.includes('SELECT waiting'), false);
  });

  await it('keeps the connection busy until the server finishes the aborted query', async () => {
    const controller = new AbortController();
    const inFlight = pool.query({
      sql: 'SELECT in_flight',
      signal: controller.signal,
    });
    const held = await server.nextQuery();
    controller.abort();

    const error = await rejectionOf(inFlight);
    strict.equal(error.sent, true);
    // @ts-expect-error: internal access
    strict.equal(corePool._freeConnections.length, 0);

    const next = pool.query<SqlRow[]>('SELECT next');
    // @ts-expect-error: internal access
    strict.equal(corePool._connectionQueue.length, 1);
    held.reply();
    (await server.nextQuery()).reply();
    strict.deepEqual((await next)[0], [{ sql: 'SELECT next' }]);
    // @ts-expect-error: internal access
    strict.equal(corePool._allConnections.length, 1);
  });

  await it('aborts getConnection while it waits for a free connection', async () => {
    const busy = await pool.getConnection();
    const controller = new AbortController();
    const waiting = pool.getConnection({ signal: controller.signal });
    const callbackError = new Promise<NodeJS.ErrnoException | null>(
      (resolve) => {
        corePool.getConnection({ signal: controller.signal }, (error) =>
          resolve(error)
        );
      }
    );
    // @ts-expect-error: internal access
    strict.equal(corePool._connectionQueue.length, 2);
    controller.abort();

    const error = await rejectionOf(waiting);
    strict.equal(error.name, 'AbortError');
    strict.equal(error.sent, false);
    strict.equal((await callbackError)?.name, 'AbortError');
    // @ts-expect-error: internal access
    strict.equal(corePool._connectionQueue.length, 0);
    strict.equal(abortListeners(controller.signal), 0);
    busy.release();
  });

  await it('puts back a connection the pool picked just before the abort', async () => {
    const controller = new AbortController();
    const outcome = new Promise<{
      error: NodeJS.ErrnoException | null;
      connection: PoolConnection | undefined;
    }>((resolve) => {
      corePool.getConnection(
        { signal: controller.signal },
        (error, connection) => resolve({ error, connection })
      );
    });
    controller.abort();

    const { error, connection } = await outcome;
    strict.equal(error?.name, 'AbortError');
    strict.equal(connection, undefined);
    await nextTurn();
    // @ts-expect-error: internal access
    strict.equal(corePool._freeConnections.length, 1);
    // @ts-expect-error: internal access
    strict.equal(corePool._allConnections.length, 1);
  });

  await it('answers an already aborted getConnection without taking a connection', async () => {
    const reason = new Error('no longer needed');
    const error = await rejectionOf(
      pool.getConnection({ signal: AbortSignal.abort(reason) })
    );
    strict.equal(error.name, 'AbortError');
    strict.equal(error.cause, reason);
    // @ts-expect-error: internal access
    strict.equal(corePool._freeConnections.length, 1);
  });

  await it('stops listening to the signal once a connection is handed over', async () => {
    const controller = new AbortController();
    const connection = await pool.getConnection({ signal: controller.signal });
    strict.equal(abortListeners(controller.signal), 0);
    connection.release();
  });

  await it('rejects a signal that is not an AbortSignal', () => {
    strict.throws(
      () =>
        Reflect.apply(corePool.getConnection, corePool, [
          { signal: {} },
          () => {},
        ]),
      TypeError
    );
    strict.throws(
      () =>
        Reflect.apply(corePool.execute, corePool, [
          { sql: 'SELECT 1', signal: 'abort' },
          () => {},
        ]),
      TypeError
    );
  });

  await pool.end();
  await server.close();
});
