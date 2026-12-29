import type { Socket } from 'node:net';
import type { ConnectionOptions, QueryError } from '../../../index.js';
import { Buffer } from 'node:buffer';
import { createServer } from 'node:net';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import Charsets from '../../../lib/constants/charsets.js';
import ClientFlags from '../../../lib/constants/client.js';
import ColumnDefinition from '../../../lib/packets/column_definition.js';
import Handshake from '../../../lib/packets/handshake.js';
import Packets from '../../../lib/packets/index.js';
import ResultSetHeader from '../../../lib/packets/resultset_header.js';
import TextRow from '../../../lib/packets/text_row.js';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

const COM_QUERY = 0x03;
const COM_PING = 0x0e;
const COM_CHANGE_USER = 0x11;
const ER_UNKNOWN_COLLATION = 1273;
const UTF8MB4_UNICODE_CI = 224;
const SERVER_STATUS_AUTOCOMMIT = 0x0002;
const SERVER_SESSION_STATE_CHANGED = 0x4000;

const SET_NAMES_DE_PB = 'SET NAMES utf8mb4 COLLATE utf8mb4_de_pb_0900_ai_ci';
const READ_CLIENT_CHARSET_SQL = 'SELECT @@character_set_client';

type Exchange = {
  handshakeCharset: number;
  events: string[];
};

const frame = (payload: Buffer, sequenceId: number): Buffer => {
  const header = Buffer.alloc(4);
  header.writeUIntLE(payload.length, 0, 3);
  header[3] = sequenceId;
  return Buffer.concat([header, payload]);
};

const okPacket = (
  sequenceId: number,
  status: number = SERVER_STATUS_AUTOCOMMIT
): Buffer => {
  const payload = Buffer.alloc(7);
  payload.writeUInt16LE(status, 3);
  return frame(payload, sequenceId);
};

const lengthCoded = (value: string): Buffer =>
  Buffer.concat([Buffer.from([value.length]), Buffer.from(value, 'utf8')]);

const okReportingClientCharset = (
  sequenceId: number,
  charset: string
): Buffer => {
  const variable = Buffer.concat([
    lengthCoded('character_set_client'),
    lengthCoded(charset),
  ]);
  const change = Buffer.concat([Buffer.from([0, variable.length]), variable]);
  const header = Buffer.alloc(8);
  header.writeUInt16LE(
    SERVER_SESSION_STATE_CHANGED | SERVER_STATUS_AUTOCOMMIT,
    3
  );
  return frame(
    Buffer.concat([header, Buffer.from([change.length]), change]),
    sequenceId
  );
};

const clientCharsetResult = (): Buffer =>
  Buffer.concat(
    [
      ResultSetHeader.toPacket(1),
      ColumnDefinition.toPacket(
        {
          catalog: 'def',
          schema: '',
          table: '',
          orgTable: '',
          name: 'charset',
          orgName: '',
          characterSet: Charsets.UTF8MB4_GENERAL_CI,
          columnLength: 32,
          columnType: 253,
          flags: 0,
          decimals: 0,
        },
        0
      ),
      Packets.EOF.toPacket(),
      TextRow.toPacket(['utf8mb4'], 'utf8'),
      Packets.EOF.toPacket(),
    ].map((packet, index) => {
      packet.writeHeader(index + 1);
      return packet.buffer;
    })
  );

const changeUserCharset = (payload: Buffer): number => {
  const afterUser = payload.indexOf(0, 1) + 1;
  const afterAuth = afterUser + 1 + payload[afterUser];
  const afterDatabase = payload.indexOf(0, afterAuth) + 1;
  return payload.readUInt16LE(afterDatabase);
};

const unknownCollationPacket = (sequenceId: number): Buffer => {
  const message = Buffer.from('Unknown collation', 'utf8');
  const payload = Buffer.alloc(9 + message.length);
  payload[0] = 0xff;
  payload.writeUInt16LE(ER_UNKNOWN_COLLATION, 1);
  payload.write('#HY000', 3, 'latin1');
  message.copy(payload, 9);
  return frame(payload, sequenceId);
};

