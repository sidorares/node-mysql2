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
// BigInt sent there as text is stored as the bytes of its digits, and one sent
// after a number is read through that number's DOUBLE.
await describe('BIT parameters: BigInts are bound as their bits', async () => {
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

  await it('keeps a number as DOUBLE in an expression', async () => {
    await connection.query(
      'INSERT INTO bit_param (id, bigint_first) VALUES (100, 5)'
    );
    const [rows] = await connection.execute<RowDataPacket[]>(
      'SELECT bigint_first - ? AS difference FROM bit_param WHERE id = 100',
      [10]
    );

    strict.equal(rows[0].difference, -5);
  });

  await connection.end();
});
