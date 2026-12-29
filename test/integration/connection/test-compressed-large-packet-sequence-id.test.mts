import type { RowDataPacket } from '../../../index.js';
import { describe, it, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

/**
 * With compression, the server numbers its reply after the compressed packets
 * it received, so a packet split into more compressed packets than MySQL
 * packets used to be followed by "got packets out of order" warnings.
 *
 * @see https://github.com/sidorares/node-mysql2/issues/4746
 */

type LengthRow = RowDataPacket & { length: number };
type MaxAllowedPacketRow = RowDataPacket & { maxAllowedPacket: number };

const MAX_PACKET_LENGTH = 16777215;
// COM_QUERY adds a command byte and, with query attributes, two more
const MAX_QUERY_HEADER_LENGTH = 3;
const sql = 'SELECT LENGTH(?) AS `length`';

const cases = [
  {
    title: 'one MySQL packet sent as two compressed packets',
    sqlLength: 16777206,
  },
  {
    title: 'two MySQL packets sent as five compressed packets',
    sqlLength: MAX_PACKET_LENGTH + 1000,
  },
];

await describe('Compressed protocol: sequence id after a large packet', async () => {
  const connection = createConnection({ compress: true });
  const warnings: Error[] = [];
  connection.on('warn', (warning: Error) => warnings.push(warning));
  const conn = connection.promise();

  const [[{ maxAllowedPacket }]] = await conn.query<MaxAllowedPacketRow[]>(
    'SELECT @@max_allowed_packet AS maxAllowedPacket'
  );
  const sqlOverhead = connection.format(sql, ['']).length;

  for (const { title, sqlLength } of cases) {
    const fits = sqlLength + MAX_QUERY_HEADER_LENGTH <= maxAllowedPacket;

    await (fits ? it : it.skip)(title, async () => {
      const earlierWarnings = warnings.length;
      const valueLength = sqlLength - sqlOverhead;
      const [[row]] = await conn.query<LengthRow[]>(sql, [
        'a'.repeat(valueLength),
      ]);
      const [[next]] = await conn.query<LengthRow[]>(sql, ['abc']);

      strict.equal(row.length, valueLength);
      strict.equal(next.length, 3);
      strict.deepEqual(
        warnings.slice(earlierWarnings).map((warning) => warning.message),
        []
      );
    });
  }

  await conn.end();
});
