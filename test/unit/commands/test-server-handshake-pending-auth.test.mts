import type { AddressInfo } from 'node:net';
import type { Connection } from '../../../index.js';
import { Buffer } from 'node:buffer';
import net from 'node:net';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import ClientFlags from '../../../lib/constants/client.js';
import Errors from '../../../lib/constants/errors.js';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

type AuthReply = (
  err: Error | null,
  mysqlError?: { message: string; code: number }
) => void;

type AuthMode = 'sync-deny' | 'sync-approve' | 'deferred';

const COMMAND_EVENTS = [
  'query',
  'stmt_prepare',
  'stmt_execute',
  'init_db',
  'field_list',
  'ping',
  'packet',
] as const;

const CLIENT_FLAGS =
  ClientFlags.PROTOCOL_41 |
  ClientFlags.SECURE_CONNECTION |
  ClientFlags.PLUGIN_AUTH |
  ClientFlags.LONG_PASSWORD;

const frame = (payload: Buffer, sequenceId: number): Buffer => {
  const header = Buffer.alloc(4);
  header.writeUIntLE(payload.length, 0, 3);
  header[3] = sequenceId;
  return Buffer.concat([header, payload]);
};

const handshakeResponse = (): Buffer => {
  const flags = Buffer.alloc(4);
  flags.writeUInt32LE(CLIENT_FLAGS >>> 0);
  return frame(
    Buffer.concat([
      flags,
      Buffer.alloc(4),
      Buffer.from([33]),
      Buffer.alloc(23),
      Buffer.from('attacker\0'),
      Buffer.from([20]),
      Buffer.alloc(20, 0x41),
      Buffer.from('mysql_native_password\0'),
    ]),
    1
  );
};

const comQuery = (sql: string): Buffer =>
  frame(Buffer.concat([Buffer.from([0x03]), Buffer.from(sql)]), 0);

const startServer = async (mode: AuthMode) => {
  const commands: string[] = [];
  const pendingReplies: AuthReply[] = [];
  let notifyAuthRequested: () => void = () => {};
  const authRequested = new Promise<void>((resolve) => {
    notifyAuthRequested = resolve;
  });

  const server = mysql.createServer((conn: Connection) => {
    conn.on('error', () => {});

    for (const event of COMMAND_EVENTS) {
      conn.on(event, () => {
        commands.push(event);
        if (event === 'query') conn.writeOk();
      });
    }

    conn.serverHandshake({
      protocolVersion: 10,
      serverVersion: '8.0.0-fixture',
      connectionId: 1,
      statusFlags: 2,
      characterSet: 33,
      capabilityFlags: 0xffffff ^ (ClientFlags.COMPRESS | ClientFlags.SSL),
      authCallback: (_params: unknown, reply: AuthReply) => {
        if (mode === 'sync-deny') {
          reply(null, {
            message: 'denied',
            code: Errors.ER_ACCESS_DENIED_ERROR,
          });
        } else if (mode === 'sync-approve') {
          reply(null);
        } else {
          pendingReplies.push(reply);
        }
        notifyAuthRequested();
      },
    });
  });

  await new Promise<void>((resolve) =>
    // @ts-expect-error: TODO: implement typings
    server.listen(0, '127.0.0.1', resolve)
  );
  // @ts-expect-error: internal access
  const { port } = server._server.address() as AddressInfo;

  return { server, port, commands, pendingReplies, authRequested };
};

type ServerPacket = { marker: number; errorCode?: number };

const parsePackets = (data: Buffer): ServerPacket[] => {
  const packets: ServerPacket[] = [];
  let offset = 0;
  while (offset + 4 <= data.length) {
    const length = data.readUIntLE(offset, 3);
    const payload = data.subarray(offset + 4, offset + 4 + length);
    const marker = payload[0];
    packets.push(
      marker === 0xff
        ? { marker, errorCode: payload.readUInt16LE(1) }
        : { marker }
    );
    offset += 4 + length;
  }
  return packets;
};

