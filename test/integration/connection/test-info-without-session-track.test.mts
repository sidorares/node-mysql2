import type { ResultSetHeader } from '../../../index.js';
import process from 'node:process';
import { describe, it, skip, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

if (`${process.env.MYSQL_CONNECTION_URL}`.includes('pscale_pw_')) {
  skip('Skipping test for PlanetScale: info is not guaranteed to be present');
}

await describe('Info of an UPDATE without SESSION_TRACK', async () => {
  const connection = createConnection({ flags: ['-SESSION_TRACK'] }).promise();

  await connection.query(
    'CREATE TEMPORARY TABLE info_test (id INT PRIMARY KEY, value INT)'
  );
  await connection.query('INSERT INTO info_test VALUES (1, 1), (2, 2)');

  await it('should be the same text with query() and execute()', async () => {
    const [queried] = await connection.query<ResultSetHeader>(
      'UPDATE info_test SET value = 1'
    );
    const [executed] = await connection.execute<ResultSetHeader>(
      'UPDATE info_test SET value = 2'
    );

    strict.equal(queried.info, 'Rows matched: 2  Changed: 1  Warnings: 0');
    strict.equal(executed.info, 'Rows matched: 2  Changed: 2  Warnings: 0');
  });

  await it('should be empty when the server sends none', async () => {
    const [inserted] = await connection.query<ResultSetHeader>(
      'INSERT INTO info_test VALUES (3, 3)'
    );

    strict.equal(inserted.affectedRows, 1);
    strict.equal(inserted.info, '');
  });

  await connection.end();
});
