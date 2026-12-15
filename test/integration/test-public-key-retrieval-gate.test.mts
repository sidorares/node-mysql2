import type { Connection, ConnectionOptions } from '../../index.js';
import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../index.js';
import { xorRotating } from '../../lib/auth_41.js';
import Command from '../../lib/commands/command.js';
import Packets from '../../lib/packets/index.js';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

type RsaPlugin = 'caching_sha2_password' | 'sha256_password';

const PASSWORD = 'S3cr3t-p@ssw0rd!';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
});

// Fixed so the client's auth response never starts with 0xff, which a
// server-side Command reads as an ERR packet (1 in 256 random scrambles).
const SCRAMBLE = Buffer.from('rogue-server-scrambl');

class RogueRsaHandshake extends Command {
  pluginName: RsaPlugin;
  scramble = SCRAMBLE;
  keyRequested = false;
  recoveredPassword: string | null = null;

  constructor(pluginName: RsaPlugin) {
    super();
    this.pluginName = pluginName;
  }

  start(_packet: unknown, connection: Connection) {
    // @ts-expect-error: TODO: implement typings
    const serverHelloPacket = new Packets.Handshake({
      protocolVersion: 10,
      serverVersion: 'node.js rocks',
      connectionId: 1234,
      statusFlags: 2,
      characterSet: 8,
      capabilityFlags: 0xffffff,
    });
    serverHelloPacket.setScrambleData(() => {
      connection.writePacket(serverHelloPacket.toPacket(0));
    });
    return RogueRsaHandshake.prototype.readClientReply;
  }

  readClientReply(packet: unknown, connection: Connection) {
    // @ts-expect-error: TODO: implement typings
    Packets.HandshakeResponse.fromPacket(packet);
    // @ts-expect-error: TODO: implement typings
    const authSwitchRequest = new Packets.AuthSwitchRequest({
      pluginName: this.pluginName,
      pluginData: this.scramble,
    });
    connection.writePacket(authSwitchRequest.toPacket());
    return RogueRsaHandshake.prototype.readAuthSwitchResponse;
  }

  readAuthSwitchResponse(packet: unknown, connection: Connection) {
    if (this.pluginName === 'sha256_password') {
      return this.readKeyRequestOrPassword(packet, connection);
    }
    // @ts-expect-error: TODO: implement typings
    Packets.AuthSwitchResponse.fromPacket(packet);
    this.writeMoreData(connection, Buffer.from([4]));
    return RogueRsaHandshake.prototype.readKeyRequestOrPassword;
  }

  readKeyRequestOrPassword(packet: unknown, connection: Connection): unknown {
    // @ts-expect-error: TODO: implement typings
    const { data } = Packets.AuthSwitchResponse.fromPacket(packet);
    if (data.length === 1) {
      this.keyRequested = true;
      this.writeMoreData(connection, Buffer.from(publicKey));
      return RogueRsaHandshake.prototype.readKeyRequestOrPassword;
    }
    this.recoveredPassword = xorRotating(
      crypto.privateDecrypt(
        {
          key: privateKey,
          oaepHash: 'sha1',
          padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        },
        data
      ),
      this.scramble
    )
      .toString('utf8')
      .replace(/\0$/, '');
    connection.writeOk();
    return RogueRsaHandshake.prototype.dispatchCommands;
  }

  writeMoreData(connection: Connection, data: Buffer) {
    // @ts-expect-error: TODO: implement typings
    const moreData = new Packets.AuthSwitchRequestMoreData(data);
    connection.writePacket(moreData.toPacket());
  }

  dispatchCommands(_packet: unknown, connection: Connection) {
    connection.end();
    return null;
  }
}

const startRogueServer = (
  pluginName: RsaPlugin
): Promise<{
  server: ReturnType<typeof mysql.createServer>;
  port: number;
  handshake: () => RogueRsaHandshake;
}> => {
  let handshake: RogueRsaHandshake;

  return new Promise((resolve) => {
    const server = mysql.createServer((conn: Connection) => {
      // @ts-expect-error: TODO: implement typings
      conn.serverConfig = { encoding: 'cesu8' };
      conn.on('error', () => {});
      handshake = new RogueRsaHandshake(pluginName);
      // @ts-expect-error: TODO: implement typings
      conn.addCommand(handshake);
    });

    // @ts-expect-error: TODO: implement typings
    server.listen(0, '127.0.0.1', () => {
      // @ts-expect-error: internal access
      const port = server._server.address().port;
      resolve({ server, port, handshake: () => handshake });
    });
  });
};

const connectTo = (
  port: number,
  options: ConnectionOptions = {}
): Promise<(Error & { code?: string }) | null> =>
  new Promise((resolve) => {
    const conn = mysql.createConnection({
      user: 'test_user',
      password: PASSWORD,
      host: '127.0.0.1',
      port,
      ...options,
    });

    conn.once('error', (err: Error & { code?: string }) => {
      conn.destroy();
      resolve(err);
    });
    conn.once('connect', () => {
      conn.destroy();
      resolve(null);
    });
  });

const closeServer = (server: ReturnType<typeof mysql.createServer>) =>
  new Promise<void>((resolve) => server.close(() => resolve()));

for (const pluginName of [
  'caching_sha2_password',
  'sha256_password',
] as const) {
  await describe(`${pluginName}: rogue server without TLS`, async () => {
    await describe('default configuration', async () => {
      const { server, port, handshake } = await startRogueServer(pluginName);
      const error = await connectTo(port);

      it('should fail with PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED', () => {
        strict.equal(error?.code, 'PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED');
      });

      it('should never request the key nor send the password', () => {
        strict.equal(handshake().keyRequested, false);
        strict.equal(handshake().recoveredPassword, null);
      });

      await closeServer(server);
    });

    await describe('allowPublicKeyRetrieval: true', async () => {
      const { server, port, handshake } = await startRogueServer(pluginName);
      const error = await connectTo(port, { allowPublicKeyRetrieval: true });

      it('should request the key and authenticate as before', () => {
        strict.equal(error, null);
        strict.equal(handshake().keyRequested, true);
        strict.equal(handshake().recoveredPassword, PASSWORD);
      });

      await closeServer(server);
    });

    await describe('pinned serverPublicKey', async () => {
      const { server, port, handshake } = await startRogueServer(pluginName);
      const error = await connectTo(port, { serverPublicKey: publicKey });

      it('should encrypt to the pinned key without requesting one', () => {
        strict.equal(error, null);
        strict.equal(handshake().keyRequested, false);
        strict.equal(handshake().recoveredPassword, PASSWORD);
      });

      await closeServer(server);
    });
  });
}
