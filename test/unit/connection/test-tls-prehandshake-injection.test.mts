import type { AddressInfo } from 'node:net';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';
import { assert, describe, it, skip } from 'poku';
import mysql from '../../../index.js';
import ClientConstants from '../../../lib/constants/client.js';
import Packets from '../../../lib/packets/index.js';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const certs = path.join(__dirname, '../../fixtures/ssl/chain');
const ca = fs.readFileSync(path.join(certs, 'ca.pem'));
const key = fs.readFileSync(path.join(certs, 'server-key.pem'));
const cert = fs.readFileSync(path.join(certs, 'server-cert.pem'));

// A server that offers the SSL capability but never performs TLS: it keeps
// speaking plaintext MySQL. This is the shape a man-in-the-middle or rogue
// server takes when exploiting the pre-handshake trust gap.
const SSL_CAPABILITIES =
  ClientConstants.PROTOCOL_41 |
  ClientConstants.SSL |
  ClientConstants.SECURE_CONNECTION |
  ClientConstants.PLUGIN_AUTH |
  ClientConstants.LONG_PASSWORD;

function greeting(): Buffer {
  // @ts-expect-error: internal access
  const packet = new Packets.Handshake({
    protocolVersion: 10,
    serverVersion: '8.0.0-fixture',
    connectionId: 1,
    authPluginData1: Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]),
    authPluginData2: Buffer.from([
      9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
    ]),
    capabilityFlags: SSL_CAPABILITIES,
    characterSet: 33,
    statusFlags: 2,
    authPluginName: 'mysql_native_password',
  }).toPacket(0);
  packet.writeHeader(0); // stamp the length/seq the connection normally writes
  return packet.buffer.slice(0, packet.end);
}

function frame(payload: Buffer, sequenceId: number): Buffer {
  const header = Buffer.alloc(4);
  header.writeUIntLE(payload.length, 0, 3);
  header[3] = sequenceId;
  return Buffer.concat([header, payload]);
}

function lenEncStr(value: string): Buffer {
  const bytes = Buffer.from(value, 'utf8'); // fixture values are short (< 251)
  return Buffer.concat([Buffer.from([bytes.length]), bytes]);
}

function okPacket(sequenceId: number): Buffer {
  return frame(
    Buffer.from([0x00, 0x00, 0x00, 0x02, 0x00, 0x00, 0x00]),
    sequenceId
  );
}

function eofPacket(sequenceId: number): Buffer {
  return frame(Buffer.from([0xfe, 0x00, 0x00, 0x02, 0x00]), sequenceId);
}

// one column named "col", no DEPRECATE_EOF, so the stream carries EOF packets
function resultSet(value: string, firstSequenceId: number): Buffer {
  const columnDefinition = Buffer.concat([
    lenEncStr('def'),
    lenEncStr(''),
    lenEncStr(''),
    lenEncStr(''),
    lenEncStr('col'),
    lenEncStr(''),
    Buffer.from([0x0c]), // next-length
    Buffer.from([0x21, 0x00]), // charset
    Buffer.from([0xff, 0xff, 0xff, 0x00]), // column length
    Buffer.from([0xfd]), // type VAR_STRING
    Buffer.from([0x00, 0x00]), // flags
    Buffer.from([0x00]), // decimals
    Buffer.from([0x00, 0x00]), // filler
  ]);
  return Buffer.concat([
    frame(Buffer.from([0x01]), firstSequenceId), // column count
    frame(columnDefinition, firstSequenceId + 1),
    eofPacket(firstSequenceId + 2),
    frame(lenEncStr(value), firstSequenceId + 3),
    eofPacket(firstSequenceId + 4),
  ]);
}

// Server-side sockets outlive server.close(); destroy them so the test process
// can exit once the assertions have run.
const serverSockets: net.Socket[] = [];

const listen = (server: net.Server): Promise<number> =>
  new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () =>
      resolve((server.address() as AddressInfo).port)
    );
  });

const hasInjectedValue = (rows: unknown, value: string): boolean =>
  Array.isArray(rows) &&
  rows.some(
    (row) =>
      row !== null &&
      typeof row === 'object' &&
      Object.values(row).includes(value)
  );

await describe('a forged result injected before the TLS handshake', async () => {
  // Greeting, a forged OK that completes the handshake, and a forged result
  // set, all in a single plaintext write before any TLS handshake.
  const hostile = net.createServer((socket) => {
    serverSockets.push(socket);
    socket.on('error', () => {});
    socket.write(
      Buffer.concat([greeting(), okPacket(2), resultSet('INJECTED-ROW', 1)])
    );
  });
  const port = await listen(hostile);

  const pool = mysql.createPool({
    host: '127.0.0.1',
    port,
    user: 'u',
    password: 'p',
    ssl: { ca, rejectUnauthorized: true, verifyIdentity: false },
    connectTimeout: 3000,
  });

  let rows: unknown;
  let errorCode: string | undefined;
  try {
    [rows] = await pool.promise().query('SELECT 1');
  } catch (error) {
    errorCode = (error as NodeJS.ErrnoException).code;
  }

  it('is never surfaced to the caller', () => {
    assert.strictEqual(
      hasInjectedValue(rows, 'INJECTED-ROW'),
      false,
      'the query must not return the attacker-chosen row'
    );
  });

  it('fails the query as a protocol error', () => {
    assert.strictEqual(errorCode, 'HANDSHAKE_INSECURE_DATA');
  });

  await pool.promise().end();
  hostile.close();
});