const greeting = (characterSet: number): Buffer => {
  const handshake = new Handshake({
    protocolVersion: 10,
    serverVersion: '8.0.0-collation-test',
    connectionId: 1,
    statusFlags: 2,
    characterSet,
    capabilityFlags: 0xffffff ^ (ClientFlags.COMPRESS | ClientFlags.SSL),
    authPluginData1: Buffer.from('12345678'),
    authPluginData2: Buffer.from('901234567890'),
  });
  const packet = handshake.toPacket(0);
  packet.writeHeader(0);
  return packet.buffer;
};

const onPayloads = (
  socket: Socket,
  onPayload: (payload: Buffer, sequenceId: number) => void
) => {
  let pending = Buffer.alloc(0);
  socket.on('data', (chunk: Buffer) => {
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= 4) {
      const end = 4 + pending.readUIntLE(0, 3);
      if (pending.length < end) {
        return;
      }
      onPayload(pending.subarray(4, end), pending[3]);
      pending = pending.subarray(end);
    }
  });
};

const startServer = async ({
  failSetNames = false,
  greetingCharset = Charsets.LATIN1_SWEDISH_CI,
}: { failSetNames?: boolean; greetingCharset?: number } = {}) => {
  const exchanges: Exchange[] = [];
  const sockets: Socket[] = [];
  const server = createServer((socket) => {
    sockets.push(socket);
    const events: string[] = [];
    const exchange: Exchange = {
      handshakeCharset: -1,
      events,
    };
    exchanges.push(exchange);
    socket.on('error', () => {});
    onPayloads(socket, (payload, sequenceId) => {
      if (exchange.handshakeCharset === -1) {
        exchange.handshakeCharset = payload[8];
        socket.write(okPacket(2));
        return;
      }
      if (sequenceId !== 0) {
        events.push(`command with sequence id ${sequenceId}`);
        socket.end();
        return;
      }
      if (payload[0] === COM_PING) {
        events.push('PING');
        socket.write(okPacket(1));
        return;
      }
      if (payload[0] === COM_CHANGE_USER) {
        events.push(`CHANGE_USER ${changeUserCharset(payload)}`);
        socket.write(okPacket(1));
        return;
      }
      if (payload[0] === COM_QUERY) {
        const sql = payload.subarray(1).toString('utf8');
        events.push(sql);
        if (sql === READ_CLIENT_CHARSET_SQL) {
          socket.write(clientCharsetResult());
        } else if (!sql.startsWith('SET NAMES')) {
          socket.write(okPacket(1));
        } else if (failSetNames) {
          socket.write(unknownCollationPacket(1));
        } else {
          socket.write(okReportingClientCharset(1, sql.split(' ')[2]));
        }
        return;
      }
      socket.end();
    });
    socket.write(greeting(greetingCharset));
  });

  const port = await new Promise<number>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(typeof address === 'object' && address ? address.port : 0);
    });
  });

  const close = () => {
    for (const socket of sockets) {
      socket.destroy();
    }
    server.close();
  };

  return { port, exchanges, close };
};

const connectAndPing = async (options: ConnectionOptions) => {
  const server = await startServer();
  const connection = mysql.createConnection({
    host: '127.0.0.1',
    port: server.port,
    ...options,
  });
  let statusAtConnect = -1;
  connection.on('connect', () => {
    server.exchanges[0].events.push('connect');
    // @ts-expect-error: internal access
    statusAtConnect = connection.serverStatus;
  });
  connection.on('error', () => {});
  await new Promise<void>((resolve) => connection.ping(() => resolve()));
  connection.destroy();
  server.close();
  return { ...server.exchanges[0], statusAtConnect };
};

