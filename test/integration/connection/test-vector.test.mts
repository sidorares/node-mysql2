import type { RowDataPacket } from '../../../index.js';
import { describe, it, strict } from 'poku';
import { createConnection, getMysqlVersion } from '../../common.test.mjs';

type VectorRow = RowDataPacket & { test: number[] };

const sql = `SELECT TO_VECTOR("[1.05, -17.8, 32, 123.456]") as test`;
const expectedArray: number[] = [1.05, -17.8, 32, 123.456];
const epsilon: number = 1e-6;

const compareFloat = (a: number, b: number): boolean =>
  Math.abs((a - b) / a) < epsilon;
const compareFLoatsArray = (a: number[], b: number[]): boolean =>
  a.every((v, i) => compareFloat(v, b[i]));

await describe(async () => {
  const connection = createConnection().promise();
  const mySqlVersion = await getMysqlVersion(connection);

  // MariaDB vectors use a different wire representation and functions
  // (VEC_FromText instead of TO_VECTOR); they are covered by
  // test-mariadb-extended-metadata.test.mts
  if (mySqlVersion.major < 9 || mySqlVersion.isMariaDB) {
    console.log(
      `Skipping the test, required mysql version is 9 and above, actual version is ${mySqlVersion.version}`
    );
    await connection.end();
    return;
  }

  await it('Execute PS with vector response is parsed correctly', async () => {
    const [_rows] = await connection.execute<VectorRow[]>(sql);
    strict.equal(
      compareFLoatsArray(_rows[0].test, expectedArray),
      true,
      `${_rows[0].test} should be equal to ${expectedArray}`
    );
  });

  await it('Select returning vector is parsed correctly', async () => {
    const [_rows] = await connection.query<VectorRow[]>(sql);
    strict.equal(
      compareFLoatsArray(_rows[0].test, expectedArray),
      true,
      `${_rows[0].test}  should be equal to  ${expectedArray}`
    );
  });

  await it('Execute PS binds a Float32Array to a VECTOR column', async () => {
    await connection.query(
      'CREATE TEMPORARY TABLE vector_bind_test (v VECTOR(4))'
    );
    await connection.execute('INSERT INTO vector_bind_test (v) VALUES (?)', [
      new Float32Array(expectedArray),
    ]);
    const [_rows] = await connection.execute<VectorRow[]>(
      'SELECT v AS test FROM vector_bind_test'
    );
    strict.equal(
      compareFLoatsArray(_rows[0].test, expectedArray),
      true,
      `${_rows[0].test} should be equal to ${expectedArray}`
    );
  });

  await it('A NULL vector is null with query and execute', async () => {
    await connection.query(
      'CREATE TEMPORARY TABLE vector_null_test (test VECTOR(4), next INT)'
    );
    await connection.query('INSERT INTO vector_null_test VALUES (NULL, 1)');
    const nullSql = 'SELECT test, next FROM vector_null_test';
    const [textRows] = await connection.query<RowDataPacket[]>(nullSql);
    const [binaryRows] = await connection.execute<RowDataPacket[]>(nullSql);

    strict.deepEqual(textRows, [{ test: null, next: 1 }]);
    strict.deepEqual(binaryRows, [{ test: null, next: 1 }]);
  });

  await connection.end();
});
