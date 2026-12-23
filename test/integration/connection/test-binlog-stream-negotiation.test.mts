// The connection with the mock server needs to happen in the same host where
// the tests are running, so it never reaches a MySQL server named by MYSQL_HOST.

import type { Connection } from '../../../index.js';
import { describe, it, skip, strict } from 'poku';
import CommandCode from '../../../lib/constants/commands.js';
import Packet from '../../../lib/packets/packet.js';
import { createConnection, createServer } from '../../common.test.mjs';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

type BinlogEvent = {
  name: string;
  [field: string]: unknown;
};

type ServerError = { code: number; message: string };

type ChecksumReply = { checksum: string } | { error: ServerError };

const CRC32 = Buffer.from([0xde, 0xad, 0xbe, 0xef]);
const LOG_EVENT_ARTIFICIAL_F = 0x20;

const binlogEvent = (eventType: number, body: Buffer, flags = 0) => {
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

const rotateEvent = (nextBinlog: string, trailer: Buffer) =>
  binlogEvent(
    4,
    Buffer.concat([
      Buffer.from([4, 0, 0, 0, 0, 0, 0, 0]),
      Buffer.from(nextBinlog),
      trailer,
    ]),
    LOG_EVENT_ARTIFICIAL_F
  );

const formatDescriptionEvent = (serverVersion: string, footer: Buffer) => {
  const version = Buffer.alloc(50);
  version.write(serverVersion);
  return binlogEvent(
    15,
    Buffer.concat([
      Buffer.from([4, 0]),
      version,
      Buffer.alloc(4),
      Buffer.from([19, 56, 13, 0, 8]),
      footer,
    ])
  );
};

const queryEvent = (query: string, trailer: Buffer) => {
  const header = Buffer.alloc(13);
  header.writeUInt8(4, 8);
  return binlogEvent(
    2,
    Buffer.concat([header, Buffer.from('test\0'), Buffer.from(query), trailer])
  );
};

const checksumColumn = {
  catalog: 'def',
  schema: '',
  table: '',
  orgTable: '',
  name: 'checksum',
  orgName: '',
  characterSet: 33,
  columnLength: 15,
  columnType: 253,
  flags: 0,
  decimals: 0,
};

const replyToCommand = (conn: Connection, write: () => void) => {
  conn.sequenceId = 1;
  write();
  conn.sequenceId = 0;
};

const streamFromMockServer = async (
  reply: ChecksumReply,
  events: Packet[],
  refusals: Record<number, ServerError> = {}
) => {
  const queries: string[] = [];
  const commands: number[] = [];
  const received: BinlogEvent[] = [];
  const connectionErrors: Error[] = [];
  let socketClosed: Promise<void> | undefined;
  let connection: Connection | undefined;

  const server = await new Promise<ReturnType<typeof createServer>>(
    (resolve) => {
      const mockServer = createServer(
        () => resolve(mockServer),
        (conn) => {
          conn.on('query', (sql: string) => {
            queries.push(sql);
            replyToCommand(conn, () => {
              if ('error' in reply) {
                conn.writeError(reply.error);
              } else {
                conn.writeTextResult(
                  [{ checksum: reply.checksum }],
                  [checksumColumn]
                );
              }
            });
          });
          conn.on('stmt_prepare', (sql: string) => {
            queries.push(sql);
            replyToCommand(conn, () => conn.writeOk());
          });
          conn.on(
            'packet',
            (_packet: Packet, knownCommand: boolean, commandCode: number) => {
              if (knownCommand) return;
              commands.push(commandCode);
              replyToCommand(conn, () => {
                if (refusals[commandCode]) {
                  conn.writeError(refusals[commandCode]);
                  if (commandCode === CommandCode.BINLOG_DUMP) conn.end();
                  return;
                }
                if (commandCode === CommandCode.REGISTER_SLAVE) {
                  conn.writeOk();
                  return;
                }
                for (const event of events) conn.writePacket(event);
                conn.writeEof();
              });
            }
          );
        }
      );
    }
  );

  const error = await new Promise<(Error & { errno?: number }) | null>(
    (resolve) => {
      connection = createConnection({
        host: 'localhost',
        // @ts-expect-error: internal access
        port: server._port,
        // @ts-expect-error: TODO: implement typings
        ssl: false,
      });
      // @ts-expect-error: internal access
      const { stream: socket } = connection;
      socketClosed = new Promise((closed) => socket.once('close', closed));
      connection.on('error', (err: Error) => {
        connectionErrors.push(err);
        resolve(err);
      });
      // @ts-expect-error: TODO: implement typings
      const stream = connection.createBinlogStream({
        serverId: 7,
        filename: 'binlog.000002',
        binlogPos: 4,
        flags: 1,
      });
      stream.on('data', (event: BinlogEvent) => received.push(event));
      stream.once('error', resolve);
      stream.once('end', () => resolve(null));
    }
  );

  const state = connection?.state;
  if (refusals[CommandCode.BINLOG_DUMP]) await socketClosed;
  connection?.destroy();
  // @ts-expect-error: TODO: implement typings
  server.close();

  return {
    queries,
    commands,
    events: received,
    error,
    connectionErrors,
    state,
  };
};

await describe('Binlog stream declaring CRC32 to the server', async () => {
  const result = await streamFromMockServer({ checksum: 'CRC32' }, [
    rotateEvent('binlog.000002', CRC32),
    formatDescriptionEvent('8.4.3', Buffer.concat([Buffer.from([1]), CRC32])),
    queryEvent('CREATE TABLE t (id INT)', CRC32),
  ]);

  it('should end without an error', () => {
    strict.equal(result.error, null);
  });

  it('should declare the checksum the server reports before registering', () => {
    strict.deepEqual(result.queries, [
      'SELECT IFNULL(@master_binlog_checksum, @@global.binlog_checksum)',
      "SET @master_binlog_checksum = 'CRC32'",
    ]);
    strict.deepEqual(result.commands, [
      CommandCode.REGISTER_SLAVE,
      CommandCode.BINLOG_DUMP,
    ]);
  });

  it('should read every event without its checksum', () => {
    strict.deepEqual(
      result.events.map((event) => event.nextBinlog ?? event.query),
      ['binlog.000002', undefined, 'CREATE TABLE t (id INT)']
    );
  });
});

await describe('Binlog stream keeping a checksum the session already declared', async () => {
  const result = await streamFromMockServer({ checksum: 'NONE' }, [
    rotateEvent('binlog.000002', Buffer.alloc(0)),
    formatDescriptionEvent('8.4.3', Buffer.concat([Buffer.from([1]), CRC32])),
    queryEvent('CREATE TABLE t (id INT)', CRC32),
  ]);

  it('should declare the value the server reports back', () => {
    strict.equal(result.queries[1], "SET @master_binlog_checksum = 'NONE'");
  });

  it('should read the artificial rotate event to its end, then follow the format description', () => {
    strict.equal(result.error, null);
    strict.deepEqual(
      result.events.map((event) => event.nextBinlog ?? event.query),
      ['binlog.000002', undefined, 'CREATE TABLE t (id INT)']
    );
  });
});

await describe('Binlog stream from a server without binlog_checksum', async () => {
  const result = await streamFromMockServer(
    {
      error: {
        code: 1193,
        message: "Unknown system variable 'binlog_checksum'",
      },
    },
    [
      rotateEvent('binlog.000002', Buffer.alloc(0)),
      formatDescriptionEvent('5.5.62-log', Buffer.alloc(0)),
      queryEvent('CREATE TABLE t (id INT)', Buffer.alloc(0)),
    ]
  );

  it('should register and dump without declaring a checksum', () => {
    strict.equal(result.error, null);
    strict.equal(result.queries.length, 1);
    strict.deepEqual(result.commands, [
      CommandCode.REGISTER_SLAVE,
      CommandCode.BINLOG_DUMP,
    ]);
  });

  it('should read every event to its end', () => {
    strict.deepEqual(
      result.events.map((event) => event.nextBinlog ?? event.query),
      ['binlog.000002', undefined, 'CREATE TABLE t (id INT)']
    );
  });
});

await describe('Binlog stream when the checksum cannot be read', async () => {
  const result = await streamFromMockServer(
    {
      error: {
        code: 1227,
        message: 'Access denied; you need the SYSTEM_VARIABLES_ADMIN privilege',
      },
    },
    []
  );

  it('should end the stream with the server error', () => {
    strict.equal(result.error?.errno, 1227);
  });

  it('should neither register nor dump', () => {
    strict.equal(result.queries.length, 1);
    strict.deepEqual(result.commands, []);
  });
});

await describe('Binlog stream when the server refuses to register the replica', async () => {
  const result = await streamFromMockServer({ checksum: 'NONE' }, [], {
    [CommandCode.REGISTER_SLAVE]: {
      code: 1045,
      message: "Access denied for user 'app'@'localhost' (using password: YES)",
    },
  });

  it('should end the stream with the server error and leave none to the connection', () => {
    strict.equal(result.error?.errno, 1045);
    strict.deepEqual(result.connectionErrors, []);
  });

  it('should not dump', () => {
    strict.deepEqual(result.commands, [CommandCode.REGISTER_SLAVE]);
  });

  it('should close the connection', () => {
    strict.equal(result.state, 'disconnected');
  });
});

await describe('Binlog stream when the server refuses to dump', async () => {
  const result = await streamFromMockServer({ checksum: 'NONE' }, [], {
    [CommandCode.BINLOG_DUMP]: {
      code: 1236,
      message: 'Could not find first log file name in binary log index file',
    },
  });

  it('should end the stream with the server error and leave none to the connection', () => {
    strict.equal(result.error?.errno, 1236);
    strict.deepEqual(result.connectionErrors, []);
  });
});
