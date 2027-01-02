import type { TemporalValue } from 'sql-escaper';
import type { RowDataPacket } from '../../../index.js';
import { describe, it, skip, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

type TemporalNamespace = {
  PlainDate: { from(text: string): TemporalValue };
  PlainDateTime: { from(text: string): TemporalValue };
  PlainTime: { from(text: string): TemporalValue };
  Instant: { from(text: string): TemporalValue };
  ZonedDateTime: { from(text: string): TemporalValue };
};

const Temporal = (globalThis as { Temporal?: TemporalNamespace }).Temporal;

if (!Temporal) skip('Temporal is not available in this runtime');

await describe('Temporal parameters', async () => {
  const connection = createConnection({ dateStrings: true }).promise();

  const cases: [string, string, TemporalValue, string | null][] = [
    [
      'PlainDate',
      'CAST(? AS DATE)',
      Temporal.PlainDate.from('2027-03-29'),
      '2027-03-29',
    ],
    [
      'PlainDateTime',
      'CAST(? AS DATETIME(3))',
      Temporal.PlainDateTime.from('2027-03-29T08:40:31.293'),
      '2027-03-29 08:40:31.293',
    ],
    [
      'PlainTime',
      'CAST(? AS TIME(3))',
      Temporal.PlainTime.from('08:40:31.293'),
      '08:40:31.293',
    ],
    [
      'Instant',
      'CAST(? AS DATETIME(3))',
      Temporal.Instant.from('2027-03-29T08:40:31.293Z'),
      null,
    ],
    [
      'ZonedDateTime',
      'CAST(? AS DATETIME(3))',
      Temporal.ZonedDateTime.from('2027-03-29T08:40:31.293+00:00[UTC]'),
      null,
    ],
  ];

  for (const [name, expression, value, expected] of cases) {
    await it(`query and execute should return the same row for ${name}`, async () => {
      const sql = `SELECT ${expression} AS result`;
      const [queried] = await connection.query<RowDataPacket[]>(sql, [value]);
      const [executed] = await connection.execute<RowDataPacket[]>(sql, [
        value,
      ]);

      strict.deepEqual(executed, queried);
      if (expected !== null) strict.equal(executed[0].result, expected);
    });
  }

  await connection.end();
});
