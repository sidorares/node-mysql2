import type { TLSSocket } from 'node:tls';
import type { SslOptions } from '../../../index.js';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';
import { describe, it, strict } from 'poku';
import BaseConnection from '../../../lib/base/connection.js';
import ConnectionConfig from '../../../lib/connection_config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const certs = path.join(__dirname, '../../fixtures/ssl/chain');
const ca = fs.readFileSync(path.join(certs, 'ca.pem'), 'utf8');
const key = fs.readFileSync(path.join(certs, 'server-key.pem'));
const cert = fs.readFileSync(path.join(certs, 'server-cert.pem'));

const CERT_HOST = 'resumption.test';
const ALTNAME_INVALID = 'ERR_TLS_CERT_ALTNAME_INVALID';

const sockets: TLSSocket[] = [];

const upgrade = async (
  port: number,
  host: string,
  ssl: SslOptions
): Promise<NodeJS.ErrnoException | undefined> => {
  const stream = net.connect(port, '127.0.0.1');
  await once(stream, 'connect');

  const config = new ConnectionConfig({
    host,
    port,
    ssl,
    stream,
    isServer: true,
    connectTimeout: 0,
  });
  const connection = new BaseConnection({ config });
  connection.on('error', () => {});

  const secure = new Promise<NodeJS.ErrnoException | undefined>((resolve) => {
    connection.startTLS(resolve);
  });
  sockets.push(connection.stream);

  return secure;
};

await describe('TLS server identity', async () => {
  const server = tls.createServer({ key, cert });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port =
    typeof address === 'object' && address !== null ? address.port : 0;

  await it('should accept a certificate issued for the host', async () => {
    const error = await upgrade(port, CERT_HOST, { ca });

    strict.equal(error, undefined);
  });

  await it('should reject a certificate issued for another host name by default', async () => {
    const error = await upgrade(port, 'localhost', { ca });

    strict.equal(error?.code, ALTNAME_INVALID);
  });

  await it('should reject a certificate that does not list the IP address by default', async () => {
    const error = await upgrade(port, '127.0.0.1', { ca });

    strict.equal(error?.code, ALTNAME_INVALID);
  });

  await it('should accept a certificate for another host when verifyIdentity is false', async () => {
    const error = await upgrade(port, 'localhost', {
      ca,
      verifyIdentity: false,
    });

    strict.equal(error, undefined);
  });

  await it('should still reject an untrusted chain when verifyIdentity is false', async () => {
    const error = await upgrade(port, CERT_HOST, { verifyIdentity: false });

    strict.notEqual(error, undefined);
  });

  server.close();
});

for (const socket of sockets) {
  socket.destroy();
}
