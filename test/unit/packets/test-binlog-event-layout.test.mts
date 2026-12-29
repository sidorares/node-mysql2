import { describe, it, strict } from 'poku';
import BinlogDump from '../../../lib/commands/binlog_dump.js';
import parseStatusVars from '../../../lib/packets/binlog_query_statusvars.js';
import Packet from '../../../lib/packets/packet.js';

describe('Binlog query event status variables', () => {
  it('should read Q_AUTO_INCREMENT as two 16-bit values and keep reading after it', () => {
    const statusVars = parseStatusVars(
      Buffer.from([
        // Q_AUTO_INCREMENT: increment 2, offset 1
        3, 2, 0, 1, 0,
        // Q_CHARSET_CODE: client, connection and server latin1_swedish_ci
        4, 8, 0, 8, 0, 8, 0,
      ])
    );

    strict.deepEqual(statusVars, {
      autoIncrementIncrement: 2,
      autoIncrementOffset: 1,
      clientCharset: 8,
      connectionCollation: 8,
      serverCharset: 8,
    });
  });

  it('should read Q_MICROSECONDS (code 13) as an unsigned 24-bit value', () => {
    const statusVars = parseStatusVars(Buffer.from([13, 0x3f, 0x42, 0x0f]));

    strict.deepEqual(statusVars, { microseconds: 999999 });
  });

  it('should stop at a MySQL 8.0 status variable it does not know', () => {
    const statusVars = parseStatusVars(
      Buffer.from([
        // Q_CHARSET_CODE: client, connection and server utf8mb4_0900_ai_ci
        4, 255, 0, 255, 0, 255, 0,
        // Q_DEFAULT_COLLATION_FOR_UTF8MB4
        18, 255, 0,
        // bytes that would read as Q_MICROSECONDS if parsing went on
        13, 1, 0, 0,
      ])
    );

    strict.deepEqual(statusVars, {
      clientCharset: 255,
      connectionCollation: 255,
      serverCharset: 255,
    });
  });

  it('should stop at a MariaDB status variable it does not know', () => {
    const statusVars = parseStatusVars(
      Buffer.from([
        // Q_XID
        129, 13, 1, 0, 0, 0, 0, 0, 0,
      ])
    );

    strict.deepEqual(statusVars, {});
  });

  it('should read no database names when Q_UPDATED_DB_NAMES reports more than 16', () => {
    const statusVars = parseStatusVars(
      Buffer.from([
        // Q_UPDATED_DB_NAMES: OVER_MAX_DBS_IN_EVENT_MTS
        12, 254,
        // Q_MICROSECONDS: 999999
        13, 0x3f, 0x42, 0x0f,
      ])
    );

    strict.deepEqual(statusVars, { updatedDBs: [], microseconds: 999999 });
  });
});

describe('Binlog XID event', () => {
  it('should read the transaction id from the start of the event body', () => {
    const header = Buffer.alloc(19);
    header.writeUInt8(16, 4);
    header.writeUInt32LE(27, 9);
    const body = Buffer.from([29, 0, 0, 0, 0, 0, 0, 0]);
    const buffer = Buffer.concat([
      Buffer.alloc(4),
      Buffer.from([0]),
      header,
      body,
    ]);
    const command = new BinlogDump({});
    let event: Record<string, unknown> | undefined;

    command.on('event', (ev: Record<string, unknown>) => {
      event = ev;
    });
    command.binlogData(new Packet(0, buffer, 0, buffer.length));

    strict.equal(event?.name, 'XidEvent');
    strict.equal(event?.xid, 29);
  });
});
