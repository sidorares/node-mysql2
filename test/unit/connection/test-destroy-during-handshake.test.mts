import type { AddressInfo, Socket } from 'node:net';
import type { Connection } from '../../../index.js';
import { EventEmitter } from 'node:events';
import net from 'node:net';
import process from 'node:process';
import { describe, it, strict } from 'poku';
import mysql from '../../../index.js';
import { createServer } from '../../common.test.mjs';

const message = 'The connection was destroyed before the handshake completed';

const connectTo = (port: number) =>
  mysql.createConnection({ host: '127.0.0.1', port, user: 'test_user' });

const streamOf = (connection: Connection): Socket =>
  // @ts-expect-error: internal access
  connection.stream;

const errorOf = (pending: Promise<unknown>): Promise<Error | null> =>
  pending.then(
    () => null,
    (error: Error) => error
  );

let onServerConnection: (connection: Connection) => void = () => {};

const server = await new Promise<ReturnType<typeof createServer>>((resolve) => {
  const mysqlServer = createServer(
    () => resolve(mysqlServer),
    (connection) => onServerConnection(connection)
  );
});
// @ts-expect-error: internal access
const port: number = server._port;

await describe('destroy() before the server greeting is answered', async () => {
  const unhandled: Error[] = [];
  const onUnhandled = (error: Error) => unhandled.push(error);
  process.prependListener('uncaughtException', onUnhandled);

  // Without an 'error' listener, an error emitted by the connection is unhandled.
  const connection = connectTo(port);
  const closed = new Promise<void>((resolve) => {
    streamOf(connection).once('close', () => resolve());
  });
  connection.destroy();
  await closed;

  process.off('uncaughtException', onUnhandled);

  it('should not raise an unhandled error', () => {
    strict.deepEqual(unhandled, []);
  });
});

await describe('destroy() with callers waiting for the handshake', async () => {
  const queried = connectTo(port);
  const query = errorOf(queried.promise().query('SELECT 1'));
  queried.destroy();

  const connecting = connectTo(port);
  const connect = errorOf(connecting.promise().connect());
  connecting.destroy();

  const [queryError, connectError] = await Promise.all([query, connect]);

  it('should reject a queued query', () => {
    strict.equal(queryError?.message, message);
  });

  it('should reject a pending connect()', () => {
    strict.equal(connectError?.message, message);
  });
});

await describe('destroy() while the server stays silent', async () => {
  const sockets = new Set<Socket>();
  const silentServer = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('error', () => {});
  });
  await new Promise<void>((resolve) => {
    silentServer.listen(0, '127.0.0.1', () => resolve());
  });

  const connection = connectTo((silentServer.address() as AddressInfo).port);
  connection.destroy();
  const { destroyed } = streamOf(connection);

  streamOf(connection).destroy();
  sockets.forEach((socket) => socket.destroy());
  silentServer.close();

  it('should not wait for the server to close the socket', () => {
    strict.equal(destroyed, true);
  });
});

await describe('destroy() with a custom stream that only implements end()', async () => {
  const stream = Object.assign(new EventEmitter(), { end: () => {} });
  const connection = mysql.createConnection({ stream });

  it('should not throw', () => {
    strict.doesNotThrow(() => connection.destroy());
  });
});

await describe('destroy() in the connect() callback', async () => {
  const connection = connectTo(port);
  const errors: Error[] = [];
  connection.on('error', (error) => errors.push(error));

  await new Promise<void>((resolve) => {
    streamOf(connection).once('close', () => resolve());
    connection.connect(() => connection.destroy());
  });

  it('should not report the finished handshake as interrupted', () => {
    strict.deepEqual(errors, []);
  });
});

await describe('destroy() after the handshake', async () => {
  onServerConnection = (serverConnection) => {
    serverConnection.on('query', () => {
      connection.destroy();
      serverConnection.writeOk();
    });
  };
  const connection = connectTo(port);
  const error = await errorOf(connection.promise().query('SELECT 1'));

  it('should still deliver the result of a running query', () => {
    strict.equal(error, null);
  });
});

await new Promise<void>((resolve) => {
  // @ts-expect-error: internal access
  server._server.close(() => resolve());
});
