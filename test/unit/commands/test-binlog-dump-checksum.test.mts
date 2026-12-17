import { describe, it, strict } from 'poku';
import BinlogDump from '../../../lib/commands/binlog_dump.js';
import Packet from '../../../lib/packets/packet.js';

const QUERY_EVENT = 2;
const ROTATE_EVENT = 4;
const FORMAT_DESCRIPTION_EVENT = 15;
const XID_EVENT = 16;
const LOG_EVENT_ARTIFICIAL_F = 0x20;

const CRC32 = Buffer.from([0xde, 0xad, 0xbe, 0xef]);

const eventPacket = (eventType: number, body: Buffer, flags = 0) => {
  const header = Buffer.alloc(19);
  header.writeUInt8(eventType, 4);
  header.writeUInt32LE(19 + body.length, 9);
  header.writeUInt16LE(flags, 17);
  const buffer = Buffer.concat([
    Buffer.alloc(4),
    Buffer.from([0]),
    header,
    body,
  ]);
  return new Packet(0, buffer, 0, buffer.length);
};

const rotateEvent = (nextBinlog: string, trailer: Buffer, flags = 0) =>
  eventPacket(
    ROTATE_EVENT,
    Buffer.concat([
      Buffer.from([4, 0, 0, 0, 0, 0, 0, 0]),
      Buffer.from(nextBinlog),
      trailer,
    ]),
    flags
  );

const postHeaderLengths = Buffer.from([56, 13, 0, 8, 0, 18, 0, 4, 4, 4, 4, 18]);

const formatDescriptionEvent = (serverVersion: string, footer: Buffer) => {
  const version = Buffer.alloc(50);
  version.write(serverVersion);
  return eventPacket(
    FORMAT_DESCRIPTION_EVENT,
    Buffer.concat([
      Buffer.from([4, 0]),
      version,
      Buffer.alloc(4),
      Buffer.from([19]),
      postHeaderLengths,
      footer,
    ])
  );
};

const queryEvent = (query: string, trailer: Buffer) => {
  const header = Buffer.alloc(13);
  header.writeUInt8(4, 8);
  return eventPacket(
    QUERY_EVENT,
    Buffer.concat([header, Buffer.from('test\0'), Buffer.from(query), trailer])
  );
};

const xidEvent = (xid: number, trailer: Buffer) =>
  eventPacket(
    XID_EVENT,
    Buffer.concat([Buffer.from([xid, 0, 0, 0, 0, 0, 0, 0]), trailer])
  );

const readEvents = (
  declaredChecksum: string,
  packets: InstanceType<typeof Packet>[]
) => {
  const command = new BinlogDump({}, declaredChecksum);
  const events: Record<string, unknown>[] = [];
  command.on('event', (ev: Record<string, unknown>) => {
    events.push(ev);
  });
  for (const packet of packets) command.binlogData(packet);
  return events;
};

describe('Binlog stream with binlog_checksum=CRC32', () => {
  const events = readEvents('CRC32', [
    rotateEvent('binlog.000002', CRC32, LOG_EVENT_ARTIFICIAL_F),
    formatDescriptionEvent('8.4.3', Buffer.concat([Buffer.from([1]), CRC32])),
    queryEvent('CREATE TABLE t (id INT)', CRC32),
    xidEvent(29, CRC32),
    rotateEvent('binlog.000003', CRC32),
  ]);

  it('should leave the checksum out of the artificial rotate event that precedes the format description', () => {
    strict.equal(events[0].nextBinlog, 'binlog.000002');
  });

  it('should read the checksum algorithm and leave it out of the post-header lengths', () => {
    strict.equal(events[1].checksumAlgorithm, 1);
    strict.deepEqual(events[1].eventsLength, postHeaderLengths);
  });

  it('should leave the checksum out of the query text', () => {
    strict.equal(events[2].query, 'CREATE TABLE t (id INT)');
  });

  it('should still read the transaction id of an XID event', () => {
    strict.equal(events[3].xid, 29);
  });

  it('should leave the checksum out of the next binlog name of a rotate event', () => {
    strict.equal(events[4].nextBinlog, 'binlog.000003');
  });
});

