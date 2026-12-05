import { Buffer } from 'node:buffer';
import { createServer } from 'node:net';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import ConnectionConfig from '../../../lib/connection_config.js';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

const MAX_PACKET_LENGTH = 0xffffff;

const unterminatedFragment = (): Buffer => {
  const packet = Buffer.alloc(4 + MAX_PACKET_LENGTH);
  packet.writeUIntLE(MAX_PACKET_LENGTH, 0, 3);
  return packet;
};

describe('maxAllowedPacket option validation', () => {
  it('rejects values that are not positive integers', () => {
    for (const maxAllowedPacket of [0, -1, 1.5, Number.NaN, '1024']) {
      strict.throws(
        () => new ConnectionConfig({ maxAllowedPacket }),
        /maxAllowedPacket must be a positive integer/
      );
    }
  });

  it('keeps a valid value', () => {
    strict.equal(
      new ConnectionConfig({ maxAllowedPacket: 4096 }).maxAllowedPacket,
      4096
    );
  });
});

await describe('Server packet larger than maxAllowedPacket', async () => {
  const server = createServer((socket) => {
    socket.on('error', () => {});
    socket.write(unterminatedFragment());
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();

  if (address === null || typeof address === 'string') {
    throw new Error('server has no bound address');
  }

  const connection = mysql.createConnection({
    host: '127.0.0.1',
    port: address.port,
    maxAllowedPacket: 1024,
  });

  const failure = await new Promise<{
    code?: string;
    errno?: number;
    fatal?: boolean;
  }>((resolve, reject) => {
    connection.once('connect', () =>
      reject(new Error('connect must never fire'))
    );
    connection.on('error', (err) => resolve(err));
  });

  it('fails the connection with a fatal error', () => {
    strict.equal(failure.code, 'ER_NET_PACKET_TOO_LARGE');
    strict.equal(failure.errno, 1153);
    strict.equal(failure.fatal, true);
  });

  connection.destroy();
  server.close();
});
