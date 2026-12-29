import { describe, it, strict } from 'poku';
import BinlogDump from '../../../lib/commands/binlog_dump.js';
import BinlogDumpPacket from '../../../lib/packets/binlog_dump.js';
import Packet from '../../../lib/packets/packet.js';
import RegisterSlavePacket from '../../../lib/packets/register_slave.js';

const eventPacket = (eventType: number, body: Buffer) => {
  const header = Buffer.alloc(19);
  header.writeUInt8(eventType, 4);
  header.writeUInt32LE(19 + body.length, 9);
  const payload = Buffer.concat([Buffer.from([0]), header, body]);
  const buffer = Buffer.concat([Buffer.alloc(4), payload]);
  return new Packet(0, buffer, 0, buffer.length);
};

const readEvent = (packet: InstanceType<typeof Packet>) => {
  const command = new BinlogDump({});
  let event: Record<string, unknown> | undefined;
  command.on('event', (ev: Record<string, unknown>) => {
    event = ev;
  });
  command.binlogData(packet);
  return event;
};

describe('Binlog stream strings', () => {
  it('should write the binlog filename of COM_BINLOG_DUMP', () => {
    const packet = new BinlogDumpPacket({
      filename: 'mysql-bin.000001',
      binlogPos: 4,
      serverId: 7,
    }).toPacket();

    strict.equal(packet.buffer.toString('utf8', 4 + 11), 'mysql-bin.000001');
  });

  it('should write the replica host, user and password of COM_REGISTER_SLAVE', () => {
    const packet = new RegisterSlavePacket({
      serverId: 7,
      slaveHostname: 'replica',
      slaveUser: 'repl',
      slavePassword: 'secret',
    }).toPacket();
    const body = packet.buffer.subarray(4);

    strict.equal(body.toString('utf8', 6, 13), 'replica');
    strict.equal(body.toString('utf8', 14, 18), 'repl');
    strict.equal(body.toString('utf8', 19, 25), 'secret');
  });

  it('should read the next binlog name of a rotate event', () => {
    const body = Buffer.concat([
      Buffer.from([4, 0, 0, 0, 0, 0, 0, 0]),
      Buffer.from('mysql-bin.000002'),
    ]);
    const event = readEvent(eventPacket(4, body));

    strict.equal(event?.name, 'RotateEvent');
    strict.equal(event?.nextBinlog, 'mysql-bin.000002');
  });

  it('should read the server version of a format description event', () => {
    const version = Buffer.alloc(50);
    version.write('8.3.0-log');
    const body = Buffer.concat([
      Buffer.from([4, 0]),
      version,
      Buffer.alloc(4),
      Buffer.from([19]),
      // checksum algorithm OFF and the room for its checksum
      Buffer.from([0, 0, 0, 0, 0]),
    ]);
    const event = readEvent(eventPacket(15, body));

    strict.equal(event?.name, 'FormatDescriptionEvent');
    strict.equal(event?.serverVersion, '8.3.0-log');
  });

  it("should read a query event's text in the client character set it was logged with", () => {
    const statusVars = Buffer.from([
      // Q_CHARSET_CODE: client latin1_swedish_ci, connection and server utf8mb4
      4, 8, 0, 255, 0, 255, 0,
    ]);
    const header = Buffer.alloc(13);
    header.writeUInt8(4, 8);
    header.writeUInt16LE(statusVars.length, 11);
    const body = Buffer.concat([
      header,
      statusVars,
      Buffer.from('test\0'),
      Buffer.from("INSERT INTO t VALUES ('Grüße')", 'latin1'),
    ]);
    const event = readEvent(eventPacket(2, body));

    strict.equal(event?.name, 'QueryEvent');
    strict.equal(event?.schema, 'test');
    strict.equal(event?.query, "INSERT INTO t VALUES ('Grüße')");
  });

  it('should fall back to UTF-8 for a client character set it cannot decode', () => {
    const statusVars = Buffer.from([
      // Q_CHARSET_CODE: client swe7_swedish_ci, connection and server utf8mb4
      4, 10, 0, 255, 0, 255, 0,
    ]);
    const header = Buffer.alloc(13);
    header.writeUInt8(4, 8);
    header.writeUInt16LE(statusVars.length, 11);
    const body = Buffer.concat([
      header,
      statusVars,
      Buffer.from('test\0'),
      Buffer.from('SELECT 1'),
    ]);
    const event = readEvent(eventPacket(2, body));

    strict.equal(event?.name, 'QueryEvent');
    strict.equal(event?.query, 'SELECT 1');
  });
});