await describe('Collations whose id does not fit the handshake', async () => {
  const byName = await connectAndPing({ charset: 'UTF8MB4_DE_PB_0900_AI_CI' });
  const highest = await connectAndPing({ charset: 'utf8mb4_0900_bin' });
  const byNumber = await connectAndPing({ charsetNumber: 256 });

  it('sends utf8mb4_unicode_ci in the handshake instead of id 256', () => {
    strict.equal(byName.handshakeCharset, UTF8MB4_UNICODE_CI);
  });

  it('applies the collation before connecting and before queued commands', () => {
    strict.deepEqual(byName.events, [SET_NAMES_DE_PB, 'connect', 'PING']);
  });

  it('keeps the server status reported by the SET NAMES reply', () => {
    strict.equal(
      byName.statusAtConnect,
      SERVER_SESSION_STATE_CHANGED | SERVER_STATUS_AUTOCOMMIT
    );
  });

  it('handles the highest id in Charsets given as a lowercase name', () => {
    strict.equal(highest.handshakeCharset, UTF8MB4_UNICODE_CI);
    strict.deepEqual(highest.events, [
      'SET NAMES utf8mb4 COLLATE utf8mb4_0900_bin',
      'connect',
      'PING',
    ]);
  });

  it('handles an id given through charsetNumber', () => {
    strict.equal(byNumber.handshakeCharset, UTF8MB4_UNICODE_CI);
    strict.deepEqual(byNumber.events, [SET_NAMES_DE_PB, 'connect', 'PING']);
  });

  it('rejects an id above 255 with no known collation name', () => {
    strict.throws(
      () => mysql.createConnection({ charsetNumber: 400, port: 1 }),
      (err: unknown) =>
        err instanceof TypeError &&
        err.message === "Unknown charset number '400'"
    );
  });
});

const DE_PB = Charsets.UTF8MB4_DE_PB_0900_AI_CI;

const changeUserTwice = async (
  greetingCharset: number,
  options: ConnectionOptions,
  firstChange: ConnectionOptions = {},
  sql = 'SELECT 1'
) => {
  const server = await startServer({ greetingCharset });
  const connection = mysql
    .createConnection({
      host: '127.0.0.1',
      port: server.port,
      database: 'test',
      ...options,
    })
    .promise();
  connection.on('connect', () => server.exchanges[0].events.push('connect'));
  await connection.ping();
  await connection.changeUser(firstChange);
  await connection.query(sql);
  await connection.changeUser({});
  connection.destroy();
  server.close();
  return server.exchanges[0].events;
};

for (const [name, greetingCharset] of [
  ['sjis', Charsets.SJIS_JAPANESE_CI],
  ['gbk', Charsets.GBK_CHINESE_CI],
] as const) {
  await describe(`Server that greets with ${name}, whose characters can end in 0x5C`, async () => {
    const collation = await changeUserTwice(greetingCharset, {
      charset: 'UTF8MB4_DE_PB_0900_AI_CI',
    });
    const changedToCollation = await changeUserTwice(
      greetingCharset,
      {},
      { charset: 'UTF8MB4_DE_PB_0900_AI_CI' }
    );
    const handshakeCollation = await changeUserTwice(greetingCharset, {});

    it('trusts the SET NAMES it sent and keeps the collation id across changeUser', () => {
      strict.deepEqual(collation, [
        SET_NAMES_DE_PB,
        'connect',
        'PING',
        `CHANGE_USER ${DE_PB}`,
        READ_CLIENT_CHARSET_SQL,
        'SELECT 1',
        `CHANGE_USER ${DE_PB}`,
      ]);
    });

    it('keeps a collation id set by changeUser', () => {
      strict.deepEqual(changedToCollation.slice(3), [
        `CHANGE_USER ${DE_PB}`,
        READ_CLIENT_CHARSET_SQL,
        'SELECT 1',
        `CHANGE_USER ${DE_PB}`,
      ]);
    });

    it('reads the charset back for a collation sent in the handshake and keeps its id', () => {
      strict.deepEqual(handshakeCollation, [
        'connect',
        READ_CLIENT_CHARSET_SQL,
        'PING',
        `CHANGE_USER ${UTF8MB4_UNICODE_CI}`,
        READ_CLIENT_CHARSET_SQL,
        'SELECT 1',
        `CHANGE_USER ${UTF8MB4_UNICODE_CI}`,
      ]);
    });
  });
}

await describe('A client charset reported through session tracking', async () => {
  const sameCharset = await changeUserTwice(
    Charsets.LATIN1_SWEDISH_CI,
    { charset: 'UTF8MB4_DE_PB_0900_AI_CI' },
    {},
    'SET NAMES utf8mb4'
  );
  const otherCharset = await changeUserTwice(
    Charsets.LATIN1_SWEDISH_CI,
    { charset: 'UTF8MB4_DE_PB_0900_AI_CI' },
    {},
    'SET NAMES gbk'
  );

  it('keeps the collation id when the charset is unchanged', () => {
    strict.equal(sameCharset[sameCharset.length - 1], `CHANGE_USER ${DE_PB}`);
  });

  it('follows an actual charset change', () => {
    strict.equal(
      otherCharset[otherCharset.length - 1],
      `CHANGE_USER ${Charsets.GBK_CHINESE_CI}`
    );
  });
});

