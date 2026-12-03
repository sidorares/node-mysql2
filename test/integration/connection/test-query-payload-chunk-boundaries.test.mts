import type { Connection, RowDataPacket } from '../../../promise.js';
import { Buffer } from 'node:buffer';
import { describe, it, strict } from 'poku';
import ClientFlags from '../../../lib/constants/client.js';
import { createConnection } from '../../common.test.mjs';

type MaxAllowedPacketRow = RowDataPacket & { maxAllowedPacket: number };
type ValueLengthRow = RowDataPacket & { valueLength: number };
type OneRow = RowDataPacket & { one: number };

const MAX_PACKET_LENGTH = 0xffffff;
const PACKET_HEADER_LENGTH = 4;
const SQL = 'SELECT LENGTH(?) AS `valueLength`';

const commandHeaderLength = (connection: Connection): number => {
  // @ts-expect-error: internal access
  const { clientFlags } = connection.connection.config;
  // @ts-expect-error: internal access
  const { serverCapabilityFlags } = connection.connection;
  const queryAttributes =
    clientFlags & serverCapabilityFlags & ClientFlags.CLIENT_QUERY_ATTRIBUTES;

  return queryAttributes ? 3 : 1;
};

const payloadLengths = [
  MAX_PACKET_LENGTH - 3,
  MAX_PACKET_LENGTH - 2,
  MAX_PACKET_LENGTH - 1,
  MAX_PACKET_LENGTH * 2 - 3,
];

for (const payloadLength of payloadLengths) {
  await describe(`COM_QUERY with a ${payloadLength}-byte payload`, async () => {
    const connection = createConnection().promise();
    const [[{ maxAllowedPacket }]] = await connection.query<
      MaxAllowedPacketRow[]
    >('SELECT @@max_allowed_packet AS `maxAllowedPacket`');
    const fits = payloadLength + PACKET_HEADER_LENGTH < maxAllowedPacket;

    await (fits ? it : it.skip)(
      'leaves the connection in sync for the next query',
      async () => {
        const valueLength =
          payloadLength -
          commandHeaderLength(connection) -
          Buffer.byteLength(connection.format(SQL, ['']));

        const [[large]] = await connection.query<ValueLengthRow[]>(SQL, [
          'a'.repeat(valueLength),
        ]);
        strict.equal(large.valueLength, valueLength);

        const [[next]] = await connection.query<OneRow[]>('SELECT 1 AS `one`');
        strict.equal(next.one, 1);
      }
    );

    await connection.end();
  });
}
