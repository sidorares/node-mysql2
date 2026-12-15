import type { Socket } from 'node:net';
import { Buffer } from 'node:buffer';
import { createServer } from 'node:net';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import Charsets from '../../../lib/constants/charsets.js';
import ClientFlags from '../../../lib/constants/client.js';
import Handshake from '../../../lib/packets/handshake.js';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

const COM_QUERY = 0x03;
const SERVER_STATUS_AUTOCOMMIT = 0x0002;
const UNDEFINED_BIND_MESSAGE = 'Bind parameters must not contain undefined';

const frame = (payload: Buffer, sequenceId: number): Buffer => {
  const header = Buffer.alloc(4);
  header.writeUIntLE(payload.length, 0, 3);
  header[3] = sequenceId;
  return Buffer.concat([header, payload]);
};

const okPacket = (sequenceId: number): Buffer => {
  const payload = Buffer.alloc(7);
  payload.writeUInt16LE(SERVER_STATUS_AUTOCOMMIT, 3);
  return frame(payload, sequenceId);
};

const greeting = (): Buffer => {
  const handshake = new Handshake({
    protocolVersion: 10,
    serverVersion: '8.0.23-query-attributes-test',
    connectionId: 1,
    statusFlags: SERVER_STATUS_AUTOCOMMIT,
    characterSet: Charsets.UTF8MB4_GENERAL_CI,
    capabilityFlags:
      (0xffffff ^ (ClientFlags.COMPRESS | ClientFlags.SSL)) |
      ClientFlags.CLIENT_QUERY_ATTRIBUTES,
    authPluginData1: Buffer.from('12345678'),
    authPluginData2: Buffer.from('901234567890'),
  });
  const packet = handshake.toPacket(0);
  packet.writeHeader(0);
  return packet.buffer;
};

const startServer = async () => {
  const queries: string[] = [];
  const sockets: Socket[] = [];
  const server = createServer((socket) => {
    sockets.push(socket);
    socket.on('error', () => {});
    let authenticated = false;
    let pending = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= 4) {
        const end = 4 + pending.readUIntLE(0, 3);
        if (pending.length < end) return;
        const payload = pending.subarray(4, end);
        pending = pending.subarray(end);
        if (!authenticated) {
          authenticated = true;
          socket.write(okPacket(2));
        } else if (payload[0] === COM_QUERY) {
          queries.push(payload.subarray(3).toString('utf8'));
          socket.write(okPacket(1));
        } else {
          socket.end();
        }
      }
    });
    socket.write(greeting());
  });

  const port = await new Promise<number>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(typeof address === 'object' && address ? address.port : 0);
    });
  });

  const close = () => {
    for (const socket of sockets) socket.destroy();
    server.close();
  };

  return { port, queries, close };
};

const unencodableAttributes = (value: unknown) => {
  const attributes: Record<string, string> = {};
  Reflect.set(attributes, 'a', value);
  return attributes;
};

const isUndefinedBindError = (error: unknown) =>
  error instanceof TypeError && error.message === UNDEFINED_BIND_MESSAGE;

await describe('A query whose attributes fail to encode (promise)', async () => {
  const server = await startServer();
  const connection = mysql
    .createConnection({ host: '127.0.0.1', port: server.port })
    .promise();
  await connection.connect();

  const failure = await connection
    .query({
      sql: 'SELECT "unsent"',
      attributes: unencodableAttributes(undefined),
    })
    .then(
      () => null,
      (error: unknown) => error
    );
  const next = await connection.query({ sql: 'SELECT "next"' }).then(
    () => null,
    (error: unknown) => error
  );

  it('rejects that query with the encoding error', () => {
    strict.equal(isUndefinedBindError(failure), true);
  });

  it('keeps the connection usable for the next query', () => {
    strict.equal(next, null);
    strict.deepEqual(server.queries, ['SELECT "next"']);
  });

  connection.destroy();
  server.close();
});

await describe('A query whose attributes fail to encode (callback)', async () => {
  const server = await startServer();
  const connection = mysql.createConnection({
    host: '127.0.0.1',
    port: server.port,
  });
  const fatalErrors: unknown[] = [];
  connection.on('error', (error) => fatalErrors.push(error));

  const cyclic: Record<string, unknown> = {};
  cyclic.self = cyclic;

  let failed: ReturnType<typeof connection.query> | undefined;
  const failure = await new Promise<unknown>((resolve) => {
    failed = connection.query(
      {
        sql: 'SELECT "unsent"',
        attributes: unencodableAttributes(cyclic),
        timeout: 60000,
      },
      (error) => resolve(error)
    );
  });
  const next = await new Promise<unknown>((resolve) =>
    connection.query({ sql: 'SELECT "next"' }, (error) => resolve(error))
  );

  it('fails that query with the encoding error', () => {
    strict.equal(failure instanceof TypeError, true);
  });

  it('never arms the query timeout', () => {
    // @ts-expect-error: internal access
    strict.equal(failed?.queryTimeout, null);
  });

  it('keeps the connection usable for the next query', () => {
    strict.equal(next, null);
    strict.deepEqual(server.queries, ['SELECT "next"']);
    strict.deepEqual(fatalErrors, []);
  });

  connection.destroy();
  server.close();
});

await describe('A query whose attributes fail to encode (error event)', async () => {
  const server = await startServer();
  const connection = mysql.createConnection({
    host: '127.0.0.1',
    port: server.port,
  });

  const failure = await new Promise<unknown>((resolve) => {
    connection
      .query({
        sql: 'SELECT "unsent"',
        attributes: unencodableAttributes(undefined),
      })
      .on('error', resolve);
  });
  const next = await new Promise<unknown>((resolve) =>
    connection.query({ sql: 'SELECT "next"' }, (error) => resolve(error))
  );

  it('emits the encoding error on that query', () => {
    strict.equal(isUndefinedBindError(failure), true);
  });

  it('keeps the connection usable for the next query', () => {
    strict.equal(next, null);
    strict.deepEqual(server.queries, ['SELECT "next"']);
  });

  connection.destroy();
  server.close();
});
