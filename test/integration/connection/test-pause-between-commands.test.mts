import type { RowDataPacket } from '../../../index.js';
import { describe, it, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

type ValueRow = RowDataPacket & { value: number };

await describe('Pausing the connection between two commands', async () => {
  const connection = createConnection({ multipleStatements: true });
  const db = connection.promise();
  // the last result is an OK packet: no more packets follow it
  const rowsThenOk = 'SELECT 1 AS value UNION ALL SELECT 2; SET @paused = 1';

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
