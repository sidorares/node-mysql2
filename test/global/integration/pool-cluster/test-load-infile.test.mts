import type { ResultSetHeader, RowDataPacket } from '../../../../index.js';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import { describe, it, skip, strict } from 'poku';
import { createPoolCluster as createPromisePoolCluster } from '../../../../promise.js';
import {
  createConnection,
  createPoolCluster,
  getConfig,
} from '../../../common.test.mjs';

if (`${process.env.MYSQL_CONNECTION_URL}`.includes('pscale_pw_')) {
  skip('Skipping test for PlanetScale');
}

const table = 'pool_cluster_load_infile_test';
const createTable = `CREATE TEMPORARY TABLE ${table} (id INT)`;
const load = `LOAD DATA LOCAL INFILE 'ids.csv' INTO TABLE ${table} (id)`;
const config = {
  ...getConfig({ pipelining: false }),
  connectionLimit: 1,
  infileStreamFactory: () => Readable.from([Buffer.from('1\n2\n')]),
};

await describe('pool cluster query uses the infileStreamFactory of its pool', async () => {
  const admin = createConnection().promise();
  const [savedLocalInfile] = await admin.query<RowDataPacket[]>(
    'SELECT @@GLOBAL.local_infile AS backup'
  );
  await admin.query('SET GLOBAL local_infile = true');

  await describe('in the Promise API', async () => {
    const cluster = createPromisePoolCluster();
    cluster.add('MASTER', config);
    const namespace = cluster.of('MASTER');
    await namespace.query(createTable);

    await it('should load the stream returned by the pool factory', async () => {
      const [result] = await namespace.query<ResultSetHeader>(load);

      strict.equal(result.affectedRows, 2);
    });

    await it('should keep an infileStreamFactory set on the query', async () => {
      const [result] = await namespace.query<ResultSetHeader>({
        sql: load,
        infileStreamFactory: () => Readable.from([Buffer.from('3\n')]),
      });

      strict.equal(result.affectedRows, 1);
    });

    await cluster.end();
  });

  await describe('in the callback API', async () => {
    const cluster = createPoolCluster();
    cluster.add('MASTER', config);
    const namespace = cluster.of('MASTER');
    const query = (sql: string) =>
      new Promise<ResultSetHeader>((resolve, reject) => {
        namespace.query<ResultSetHeader>(sql, (err, result) =>
          err ? reject(err) : resolve(result)
        );
      });
    await query(createTable);

    await it('should load the stream returned by the pool factory', async () => {
      const result = await query(load);

      strict.equal(result.affectedRows, 2);
    });

    await promisify(cluster.end).call(cluster);
  });

  await admin.query('SET GLOBAL local_infile = ?', [
    savedLocalInfile[0].backup,
  ]);
  await admin.end();
});
