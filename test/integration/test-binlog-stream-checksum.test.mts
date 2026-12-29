import type { RowDataPacket } from '../../index.js';
import { describe, it, skip, strict } from 'poku';
import { createConnection } from '../common.test.mjs';

type BinlogEvent = {
  name: string;
  header: { flags: number };
  [field: string]: unknown;
};

const LOG_EVENT_ARTIFICIAL_F = 0x20;

const admin = createConnection().promise();

const readBinlogSetup = async () => {
  try {
    const [[status]] = await admin.query<RowDataPacket[]>(
      'SELECT @@global.log_bin AS logBin, @@global.binlog_checksum AS checksum'
    );
    const [logs] = await admin.query<RowDataPacket[]>('SHOW BINARY LOGS');
    return status.logBin ? { checksum: status.checksum, logs } : null;
  } catch {
    return null;
  }
};

const setup = await readBinlogSetup();

if (!setup) {
  await admin.end();
  skip('Binary logging or the privilege to read it is unavailable');
}

const filename: string = setup.logs[setup.logs.length - 1].Log_name;
const table = `binlog_checksum_${process.pid}`;
const createTable = `CREATE TABLE ${table} (id INT PRIMARY KEY)`;

await admin.query(createTable);
await admin.query(`DROP TABLE ${table}`);
await admin.end();

await describe('Binlog stream checksums', async () => {
  const events: BinlogEvent[] = [];
  const streamError = await new Promise<Error | null>((resolve) => {
    const connection = createConnection();
    connection.once('error', resolve);
    // @ts-expect-error: TODO: implement typings
    const stream = connection.createBinlogStream({
      serverId: 0x7fff0000 + (process.pid % 0xffff),
      filename,
      binlogPos: 4,
      flags: 1,
    });
    stream.on('data', (event: BinlogEvent) => events.push(event));
    stream.once('error', resolve);
    stream.once('end', () => resolve(null));
  });

  it('should stream the binlog without an error', () => {
    strict.equal(streamError, null);
  });

  it('should report the checksum algorithm the server logs with', () => {
    const formatDescription = events.find(
      (event) => event.name === 'FormatDescriptionEvent'
    );

    strict.equal(
      formatDescription?.checksumAlgorithm,
      setup.checksum === 'CRC32' ? 1 : 0
    );
  });

  it('should read the binlog name of the artificial rotate event', () => {
    const rotate = events.find(
      (event) =>
        event.name === 'RotateEvent' &&
        event.header.flags & LOG_EVENT_ARTIFICIAL_F
    );

    strict.equal(rotate?.nextBinlog, filename);
  });

  it('should read the query text exactly as it was logged', () => {
    const queries = events
      .filter((event) => event.name === 'QueryEvent')
      .map((event) => event.query);

    strict(queries.includes(createTable));
  });
});
