import type { QueryError } from '../../../index.js';
import { describe, it, skip, strict } from 'poku';
import {
  createConnection,
  createPool,
  createServer,
} from '../../common.test.mjs';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

type Server = ReturnType<typeof createServer>;
type Callback = (err: QueryError | null) => void;

const startServer = () =>
  new Promise<Server>((resolve) => {
    const server: Server = createServer(
      () => resolve(server),
      (conn) => {
        conn.on('stmt_prepare', () => {
          // @ts-expect-error: TODO: implement typings
          conn.stream.destroy();
        });
      }
    );
  });

const collectCallbacks = (execute: (callback: Callback) => void) =>
  new Promise<(QueryError | null)[]>((resolve) => {
    const calls: (QueryError | null)[] = [];
    execute((err) => {
      calls.push(err);
      setImmediate(() => resolve(calls));
    });
  });

await describe('execute() when the connection is lost during prepare', async () => {
  const server = await startServer();
  // @ts-expect-error: internal access
  const port: number = server._port;
  const connectionErrors: Error[] = [];

  const connection = createConnection({
    host: 'localhost',
    port,
    // @ts-expect-error: TODO: implement typings
    ssl: false,
  });
  connection.on('error', (err) => connectionErrors.push(err));
  const connectionCalls = await collectCallbacks((callback) =>
    connection.execute('SELECT 1', callback)
  );

  const pool = createPool({ host: 'localhost', port });
  const poolCalls = await collectCallbacks((callback) =>
    pool.execute('SELECT 1', callback)
  );

  it('calls the connection.execute() callback once', () => {
    strict.equal(connectionCalls.length, 1);
    strict.equal(connectionCalls[0]?.code, 'PROTOCOL_CONNECTION_LOST');
  });

  it('calls the pool.execute() callback once', () => {
    strict.equal(poolCalls.length, 1);
    strict.equal(poolCalls[0]?.code, 'PROTOCOL_CONNECTION_LOST');
  });

  it('does not emit the error on the connection', () => {
    strict.deepEqual(connectionErrors, []);
  });

  connection.destroy();
  await pool.promise().end();
  // @ts-expect-error: TODO: implement typings
  server.close();
});
