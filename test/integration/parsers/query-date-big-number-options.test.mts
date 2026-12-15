import type { QueryOptions, RowDataPacket } from '../../../promise.js';
import { describe, it, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

await describe('date and big number query options', async () => {
  const connection = createConnection({
    timezone: 'Z',
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
  }).promise();
  await connection.query(
    'CREATE TEMPORARY TABLE totals (day DATE, small BIGINT, large BIGINT)'
  );
  await connection.query(
    "INSERT INTO totals VALUES ('2024-03-01', 42, 9007199254740992)"
  );
  const sql = 'SELECT day, small, large FROM totals';

  for (const method of ['query', 'execute'] as const) {
    const read = (options: QueryOptions) =>
      method === 'query'
        ? connection.query<RowDataPacket[]>(options)
        : connection.execute<RowDataPacket[]>(options);

    await it(`${method} can turn off the connection's date and big number options`, async () => {
      const [[converted]] = await read({
        sql,
        dateStrings: false,
        bigNumberStrings: false,
      });
      strict.deepEqual(converted.day, new Date('2024-03-01T00:00:00Z'));
      strict.equal(converted.small, 42);
      strict.equal(converted.large, '9007199254740992');

      const [[numbers]] = await read({
        sql,
        supportBigNumbers: false,
      });
      strict.equal(numbers.large, 9007199254740992);

      const [[inherited]] = await read({ sql });
      strict.equal(inherited.day, '2024-03-01');
      strict.equal(inherited.small, '42');
      strict.equal(inherited.large, '9007199254740992');
    });
  }

  await connection.end();
});