describe('Binlog stream switching checksum algorithm between files', () => {
  it('should follow the format description event of each file', () => {
    const events = readEvents('NONE', [
      rotateEvent('binlog.000002', Buffer.alloc(0), LOG_EVENT_ARTIFICIAL_F),
      formatDescriptionEvent('8.4.3', Buffer.concat([Buffer.from([1]), CRC32])),
      queryEvent('INSERT INTO t VALUES (1)', CRC32),
      rotateEvent('binlog.000003', CRC32),
      rotateEvent('binlog.000003', CRC32, LOG_EVENT_ARTIFICIAL_F),
      formatDescriptionEvent('8.4.3', Buffer.from([0, 0x3e, 0xbf, 0xa0, 0xe5])),
      queryEvent('INSERT INTO t VALUES (2)', Buffer.alloc(0)),
    ]);

    strict.deepEqual(
      events.map((event) => event.nextBinlog ?? event.query),
      [
        'binlog.000002',
        undefined,
        'INSERT INTO t VALUES (1)',
        'binlog.000003',
        'binlog.000003',
        undefined,
        'INSERT INTO t VALUES (2)',
      ]
    );
    strict.equal(events[5].checksumAlgorithm, 0);
    strict.deepEqual(events[5].eventsLength, postHeaderLengths);
  });
});

describe('Binlog format description event from servers without checksums', () => {
  it('should read every byte after the header length as post-header lengths before MySQL 5.6.1', () => {
    const [fde, query] = readEvents('CRC32', [
      formatDescriptionEvent('5.5.62-log', Buffer.alloc(0)),
      queryEvent('SELECT 1', Buffer.alloc(0)),
    ]);

    strict.equal(fde.checksumAlgorithm, 0);
    strict.deepEqual(fde.eventsLength, postHeaderLengths);
    strict.equal(query.query, 'SELECT 1');
  });

  it('should read every byte after the header length as post-header lengths when the server version does not parse', () => {
    const [fde] = readEvents('CRC32', [
      formatDescriptionEvent('unknown', Buffer.alloc(0)),
    ]);

    strict.equal(fde.checksumAlgorithm, 0);
    strict.deepEqual(fde.eventsLength, postHeaderLengths);
  });

  it('should read a version without a patch number as patch 0, so 5.6 predates checksums', () => {
    const [fde] = readEvents('CRC32', [
      formatDescriptionEvent('5.6-log', Buffer.alloc(0)),
    ]);

    strict.equal(fde.checksumAlgorithm, 0);
    strict.deepEqual(fde.eventsLength, postHeaderLengths);
  });

  it('should read the checksum algorithm of MariaDB 5.5, which writes checksums since 5.3', () => {
    const [fde, query] = readEvents('NONE', [
      formatDescriptionEvent(
        '5.5.68-MariaDB',
        Buffer.concat([Buffer.from([1]), CRC32])
      ),
      queryEvent('SELECT 1', CRC32),
    ]);

    strict.equal(fde.checksumAlgorithm, 1);
    strict.deepEqual(fde.eventsLength, postHeaderLengths);
    strict.equal(query.query, 'SELECT 1');
  });
});

describe('Binlog events too short for their checksum', () => {
  it('should refuse an event whose body cannot hold the checksum', () => {
    strict.throws(
      () => readEvents('CRC32', [eventPacket(XID_EVENT, Buffer.alloc(3))]),
      { code: 'PROTOCOL_PACKET_OVERRUN' }
    );
  });

  it('should refuse a format description event that cannot hold the checksum algorithm and checksum', () => {
    const version = Buffer.alloc(50);
    version.write('8.4.3');
    const truncated = eventPacket(
      FORMAT_DESCRIPTION_EVENT,
      Buffer.concat([
        Buffer.from([4, 0]),
        version,
        Buffer.alloc(4),
        Buffer.from([19, 1]),
      ])
    );

    strict.throws(() => readEvents('NONE', [truncated]), {
      code: 'PROTOCOL_PACKET_OVERRUN',
    });
  });
});