const rawClient = (port: number, afterGreeting: Buffer) => {
  const socket = net.connect(port, '127.0.0.1');
  const chunks: Buffer[] = [];
  let greeted = false;
  let notifyResponded: () => void = () => {};
  const responded = new Promise<void>((resolve) => {
    notifyResponded = resolve;
  });

  socket.on('data', (chunk: Buffer) => {
    if (!greeted) {
      greeted = true;
      socket.write(afterGreeting);
      return;
    }
    chunks.push(chunk);
    notifyResponded();
  });

  const closed = new Promise<ServerPacket[]>((resolve) => {
    socket.on('close', () => {
      notifyResponded();
      resolve(parsePackets(Buffer.concat(chunks)));
    });
  });
  socket.on('error', () => {});

  return { socket, responded, closed };
};

const pipelined = Buffer.concat([
  handshakeResponse(),
  comQuery('SELECT secret FROM vault'),
]);

await describe('ServerHandshake: commands pipelined before a slow denial', async () => {
  const { server, port, commands, pendingReplies, authRequested } =
    await startServer('deferred');
  const client = rawClient(port, pipelined);

  await authRequested;
  await client.responded;
  for (const reply of pendingReplies) {
    reply(null, { message: 'denied', code: Errors.ER_ACCESS_DENIED_ERROR });
  }
  const packets = await client.closed;

  it('should never run a command handler', () => {
    strict.deepEqual(commands, []);
  });

  it('should reject the connection without an OK packet', () => {
    strict.deepEqual(packets, [
      { marker: 0xff, errorCode: Errors.ER_NET_PACKETS_OUT_OF_ORDER },
    ]);
  });

  await new Promise((resolve) => server.close(resolve));
});

await describe('ServerHandshake: commands pipelined before a slow approval', async () => {
  const { server, port, commands, pendingReplies, authRequested } =
    await startServer('deferred');
  const client = rawClient(port, pipelined);

  await authRequested;
  await client.responded;
  for (const reply of pendingReplies) reply(null);
  client.socket.destroy();
  const packets = await client.closed;

  it('should never run a command handler', () => {
    strict.deepEqual(commands, []);
  });

  it('should not approve after the early command was rejected', () => {
    strict.deepEqual(packets, [
      { marker: 0xff, errorCode: Errors.ER_NET_PACKETS_OUT_OF_ORDER },
    ]);
  });

  await new Promise((resolve) => server.close(resolve));
});

await describe('ServerHandshake: slow denial without pipelining', async () => {
  const { server, port, commands, pendingReplies, authRequested } =
    await startServer('deferred');
  const client = rawClient(port, handshakeResponse());

  await authRequested;
  for (const reply of pendingReplies) {
    reply(null, { message: 'denied', code: Errors.ER_ACCESS_DENIED_ERROR });
  }
  const packets = await client.closed;

  it('should send the access denied error and close', () => {
    strict.deepEqual(packets, [
      { marker: 0xff, errorCode: Errors.ER_ACCESS_DENIED_ERROR },
    ]);
  });

  it('should never run a command handler', () => {
    strict.deepEqual(commands, []);
  });

  await new Promise((resolve) => server.close(resolve));
});

await describe('ServerHandshake: synchronous denial with a pipelined command', async () => {
  const { server, port, commands } = await startServer('sync-deny');
  const packets = await rawClient(port, pipelined).closed;

  it('should never run a command handler', () => {
    strict.deepEqual(commands, []);
  });

  it('should only send the access denied error', () => {
    strict.deepEqual(packets, [
      { marker: 0xff, errorCode: Errors.ER_ACCESS_DENIED_ERROR },
    ]);
  });

  await new Promise((resolve) => server.close(resolve));
});

await describe('ServerHandshake: approved clients still reach command handlers', async () => {
  for (const mode of ['sync-approve', 'deferred'] as const) {
    const { server, port, commands, pendingReplies, authRequested } =
      await startServer(mode);
    const connection = mysql
      .createConnection({
        host: '127.0.0.1',
        port,
        user: 'user',
        password: 'password',
      })
      .promise();

    const connected = connection.connect();
    await authRequested;
    for (const reply of pendingReplies) reply(null);
    await connected;
    await connection.query('SELECT 1');

    it(`should dispatch the query after approval (${mode})`, () => {
      strict.ok(commands.includes('query'));
    });

    await connection.end();
    await new Promise((resolve) => server.close(resolve));
  }
});
