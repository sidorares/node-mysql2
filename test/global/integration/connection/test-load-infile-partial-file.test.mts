import type { QueryError, RowDataPacket } from '../../../../index.js';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { Readable } from 'node:stream';
import { describe, it, skip, strict } from 'poku';
import { createConnection, createPool } from '../../../common.test.mjs';

if (`${process.env.MYSQL_CONNECTION_URL}`.includes('pscale_pw_')) {
  skip('Skipping test for PlanetScale');
}

const table = 'load_infile_partial_file_test';
const load = `LOAD DATA LOCAL INFILE 'rows.csv' INTO TABLE ${table} (id)`;
const rowsSent = Buffer.from(
  Array.from({ length: 1000 }, (_, id) => `${id}\n`).join('')
);

const failAfterSomeRows = (streamError: Error) => () => {
  let sent = false;
  return new Readable({
    read() {
      if (sent) {
        return;
      }
      sent = true;
      this.push(rowsSent);
      setImmediate(() => this.destroy(streamError));
    },
  });
};

const settle = (loading: Promise<unknown>) =>
  loading.then(
    () => undefined,
    (err: QueryError) => err
  );

await describe('LOCAL INFILE stream that fails after part of the file was sent', async () => {
  const admin = createConnection().promise();
  const [savedLocalInfile] = await admin.query<RowDataPacket[]>(
    'SELECT @@GLOBAL.local_infile AS backup'
  );

  await admin.query('SET GLOBAL local_infile = true');
  await admin.query(`DROP TABLE IF EXISTS ${table}`);
  await admin.query(`CREATE TABLE ${table} (id INT) ENGINE=InnoDB`);

  // a locking read waits for the abandoned load to roll back
  const committedRows = async () => {
    const [rows] = await admin.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS loaded FROM ${table} FOR UPDATE`
    );
    return Number(rows[0].loaded);
  };

  await describe('on a connection', async () => {
    const connection = createConnection({ pipelining: false }).promise();
    const streamError = new Error('stream failed');
    const failure = await settle(
      connection.query({
        sql: load,
        infileStreamFactory: failAfterSomeRows(streamError),
      })
    );
    const nextQuery = await settle(connection.query('SELECT 1'));

    it('rejects with a fatal error caused by the stream error', () => {
      strict.equal(failure?.code, 'LOCAL_INFILE_STREAM_ERROR');
      strict.equal(failure?.fatal, true);
      strict.equal(failure?.cause, streamError);
      strict.match(String(failure?.message), /stream failed/);
    });

    await it('commits none of the rows sent before the failure', async () => {
      strict.equal(await committedRows(), 0);
    });

    it('closes the connection', () => {
      strict.match(String(nextQuery?.message), /closed state/);
    });

    connection.destroy();
  });

  await describe('in a pool', async () => {
    const pool = createPool({
      connectionLimit: 1,
      pipelining: false,
    }).promise();
    const threadIdOfNextConnection = async () => {
      const connection = await pool.getConnection();
      const { threadId } = connection;
      connection.release();
      return threadId;
    };

    const threadIdBefore = await threadIdOfNextConnection();
    const failure = await settle(
      pool.query({
        sql: load,
        infileStreamFactory: failAfterSomeRows(new Error('stream failed')),
      })
    );
    const threadIdAfter = await threadIdOfNextConnection();

    it('rejects with a fatal error', () => {
      strict.equal(failure?.code, 'LOCAL_INFILE_STREAM_ERROR');
      strict.equal(failure?.fatal, true);
    });

    it('removes the connection from the pool', () => {
      strict.notEqual(threadIdAfter, threadIdBefore);
    });

    await it('commits none of the rows sent before the failure', async () => {
      strict.equal(await committedRows(), 0);
    });

    await pool.end();
  });

  await admin.query(`DROP TABLE ${table}`);
  await admin.query('SET GLOBAL local_infile = ?', [
    savedLocalInfile[0].backup,
  ]);
  await admin.end();
});
