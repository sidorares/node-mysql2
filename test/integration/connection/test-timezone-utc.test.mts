import type { RowDataPacket } from '../../../index.js';
import { describe, it, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

type DateRow = RowDataPacket & { datetime: Date; date: Date };
type TextRow = RowDataPacket & { text: string };

const noon = new Date('2026-06-01T12:00:00Z');
const midnight = new Date('2026-06-01T00:00:00Z');
const selectDates =
  "SELECT CAST('2026-06-01 12:00:00' AS DATETIME) AS datetime, CAST('2026-06-01' AS DATE) AS date";
const selectText = 'SELECT CAST(? AS CHAR(19)) AS text';

await describe("timezone: 'UTC' is the same as 'Z'", async () => {
  const connection = createConnection({ timezone: 'UTC' }).promise();

  await it('query() writes and reads dates in UTC', async () => {
    const [written] = await connection.query<TextRow[]>(selectText, [noon]);
    const [read] = await connection.query<DateRow[]>(selectDates);

    strict.equal(written[0].text, '2026-06-01 12:00:00');
    strict.deepEqual(read, [{ datetime: noon, date: midnight }]);
  });

  await it('execute() writes and reads dates in UTC', async () => {
    const [written] = await connection.execute<TextRow[]>(selectText, [noon]);
    const [read] = await connection.execute<DateRow[]>(selectDates);

    strict.equal(written[0].text, '2026-06-01 12:00:00');
    strict.deepEqual(read, [{ datetime: noon, date: midnight }]);
  });

  await connection.end();
});

await describe("timezone: 'UTC' on a single query", async () => {
  const connection = createConnection({ timezone: '+05:30' }).promise();
  const options = { sql: selectDates, timezone: 'UTC' };

  await it('query() reads dates in UTC', async () => {
    const [rows] = await connection.query<DateRow[]>(options);

    strict.deepEqual(rows, [{ datetime: noon, date: midnight }]);
  });

  await it('execute() reads dates in UTC', async () => {
    const [rows] = await connection.execute<DateRow[]>(options);

    strict.deepEqual(rows, [{ datetime: noon, date: midnight }]);
  });

  await connection.end();
});
