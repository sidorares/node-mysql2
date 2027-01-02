import type { RowDataPacket } from '../../../index.js';
import { describe, it, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

const table = 'execute_plain_parameters';

const rows: (number | string | Date | boolean | null)[][] = [
  [
    -128,
    255,
    -32768,
    65535,
    -2147483648,
    4294967295,
    Number.MIN_SAFE_INTEGER,
    'héllo 😀',
    new Date(Date.UTC(2024, 1, 29, 23, 59, 59)),
    1.5,
    true,
  ],
  [
    127,
    0,
    32767,
    0,
    2147483647,
    0,
    Number.MAX_SAFE_INTEGER,
    'x'.repeat(300),
    new Date(Date.UTC(1999, 11, 31, 0, 0, 0)),
    -0.25,
    false,
  ],
  [null, null, null, null, null, null, null, null, null, null, null],
];

await describe('Execute: plain parameters', async () => {
  const connection = createConnection({ timezone: 'Z' }).promise();

  await connection.query(`DROP TABLE IF EXISTS ${table}`);
  await connection.query(`
    CREATE TABLE ${table} (
      id INT AUTO_INCREMENT PRIMARY KEY,
      t TINYINT, tu TINYINT UNSIGNED,
      s SMALLINT, su SMALLINT UNSIGNED,
      i INT, iu INT UNSIGNED,
      b BIGINT,
      v VARCHAR(400) CHARACTER SET utf8mb4,
      d DATETIME,
      f DOUBLE,
      flag TINYINT(1)
    )
  `);

  await it('stores and reads back every value of a multi-row insert', async () => {
    const placeholders = rows
      .map(() => `(${Array(rows[0].length).fill('?').join(', ')})`)
      .join(', ');
    await connection.execute(
      `INSERT INTO ${table} (t, tu, s, su, i, iu, b, v, d, f, flag) VALUES ${placeholders}`,
      rows.flat()
    );
    const [stored] = await connection.execute<RowDataPacket[]>(
      `SELECT t, tu, s, su, i, iu, b, v, d, f, flag FROM ${table} ORDER BY id`
    );
    strict.deepEqual(
      stored.map((row) => Object.values(row)),
      rows.map((row) =>
        row.map((value) => (typeof value === 'boolean' ? Number(value) : value))
      )
    );
  });

  await it('compares hinted integers with the column values', async () => {
    const [found] = await connection.execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM ${table} WHERE tu = ? AND su = ? AND iu = ? AND b = ?`,
      [255, 65535, 4294967295, Number.MIN_SAFE_INTEGER]
    );
    strict.equal(found[0].n, 1);
  });

  await connection.query(`DROP TABLE IF EXISTS ${table}`);
  await connection.end();
});
