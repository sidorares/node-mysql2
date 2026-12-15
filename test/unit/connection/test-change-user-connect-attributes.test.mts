import type { Connection } from '../../../index.js';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import ClientFlags from '../../../lib/constants/client.js';
import CommandCode from '../../../lib/constants/commands.js';
import Packet from '../../../lib/packets/packet.js';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

type Attributes = Record<string, string>;

const readChangeUserAttributes = (packet: Packet): Attributes | undefined => {
  packet.skip(1);
  packet.readNullTerminatedString('utf8');
  packet.skip(packet.readInt8());
  packet.readNullTerminatedString('utf8');
  packet.readInt16();
  packet.readNullTerminatedString('latin1');
  if (!packet.haveMoreData()) {
    return undefined;
  }
  const end = packet.readLengthCodedNumber() + packet.offset;
  const attributes: Attributes = {};
  while (packet.offset < end) {
    attributes[packet.readLengthCodedString('utf8')] =
      packet.readLengthCodedString('utf8');
  }
  return attributes;
};

const changeUserAgainst = async () => {
  let handshakeAttributes: Attributes | undefined;
  let changeUserAttributes: Attributes | undefined;
  const server = mysql.createServer((conn: Connection) => {
    conn.on('error', () => {});
    conn.serverHandshake({
      protocolVersion: 10,
      serverVersion: '8.0.0-change-user-test',
      connectionId: 1,
      statusFlags: 2,
      characterSet: 255,
      capabilityFlags: 0xffffff ^ (ClientFlags.COMPRESS | ClientFlags.SSL),
    });
    conn.on(
      'packet',
      (packet: Packet, _knownCommand: boolean, commandCode: number) => {
        if (commandCode !== CommandCode.CHANGE_USER) {
          return;
        }
        // @ts-expect-error: internal access
        handshakeAttributes = conn.clientHelloReply.connectAttributes;
        changeUserAttributes = readChangeUserAttributes(packet);
        conn.writeOk();
      }
    );
  });
  const port = await new Promise<number>((resolve) => {
    // @ts-expect-error: TODO: implement typings
    server.listen(0, '127.0.0.1', () => {
      // @ts-expect-error: internal access
      resolve(server._server.address().port);
    });
  });

  const connection = mysql
    .createConnection({
      host: '127.0.0.1',
      port,
      user: 'root',
      connectAttributes: { app: 'change-user-test' },
    })
    .promise();
  await connection.changeUser({});
  await connection.end();
  // @ts-expect-error: TODO: implement typings
  server.close();

  return { handshakeAttributes, changeUserAttributes };
};

await describe('COM_CHANGE_USER connection attributes', async () => {
  const { handshakeAttributes, changeUserAttributes } =
    await changeUserAgainst();

  it('sends the same attributes as the handshake', () => {
    strict.equal(handshakeAttributes?.app, 'change-user-test');
    strict.equal(handshakeAttributes?._client_name, 'Node-MySQL-2');
    strict.deepEqual(changeUserAttributes, handshakeAttributes);
  });
});
