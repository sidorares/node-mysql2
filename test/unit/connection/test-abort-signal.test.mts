import type { QueryError, RowDataPacket } from '../../../index.js';
import { getEventListeners } from 'node:events';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import ClientFlags from '../../../lib/constants/client.js';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

type HeldQuery = {
  sql: string;
  reply: () => void;
  fail: () => void;
  drop: () => void;
};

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
  const prepared: string[] = [];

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
        fail: () =>
          conn.writeError({
            code: 1317,
            message: 'Query execution was interrupted',
          }),
        // @ts-expect-error: internal access
        drop: () => conn.stream.destroy(),
      };
      const take = waiting.shift();
      if (take) take(query);
      else held.push(query);
    });
    conn.on('stmt_prepare', (sql: string) => {
      prepared.push(sql);
      conn.writeError({ code: 1105, message: 'Prepare is not supported' });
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

  return { port, received, prepared, nextQuery, close };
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

await describe('AbortSignal on a connection', async () => {
  const server = await startServer();
  const connection = mysql.createConnection({
    host: 'localhost',
    port: server.port,
    user: 'test',
  });
  const conn = connection.promise();

  const warmup = conn.query('SELECT warmup');
  (await server.nextQuery()).reply();
  await warmup;

  await it('rejects a query in flight at once and discards its late reply', async () => {
    const controller = new AbortController();
    const inFlight = conn.query({
      sql: 'SELECT in_flight',
      signal: controller.signal,
    });
    const held = await server.nextQuery();
    controller.abort();

    const error = await rejectionOf(inFlight);
    strict.equal(error.name, 'AbortError');
    strict.equal(error.code, 'ABORT_ERR');
    strict.equal(error.sent, true);
    strict.equal(error.cause, controller.signal.reason);
    strict.equal(abortListeners(controller.signal), 0);

    const next = conn.query<SqlRow[]>('SELECT next');
    held.reply();
    (await server.nextQuery()).reply();
    const [rows] = await next;
    strict.deepEqual(rows, [{ sql: 'SELECT next' }]);
  });

  await it('never sends a queued query or execute whose signal aborts', async () => {
    const head = conn.query<SqlRow[]>('SELECT head');
    const heldHead = await server.nextQuery();
    const controller = new AbortController();
    const queued = conn.query({
      sql: 'SELECT skipped',
      signal: controller.signal,
    });
    const queuedExecute = conn.execute({
      sql: 'SELECT ?',
      values: [1],
      signal: controller.signal,
    });
    controller.abort(new Error('caller left'));

    const queryError = await rejectionOf(queued);
    const executeError = await rejectionOf(queuedExecute);
    strict.equal(queryError.name, 'AbortError');
    strict.equal(queryError.sent, false);
    strict.equal(executeError.name, 'AbortError');
    strict.equal(executeError.sent, false);
    strict.equal(abortListeners(controller.signal), 0);

    const tail = conn.query<SqlRow[]>('SELECT tail');
    heldHead.reply();
    (await server.nextQuery()).reply();
    strict.deepEqual((await head)[0], [{ sql: 'SELECT head' }]);
    strict.deepEqual((await tail)[0], [{ sql: 'SELECT tail' }]);
    strict.equal(server.received.includes('SELECT skipped'), false);
  });

  await it('answers an already aborted signal asynchronously without queuing', async () => {
    const reason = new Error('already gone');
    let returned = false;
    const outcome = await new Promise<{
      error: QueryError | null;
      afterReturn: boolean;
    }>((resolve) => {
      connection.query(
        { sql: 'SELECT never', signal: AbortSignal.abort(reason) },
        (error) => resolve({ error, afterReturn: returned })
      );
      returned = true;
    });

    strict.equal(outcome.afterReturn, true);
    strict.equal(outcome.error?.name, 'AbortError');
    strict.equal(outcome.error?.sent, false);
    strict.equal(outcome.error?.cause, reason);

    const after = conn.query<SqlRow[]>('SELECT after_aborted');
    const next = await server.nextQuery();
    strict.equal(next.sql, 'SELECT after_aborted');
    next.reply();
    await after;
  });

  await it('never prepares an execute whose signal is already aborted', async () => {
    const error = await rejectionOf(
      conn.execute({
        sql: 'SELECT ? AS already_aborted',
        values: [1],
        signal: AbortSignal.abort(),
      })
    );
    strict.equal(error.name, 'AbortError');
    strict.equal(error.sent, false);

    const after = conn.query<SqlRow[]>('SELECT after_aborted_execute');
    (await server.nextQuery()).reply();
    await after;
    strict.equal(
      server.prepared.includes('SELECT ? AS already_aborted'),
      false
    );
  });

  await it('cancels the pending timeout when the signal aborts first', async () => {
    const controller = new AbortController();
    const outcomes: (QueryError | null)[] = [];
    const query = connection.query(
      {
        sql: 'SELECT abort_before_timeout',
        timeout: 60_000,
        signal: controller.signal,
      },
      (error) => outcomes.push(error)
    );
    const held = await server.nextQuery();
    controller.abort();

    // @ts-expect-error: internal access
    strict.equal(query.queryTimeout, null);

    const after = conn.query<SqlRow[]>('SELECT after_abort_before_timeout');
    held.reply();
    (await server.nextQuery()).reply();
    await after;
    strict.equal(outcomes.length, 1);
    strict.equal(outcomes[0]?.name, 'AbortError');
  });

  await it('keeps the result when the signal aborts after the reply was read', async () => {
    const controller = new AbortController();
    const result = new Promise<{
      error: QueryError | null;
      rows: unknown;
    }>((resolve) => {
      connection
        .query(
          { sql: 'SELECT finished', signal: controller.signal },
          (error, rows) => resolve({ error, rows })
        )
        .once('end', () => controller.abort());
    });
    (await server.nextQuery()).reply();

    const { error, rows } = await result;
    strict.equal(error, null);
    strict.deepEqual(rows, [{ sql: 'SELECT finished' }]);
    strict.equal(abortListeners(controller.signal), 0);
  });

  await it('reports nothing more when the server answers the aborted query with an error', async () => {
    const controller = new AbortController();
    const outcomes: (QueryError | null)[] = [];
    connection.query(
      { sql: 'SELECT interrupted', signal: controller.signal },
      (error) => outcomes.push(error)
    );
    const held = await server.nextQuery();
    controller.abort();
    held.fail();

    const after = conn.query<SqlRow[]>('SELECT after_error');
    (await server.nextQuery()).reply();
    strict.deepEqual((await after)[0], [{ sql: 'SELECT after_error' }]);
    strict.equal(outcomes.length, 1);
    strict.equal(outcomes[0]?.name, 'AbortError');
  });

  await it('destroys a stream with the AbortError and delivers no rows after it', async () => {
    const controller = new AbortController();
    const rows: unknown[] = [];
    const streamError = new Promise<Error>((resolve) => {
      const stream = connection
        .query({ sql: 'SELECT streamed', signal: controller.signal })
        .stream();
      stream.on('data', (row) => rows.push(row));
      stream.on('error', resolve);
    });
    const held = await server.nextQuery();
    controller.abort();

    const error = await streamError;
    strict.equal(error.name, 'AbortError');

    const after = conn.query<SqlRow[]>('SELECT after_stream');
    held.reply();
    (await server.nextQuery()).reply();
    strict.deepEqual((await after)[0], [{ sql: 'SELECT after_stream' }]);
    strict.deepEqual(rows, []);
  });

  await it('ignores an abort once the timeout has answered', async () => {
    const controller = new AbortController();
    const outcomes: (QueryError | null)[] = [];
    const timedOut = new Promise<void>((resolve) => {
      connection.query(
        { sql: 'SELECT slow', timeout: 1, signal: controller.signal },
        (error) => {
          outcomes.push(error);
          resolve();
        }
      );
    });
    const held = await server.nextQuery();
    await timedOut;
    controller.abort();

    const after = conn.query<SqlRow[]>('SELECT after_timeout');
    held.reply();
    (await server.nextQuery()).reply();
    await after;
    strict.equal(outcomes.length, 1);
    strict.equal(outcomes[0]?.code, 'PROTOCOL_SEQUENCE_TIMEOUT');
    strict.equal(abortListeners(controller.signal), 0);
  });

  await it('rejects a signal that is not an AbortSignal', async () => {
    for (const signal of [null, {}, 'abort', { aborted: false }]) {
      strict.throws(
        () =>
          Reflect.apply(connection.query, connection, [
            { sql: 'SELECT 1', signal },
            () => {},
          ]),
        TypeError
      );
      const error = await rejectionOf(
        Reflect.apply(conn.execute, conn, [{ sql: 'SELECT 1', signal }])
      );
      strict.equal(error.name, 'TypeError');
    }
  });

  await conn.end();
  await server.close();
});

await describe('AbortSignal when the connection is lost', async () => {
  const server = await startServer();
  const connect = () => {
    const connection = mysql.createConnection({
      host: 'localhost',
      port: server.port,
      user: 'test',
    });
    connection.on('error', () => {});
    const closed = new Promise<void>((resolve) => {
      // @ts-expect-error: internal access
      connection.stream.once('close', () => resolve());
    });
    return { connection, closed };
  };
  const abortedFirst = connect();
  const lostFirst = connect();

  await it('reports the abort only, not the connection loss after it', async () => {
    const controller = new AbortController();
    const outcomes: (QueryError | null)[] = [];
    abortedFirst.connection.query(
      { sql: 'SELECT lost_after_abort', signal: controller.signal },
      (error) => outcomes.push(error)
    );
    const held = await server.nextQuery();
    controller.abort();
    held.drop();
    await abortedFirst.closed;

    strict.equal(outcomes.length, 1);
    strict.equal(outcomes[0]?.name, 'AbortError');
    strict.equal(abortListeners(controller.signal), 0);
  });

  await it('stops listening to the signal when the connection is lost first', async () => {
    const controller = new AbortController();
    const outcomes: (QueryError | null)[] = [];
    lostFirst.connection.query(
      { sql: 'SELECT lost_before_abort', signal: controller.signal },
      (error) => outcomes.push(error)
    );
    (await server.nextQuery()).drop();
    await lostFirst.closed;
    strict.equal(abortListeners(controller.signal), 0);
    controller.abort();

    strict.equal(outcomes.length, 1);
    strict.equal(outcomes[0]?.code, 'PROTOCOL_CONNECTION_LOST');
  });

  abortedFirst.connection.destroy();
  lostFirst.connection.destroy();
  await server.close();
});