await describe('Collations whose id fits the handshake', async () => {
  const highestByte = await connectAndPing({ charset: 'UTF8MB4_0900_AI_CI' });
  const charsetName = await connectAndPing({ charset: 'utf8mb4' });
  const byDefault = await connectAndPing({});

  it('sends id 255 as is, without an extra round trip', () => {
    strict.equal(highestByte.handshakeCharset, 255);
    strict.deepEqual(highestByte.events, ['connect', 'PING']);
  });

  it('sends a charset name as its default collation, without an extra round trip', () => {
    strict.equal(charsetName.handshakeCharset, 45);
    strict.deepEqual(charsetName.events, ['connect', 'PING']);
  });

  it('keeps the default collation, without an extra round trip', () => {
    strict.equal(byDefault.handshakeCharset, UTF8MB4_UNICODE_CI);
    strict.deepEqual(byDefault.events, ['connect', 'PING']);
  });
});

await describe('A failed SET NAMES fails the connection', async () => {
  const server = await startServer({ failSetNames: true });
  const connection = mysql.createConnection({
    host: '127.0.0.1',
    port: server.port,
    charset: 'UTF8MB4_DE_PB_0900_AI_CI',
  });
  connection.on('connect', () => server.exchanges[0].events.push('connect'));

  const error = await new Promise<QueryError | null>((resolve) =>
    connection.connect((err) => resolve(err))
  );

  it('reports the server error to connect', () => {
    strict.equal(error?.errno, ER_UNKNOWN_COLLATION);
    strict.equal(error?.code, 'ER_UNKNOWN_COLLATION');
    // @ts-expect-error: TODO: implement typings
    strict.equal(error?.sql, SET_NAMES_DE_PB);
  });

  it('marks the error fatal and closes the connection', () => {
    strict.equal(error?.fatal, true);
    // @ts-expect-error: internal access
    strict.equal(connection.stream.writableEnded, true);
  });

  it('never emits connect', () => {
    strict.deepEqual(server.exchanges[0].events, [SET_NAMES_DE_PB]);
  });

  connection.destroy();
  server.close();
});

await describe('Pools apply the collation to each new connection', async () => {
  const createPool = async (failSetNames: boolean) => {
    const server = await startServer({ failSetNames });
    const pool = mysql.createPool({
      host: '127.0.0.1',
      port: server.port,
      charset: 'UTF8MB4_DE_PB_0900_AI_CI',
    });
    return { server, pool, promisePool: pool.promise() };
  };

  const healthy = await createPool(false);
  const healthyError = await (async () => {
    const first = await healthy.promisePool.getConnection();
    const second = await healthy.promisePool.getConnection();
    await first.ping();
    await second.ping();
    first.release();
    second.release();
  })().then(
    () => null,
    (err: Error) => err
  );
  healthy.server.close();
  await healthy.promisePool.end();

  it('runs SET NAMES once per connection, before it is handed out', () => {
    strict.equal(healthyError, null);
    strict.equal(healthy.server.exchanges.length, 2);
    for (const exchange of healthy.server.exchanges) {
      strict.equal(exchange.handshakeCharset, UTF8MB4_UNICODE_CI);
      strict.deepEqual(exchange.events, [SET_NAMES_DE_PB, 'PING']);
    }
  });

  const failing = await createPool(true);
  const error = await failing.promisePool.getConnection().then(
    () => null,
    (err: QueryError) => err
  );

  it('rejects getConnection when SET NAMES fails', () => {
    strict.equal(error?.errno, ER_UNKNOWN_COLLATION);
    strict.equal(error?.fatal, true);
  });

  it('removes the failed connection from the pool', () => {
    // @ts-expect-error: internal access
    strict.equal(failing.pool._allConnections.length, 0);
  });

  failing.server.close();
  await failing.promisePool.end();
});
