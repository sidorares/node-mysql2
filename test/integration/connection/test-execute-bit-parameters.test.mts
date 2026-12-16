import type {
  ExecuteValues,
  ResultSetHeader,
  RowDataPacket,
} from '../../../promise.js';
import { describe, it, strict } from 'poku';
import mysql from '../../../index.js';
import { createConnection } from '../../common.test.mjs';

const { Types } = mysql;

// MySQL 8.0.22 and later report BIT for a placeholder beside a BIT column. A
// BigInt sent as text is stored as the bytes of its digits, and a number sent as
// DOUBLE fixes the cached statement as DOUBLE for every later value.
await describe('BIT parameters: integers are bound as their bits', async () => {
  const connection = createConnection().promise();

  await connection.query(
    `CREATE TEMPORARY TABLE bit_param (
      id INT AUTO_INCREMENT PRIMARY KEY,
      bigint_first BIT(64),
      number_first BIT(64),
      flag BIT(1)
    )`
  );

  const prepared = await connection.prepare(
    'SELECT id FROM bit_param WHERE bigint_first = ?'
  );
  // @ts-expect-error: internal access
  const hint = prepared.statement.parameters[0];
  await prepared.close();

  // MySQL 5.7 and MariaDB report no parameter types and re-prepare on every
  // execution, so there is no hint to adopt.
  if (hint.columnType !== Types.BIT) {
    await connection.end();
    return;
  }

  const store = async (column: string, value: ExecuteValues) => {
    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO bit_param (${column}) VALUES (?)`,
      [value]
    );
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT CAST(CAST(${column} AS UNSIGNED) AS CHAR) AS bits FROM bit_param WHERE id = ?`,
      [result.insertId]
    );
    return rows[0].bits;
  };

  const bigintsFirst: ExecuteValues[] = [
    5n,
    2n ** 63n,
    2n ** 64n - 1n,
    9007199254740993n,
    5,
    Number.MAX_SAFE_INTEGER,
  ];

  await it('stores BigInts and then numbers exactly', async () => {
    for (const value of bigintsFirst) {
      strict.equal(await store('bigint_first', value), String(value));
    }
  });

  await it('stores numbers and then BigInts exactly', async () => {
    for (const value of [...bigintsFirst].reverse()) {
      strict.equal(await store('number_first', value), String(value));
    }
  });

  await it('stores a BigInt into BIT(1)', async () => {
    strict.equal(await store('flag', 1n), '1');
    strict.equal(await store('flag', 0n), '0');
  });

  await it('compares a BigInt exactly after a number', async () => {
    await connection.query('DELETE FROM bit_param');
    await connection.query(
      'INSERT INTO bit_param (id, number_first) VALUES (1, 5), (2, 9007199254740992), (3, 9007199254740993)'
    );

    const find = async (value: ExecuteValues) => {
      const [rows] = await connection.execute<RowDataPacket[]>(
        'SELECT id FROM bit_param WHERE number_first = ? ORDER BY id',
        [value]
      );
      return rows.map((row) => row.id);
    };

    strict.deepEqual(await find(5), [1]);
    strict.deepEqual(await find(9007199254740993n), [3]);
  });

  await connection.end();
});
