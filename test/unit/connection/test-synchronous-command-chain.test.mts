import type { Connection } from '../../../index.js';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import CloseStatement from '../../../lib/commands/close_statement.js';
import ClientFlags from '../../../lib/constants/client.js';
import CommandCode from '../../../lib/constants/commands.js';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

const QUEUED_CLOSES = 20000;

const startServer = async () => {
  const received = { closes: 0 };
  const server = mysql.createServer((conn: Connection) => {
    conn.on('error', () => {});
    conn.serverHandshake({
      protocolVersion: 10,
      serverVersion: '8.4.0',
      connectionId: 1,
      statusFlags: 2,
      characterSet: 45,
      capabilityFlags: 0xffffff ^ (ClientFlags.COMPRESS | ClientFlags.SSL),
    });
    conn.on('query', () => conn.writeOk());
    conn.on('packet', (_packet: unknown, _known: boolean, code: number) => {
      if (code === CommandCode.STMT_CLOSE) {
        received.closes++;
      }
    });
  });
  const port = await new Promise<number>((resolve) => {
    // @ts-expect-error: TODO: implement typings
    server.listen(0, '127.0.0.1', () => {
      // @ts-expect-error: internal access
      resolve(server._server.address().port);
    });
  });
  return { server, port, received };
};

for (const pipelining of [undefined, 32]) {
  await describe(`Commands that complete without a reply run in a loop (pipelining: ${pipelining})`, async () => {
    const { server, port, received } = await startServer();
    const connection = mysql.createConnection({
      host: '127.0.0.1',
      port,
      user: 'root',
      pipelining,
    });
    const errors: Error[] = [];
    connection.on('error', (error: Error) => errors.push(error));

    const inFlight = connection.promise().query('SELECT 1');
    for (let id = 0; id < QUEUED_CLOSES; id++) {
      // @ts-expect-error: internal access
      connection.addCommand(new CloseStatement(id));
    }
    await inFlight;
    const nextQueryError = await connection
      .promise()
      .query('SELECT 2')
      .then(
        () => null,
        (error: Error) => error
      );

    it('keeps the connection usable after a long run of queued commands', () => {
      strict.deepEqual(errors, []);
      strict.equal(nextQueryError, null);
      strict.equal(connection.state, 'authenticated');
    });

    it('sends every queued command', () => {
      strict.equal(received.closes, QUEUED_CLOSES);
    });

    await connection
      .promise()
      .end()
      .catch(() => {});
    // @ts-expect-error: TODO: implement typings
    server.close();
  });
}
