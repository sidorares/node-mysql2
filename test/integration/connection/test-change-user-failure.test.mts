import type { QueryError, RowDataPacket } from '../../../index.js';
import { describe, it, strict } from 'poku';
import { createConnection, createPool } from '../../common.test.mjs';

type ValueRow = RowDataPacket & { value: number };

const missingDatabase = { database: 'mysql2_missing_database' };
const unknownDatabase = { code: 'ER_BAD_DB_ERROR', fatal: true };

await describe('A failed changeUser() on a pooled connection', async () => {
  const pool = createPool({ connectionLimit: 1 }).promise();

  await it('gives the next request a new connection', async () => {
    const connection = await pool.getConnection();
    const waiting = pool.query<ValueRow[]>('SELECT 1 AS value');

    await strict.rejects(
      connection.changeUser(missingDatabase),
      unknownDatabase
    );
    connection.release();
    const [rows] = await waiting;

    strict.equal(rows[0].value, 1);
  });

  await pool.end();
});

await describe('A failed changeUser() on a connection', async () => {
  const connection = createConnection();
  const db = connection.promise();
  const connectionErrors: Error[] = [];
  connection.on('error', (error) => connectionErrors.push(error));
  await db.execute('SELECT 1');

  await it('fails the queued commands and closes the connection', async () => {
    const closed = new Promise<void>((resolve) => {
      // @ts-expect-error: internal access
      connection.stream.once('close', resolve);
    });
    const failed = strict.rejects(
      db.changeUser(missingDatabase),
      unknownDatabase
    );
    const queued = strict.rejects(db.query('SELECT 1'), unknownDatabase);

    await Promise.all([failed, queued, closed]);

    strict.deepEqual(connectionErrors, []);
  });

  connection.destroy();
});

await describe('changeUser() without a callback', async () => {
  const connection = createConnection();
  await connection.promise().query('SELECT 1');

  await it('reports the failure on the connection', async () => {
    const reported = new Promise<QueryError>((resolve) => {
      connection.once('error', resolve);
    });
    connection.changeUser(missingDatabase);

    strict.equal((await reported).code, unknownDatabase.code);
  });

  connection.destroy();
});

await describe('changeUser() after end()', async () => {
  const connection = createConnection();
  const db = connection.promise();

  await it('leaves the commands before end() alone', async () => {
    const running = db.query<ValueRow[]>('SELECT 1 AS value');
    connection.end();
    await strict.rejects(db.changeUser({}), { fatal: true });
    const [rows] = await running;

    strict.equal(rows[0].value, 1);
  });
});
