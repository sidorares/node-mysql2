import type { AuthPlugin, Connection } from '../../../index.js';
import { Buffer } from 'node:buffer';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import Command from '../../../lib/commands/command.js';
import Packets from '../../../lib/packets/index.js';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

type Refuse = (connection: Connection) => void;

const refuse: Refuse = (connection) =>
  connection.writeError({ code: 1045, message: 'Access denied' });

class RefusingServer extends Command {
  afterAuthSwitch: Refuse;

  constructor(afterAuthSwitch: Refuse) {
    super();
    this.afterAuthSwitch = afterAuthSwitch;
  }

  start(_packet: unknown, connection: Connection) {
    // @ts-expect-error: TODO: implement typings
    const serverHello = new Packets.Handshake({
      serverVersion: 'node.js rocks',
      capabilityFlags: 0xdfffffff,
    });
    serverHello.setScrambleData(() => {
      connection.writePacket(serverHello.toPacket(0));
    });
    return RefusingServer.prototype.acceptConnection;
  }

  acceptConnection(_packet: unknown, connection: Connection) {
    connection.writeOk();
    return RefusingServer.prototype.switchPlugin;
  }

  switchPlugin(_packet: unknown, connection: Connection) {
    // @ts-expect-error: TODO: implement typings
    const request = new Packets.AuthSwitchRequest({
      pluginName: 'rejecting_plugin',
      pluginData: Buffer.alloc(0),
    });
    connection.writePacket(request.toPacket());
    this.afterAuthSwitch(connection);
    return RefusingServer.prototype.ignore;
  }

  ignore() {
    return RefusingServer.prototype.ignore;
  }
}

const scenarios: { name: string; code: string; refuseLater: boolean }[] = [
  {
    name: 'the plugin rejects before the server refuses',
    code: 'AUTH_SWITCH_PLUGIN_ERROR',
    refuseLater: true,
  },
  {
    name: 'the server refuses before the plugin rejects',
    code: 'ER_ACCESS_DENIED_ERROR',
    refuseLater: false,
  },
];

for (const { name, code, refuseLater } of scenarios) {
  await describe(`changeUser() without a callback when ${name}`, async () => {
    const server = mysql.createServer((connection: Connection) => {
      connection.on('error', () => {});
      // @ts-expect-error: TODO: implement typings
      connection.serverConfig = { encoding: 'cesu8' };
      // @ts-expect-error: internal access
      const { stream } = connection;
      stream.allowHalfOpen = true;
      stream.once('end', () => {
        if (refuseLater) refuse(connection);
        stream.end();
      });
      // @ts-expect-error: TODO: implement typings
      connection.addCommand(
        new RefusingServer(refuseLater ? () => {} : refuse)
      );
    });
    const port = await new Promise<number>((resolve) => {
      // @ts-expect-error: TODO: implement typings
      server.listen(0, () => resolve(server._server.address().port));
    });
    const rejectingPlugin: AuthPlugin = () => async () => {
      if (!refuseLater) await refused;
      throw new Error('Token expired');
    };
    const connection = mysql.createConnection({
      port,
      authPlugins: { rejecting_plugin: rejectingPlugin },
    });
    const refused = new Promise<void>((resolve) => {
      connection.once('error', () => resolve());
    });
    const codes: string[] = [];
    connection.on('error', (error) => codes.push(error.code));

    await it('emits one error on the connection', async () => {
      const closed = new Promise<void>((resolve) => {
        // @ts-expect-error: internal access
        connection.stream.once('close', resolve);
      });
      connection.changeUser({});
      await closed;

      strict.deepEqual(codes, [code]);
    });

    connection.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
}
