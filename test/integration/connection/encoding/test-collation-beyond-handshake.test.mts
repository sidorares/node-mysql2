import type { RowDataPacket } from '../../../../index.js';
import type { Connection as PromiseConnection } from '../../../../promise.js';
import { describe, it, skip, strict } from 'poku';
import { createConnection, createPool } from '../../../common.test.mjs';

type Session = RowDataPacket & {
  collation: string;
  client: string;
  connection: string;
  results: string;
  phonebook: number;
};

const sessionQuery =
  "SELECT @@collation_connection AS collation, @@character_set_client AS client, @@character_set_connection AS `connection`, @@character_set_results AS results, 'ä' = 'ae' AS phonebook";

const readSession = async (connection: Pick<PromiseConnection, 'query'>) => {
  const [rows] = await connection.query<Session[]>(sessionQuery);
  return rows[0];
};

const probe = createConnection().promise();
const [collations] = await probe.query<RowDataPacket[]>(
  'SELECT ID FROM information_schema.COLLATIONS WHERE (ID, COLLATION_NAME) IN ((256, ?), (309, ?))',
  ['utf8mb4_de_pb_0900_ai_ci', 'utf8mb4_0900_bin']
);
await probe.end();

if (collations.length !== 2) {
  skip('Server has no MySQL 8.0 collations above id 255');
}

await describe('Connection with a collation id above 255', async () => {
  const deByName = createConnection({
    charset: 'UTF8MB4_DE_PB_0900_AI_CI',
  }).promise();
  const highest = createConnection({ charset: 'utf8mb4_0900_bin' }).promise();
  const highestByte = createConnection({
    charset: 'UTF8MB4_0900_AI_CI',
  }).promise();

  const deSession = await readSession(deByName);
  const highestSession = await readSession(highest);
  const highestByteSession = await readSession(highestByte);

  it('applies the requested collation to the session', () => {
    strict.equal(deSession.collation, 'utf8mb4_de_pb_0900_ai_ci');
    strict.equal(deSession.client, 'utf8mb4');
    strict.equal(deSession.connection, 'utf8mb4');
    strict.equal(deSession.results, 'utf8mb4');
    strict.equal(deSession.phonebook, 1);
  });

  it('applies the highest collation id in Charsets', () => {
    strict.equal(highestSession.collation, 'utf8mb4_0900_bin');
  });

  it('keeps sending id 255 in the handshake', () => {
    strict.equal(highestByteSession.collation, 'utf8mb4_0900_ai_ci');
    strict.equal(highestByteSession.phonebook, 0);
  });

  await deByName.end();
  await highest.end();
  await highestByte.end();
});

await describe('Pool with a collation id above 255', async () => {
  const pool = createPool({
    charset: 'UTF8MB4_DE_PB_0900_AI_CI',
    connectionLimit: 2,
  }).promise();

  const first = await pool.getConnection();
  const second = await pool.getConnection();
  const firstSession = await readSession(first);
  const secondSession = await readSession(second);
  first.release();
  second.release();
  const poolSession = await readSession(pool);

  it('applies the collation to every pooled connection', () => {
    strict.equal(firstSession.collation, 'utf8mb4_de_pb_0900_ai_ci');
    strict.equal(secondSession.collation, 'utf8mb4_de_pb_0900_ai_ci');
    strict.equal(poolSession.collation, 'utf8mb4_de_pb_0900_ai_ci');
  });

  await pool.end();
});

await describe('changeUser with a collation id above 255', async () => {
  const fromDefault = createConnection().promise();
  await fromDefault.changeUser({ charset: 'UTF8MB4_DE_PB_0900_AI_CI' });
  const changedSession = await readSession(fromDefault);
  await fromDefault.changeUser({});
  const changedKeptSession = await readSession(fromDefault);

  const fromCollation = createConnection({
    charset: 'UTF8MB4_DE_PB_0900_AI_CI',
  }).promise();
  await readSession(fromCollation);
  await fromCollation.changeUser({});
  const keptSession = await readSession(fromCollation);
  await fromCollation.changeUser({});
  const keptTwiceSession = await readSession(fromCollation);

  it('sets the collation through the 2-byte COM_CHANGE_USER field', () => {
    strict.equal(changedSession.collation, 'utf8mb4_de_pb_0900_ai_ci');
    strict.equal(changedKeptSession.collation, 'utf8mb4_de_pb_0900_ai_ci');
  });

  it('keeps the connection collation across changeUser', () => {
    strict.equal(keptSession.collation, 'utf8mb4_de_pb_0900_ai_ci');
    strict.equal(keptTwiceSession.collation, 'utf8mb4_de_pb_0900_ai_ci');
  });

  await fromDefault.end();
  await fromCollation.end();
});