// Plaintext greeting, then an honest upgrade to TLS, then the auth OK and the
// query result delivered over the encrypted channel. Whatever is passed as
// `plaintextAfterGreeting` rides in the greeting's segment, as an on-path
// attacker relaying a genuine server would append it.
const createTlsServer = (
  plaintextAfterGreeting: Buffer,
  queriesReceived: string[]
): net.Server =>
  net.createServer((socket) => {
    serverSockets.push(socket);
    socket.on('error', () => {});
    socket.write(Buffer.concat([greeting(), plaintextAfterGreeting]));

    // Read exactly the plaintext SSLRequest in paused mode, leaving the TLS
    // ClientHello buffered on the socket for the TLSSocket to consume.
    const upgradeAfterSslRequest = () => {
      const header = socket.read(4);
      if (!header) return socket.once('readable', upgradeAfterSslRequest);
      const body = socket.read(header.readUIntLE(0, 3));
      if (!body) {
        socket.unshift(header);
        return socket.once('readable', upgradeAfterSslRequest);
      }

      const secure = new tls.TLSSocket(socket, {
        isServer: true,
        secureContext: tls.createSecureContext({ key, cert }),
      });
      serverSockets.push(secure);
      secure.on('error', () => {});

      let packetsAfterTls = 0;
      let encrypted = Buffer.alloc(0);
      secure.on('data', (chunk: Buffer) => {
        encrypted = Buffer.concat([encrypted, chunk]);
        while (encrypted.length >= 4) {
          const end = 4 + encrypted.readUIntLE(0, 3);
          if (encrypted.length < end) break;
          const sequenceId = encrypted[3];
          const payload = encrypted.slice(4, end);
          encrypted = encrypted.slice(end);
          packetsAfterTls += 1;
          if (packetsAfterTls === 1) {
            secure.write(okPacket(sequenceId + 1)); // auth OK
          } else if (packetsAfterTls === 2) {
            queriesReceived.push(payload.slice(1).toString());
            secure.write(resultSet('GENUINE-ROW', sequenceId + 1)); // query reply
          }
        }
      });
    };
    socket.once('readable', upgradeAfterSslRequest);
  });

// An OK packet whose header claims the genuine auth OK (4 + 7 bytes) as the
// rest of its payload, so the bytes sent in plaintext are never a whole packet.
function truncatedOkPacket(): Buffer {
  const forgedPayload = Buffer.from([0x00, 0x00, 0x00, 0x02, 0x02, 0x00, 0x00]);
  const header = Buffer.alloc(4);
  header.writeUIntLE(forgedPayload.length + okPacket(0).length, 0, 3);
  header[3] = 2;
  return Buffer.concat([header, forgedPayload]);
}

await describe('a partial packet injected before the TLS handshake', async () => {
  const queriesReceived: string[] = [];
  const relayed = createTlsServer(truncatedOkPacket(), queriesReceived);
  const port = await listen(relayed);

  const pool = mysql.createPool({
    host: '127.0.0.1',
    port,
    user: 'u',
    password: 'p',
    ssl: { ca, rejectUnauthorized: true, verifyIdentity: false },
    connectTimeout: 3000,
  });

  let errorCode: string | undefined;
  try {
    await pool.promise().query('SELECT ?', ["\\' OR 1=1 -- "]);
  } catch (error) {
    errorCode = (error as NodeJS.ErrnoException).code;
  }

  it('is never completed with decrypted bytes', () => {
    assert.strictEqual(errorCode, 'HANDSHAKE_INSECURE_DATA');
  });

  it('never lets a query reach the server', () => {
    assert.deepStrictEqual(queriesReceived, []);
  });

  await pool.promise().end();
  relayed.close();
});

await describe('a genuine TLS handshake', async () => {
  const queriesReceived: string[] = [];
  const honest = createTlsServer(Buffer.alloc(0), queriesReceived);
  const port = await listen(honest);

  const pool = mysql.createPool({
    host: '127.0.0.1',
    port,
    user: 'u',
    password: 'p',
    ssl: { ca, rejectUnauthorized: true, verifyIdentity: false },
    connectTimeout: 3000,
  });

  let rows: unknown;
  let caughtError: string | undefined;
  try {
    [rows] = await pool.promise().query('SELECT 1');
  } catch (error) {
    caughtError = (error as NodeJS.ErrnoException).message;
  }

  it('completes and returns the genuine result', () => {
    assert.strictEqual(caughtError, undefined);
    assert.strictEqual(hasInjectedValue(rows, 'GENUINE-ROW'), true);
  });

  it('delivers the query to the server', () => {
    assert.deepStrictEqual(queriesReceived, ['SELECT 1']);
  });

  await pool.promise().end();
  honest.close();
});

for (const socket of serverSockets) {
  socket.destroy();
}
