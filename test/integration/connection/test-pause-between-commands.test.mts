import type { Connection, RowDataPacket } from '../../../index.js';
import { describe, it, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

type ValueRow = RowDataPacket & { value: number };

// the last result is an OK packet: no more packets follow it
const rowsThenOk = 'SELECT 1 AS value UNION ALL SELECT 2; SET @paused = 1';

const pauseOnLastResult = (connection: Connection) =>
  new Promise<void>((resolve) => {
    let results = 0;
    connection.query(rowsThenOk).on('result', () => {
      results++;
      if (results === 3) {
        connection.pause();
        resolve();
      }
    });
  });

const closed = (connection: Connection) =>
  new Promise<void>((resolve) => {
    // @ts-expect-error: internal access
    connection.stream.once('close', resolve);
  });

await describe('Pausing the connection between two commands', async () => {
  const connection = createConnection({ multipleStatements: true });
  const db = connection.promise();

  await it('starts the queued command when paused on the last result', async () => {
    connection.query(rowsThenOk).on('result', () => {
      connection.pause();
      setImmediate(() => connection.resume());
    });

    const [rows] = await db.query<ValueRow[]>('SELECT 3 AS value');

    strict.equal(rows[0].value, 3);
  });

  await it('starts the queued command after a stream that fills its buffer', async () => {
    const stream = connection.query(rowsThenOk).stream({ highWaterMark: 1 });
    const next = db.query<ValueRow[]>('SELECT 3 AS value');
    let results = 0;

    for await (const _ of stream) {
      results++;
    }
    const [rows] = await next;

    strict.equal(results, 3);
    strict.equal(rows[0].value, 3);
  });

  await it('starts a command added while paused', async () => {
    connection.pause();
    const paused = db.query<ValueRow[]>('SELECT 3 AS value');
    connection.resume();
    const [rows] = await paused;

    strict.equal(rows[0].value, 3);
  });

  await db.end();
});

await describe('Losing the connection while a command waits for resume()', async () => {
  const connection = createConnection();
  connection.on('error', () => {});
  await connection.promise().query('SELECT 1');

  await it('fails the command and keeps resume() harmless', async () => {
    connection.pause();
    const waiting = connection.promise().query('SELECT 1');
    // @ts-expect-error: internal access
    connection.stream.destroy(new Error('Socket failure'));

    await strict.rejects(waiting, { message: 'Socket failure' });
    strict.doesNotThrow(() => connection.resume());
  });

  connection.destroy();
});

await describe('Destroying the connection while a command waits for resume()', async () => {
  const connection = createConnection({ multipleStatements: true });
  const errors: Error[] = [];
  connection.on('error', (error) => errors.push(error));

  await it('does not write the command to the closed socket', async () => {
    const paused = pauseOnLastResult(connection);
    // MySQL reports the closed connection to the waiting command, MariaDB doesn't
    connection.query('SELECT 3').on('error', () => {});
    await paused;
    const socketClosed = closed(connection);
    connection.destroy();
    connection.resume();
    await socketClosed;

    strict.deepEqual(errors, []);
  });

  connection.destroy();
});

const commandsWithoutCallback = {
  'an event-style command': (connection: Connection) =>
    connection.query('SELECT 3'),
  'a stream': (connection: Connection) => connection.query('SELECT 3').stream(),
};

for (const [name, start] of Object.entries(commandsWithoutCallback)) {
  await describe(`Losing the connection while ${name} waits for resume()`, async () => {
    const connection = createConnection({ multipleStatements: true });
    const errors: Error[] = [];
    connection.on('error', (error) => errors.push(error));

    await it('reports the lost connection once', async () => {
      const paused = pauseOnLastResult(connection);
      start(connection);
      await paused;
      const socketClosed = closed(connection);
      // @ts-expect-error: internal access
      connection.stream.destroy();
      await socketClosed;
      connection.resume();
      await new Promise((resolve) => setImmediate(resolve));

      strict.deepEqual(
        errors.map((error) => 'code' in error && error.code),
        ['PROTOCOL_CONNECTION_LOST']
      );
    });

    connection.destroy();
  });
}
