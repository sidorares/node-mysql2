import type { RowDataPacket } from '../../../index.js';
import { describe, it, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

type ZeroDatesRow = RowDataPacket & { d: Date; dt: Date; ts: Date };

for (const timezone of ['local', 'Z', '+05:30']) {
  await describe(`Zero dates with timezone ${timezone}`, async () => {
    const connection = createConnection({ timezone }).promise();

    const [modes] = await connection.query<RowDataPacket[]>(
      'SELECT @@sql_mode AS value'
    );
    const relaxedMode = String(modes[0].value)
      .split(',')
      .filter((mode) => mode !== 'NO_ZERO_DATE' && mode !== 'NO_ZERO_IN_DATE')
      .join(',');

    await connection.query('SET sql_mode=?', [relaxedMode]);
    await connection.query(
      'CREATE TEMPORARY TABLE zero_dates (d DATE, dt DATETIME, ts TIMESTAMP NULL)'
    );
    await connection.query(
      "INSERT INTO zero_dates VALUES ('0000-00-00', '0000-00-00 00:00:00', '0000-00-00 00:00:00')"
    );

    const [queried] = await connection.query<ZeroDatesRow[]>(
      'SELECT * FROM zero_dates'
    );
    const [executed] = await connection.execute<ZeroDatesRow[]>(
      'SELECT * FROM zero_dates'
    );

    for (const [method, [row]] of [
      ['query', queried],
      ['execute', executed],
    ] as const) {
      for (const column of ['d', 'dt', 'ts'] as const) {
        it(`${method}() returns an invalid date for ${column}`, () => {
          strict.ok(row[column] instanceof Date);
          strict.ok(Number.isNaN(row[column].getTime()));
        });
      }
    }

    await connection.end();
  });
}
