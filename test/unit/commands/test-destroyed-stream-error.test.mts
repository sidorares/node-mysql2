import type { Connection } from '../../../index.js';
import { describe, it, skip, strict } from 'poku';
import { createConnection, createServer } from '../../common.test.mjs';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

const column = {
  catalog: 'def',
  schema: '',
  table: '',
  orgTable: '',
  name: 'n',
  orgName: '',
  characterSet: 63,
  columnLength: 1,
  columnType: 8,
  flags: 129,
  decimals: 0,
};

await describe('a server error for a destroyed query stream', async () => {
  let serverConnection: Connection | undefined;

  const server = await new Promise<ReturnType<typeof createServer>>(
    (resolve) => {
      const instance = createServer(
        () => resolve(instance),
        (conn) => {
          serverConnection = conn;
          conn.on('query', (sql: string) => {
            if (sql === 'SELECT 1') {
              conn.writeTextResult([{ n: 1 }], [column]);
              return;
            }

            // @ts-expect-error: TODO: implement typings
            conn.writeColumns([column]);
            // @ts-expect-error: TODO: implement typings
            conn.writeTextRow([1]);
          });
        }
      );
    }
  );

  const connection = createConnection({
    host: '127.0.0.1',
    // @ts-expect-error: internal access
    port: server._port,
    // @ts-expect-error: TODO: implement typings
    ssl: false,
  });

  await it('should not reach the connection', async () => {
    const stream = connection.query('SELECT many rows').stream();

    for await (const _ of stream) break;

    serverConnection?.writeError({
      code: 1317,
      message: 'Query execution was interrupted',
    });

    const [rows] = await connection.promise().query('SELECT 1');

    strict.deepEqual(rows, [{ n: 1 }]);
  });

  connection.destroy();
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
});
