import type { QueryError } from '../../../index.js';
import { Buffer } from 'node:buffer';
import { describe, it, strict } from 'poku';
import { authSwitchRequest } from '../../../lib/commands/auth_switch.js';
import ChangeUser from '../../../lib/commands/change_user.js';
import AuthSwitchRequest from '../../../lib/packets/auth_switch_request.js';

await describe('An auth plugin that fails during changeUser()', async () => {
  const connection = {
    config: {
      authPlugins: {
        token_plugin: () => async () => {
          throw new Error('Token expired');
        },
      },
    },
  };

  await it('passes the error to the changeUser() callback', async () => {
    const error = await new Promise<QueryError>((resolve) => {
      const request = new AuthSwitchRequest({
        pluginName: 'token_plugin',
        pluginData: Buffer.alloc(0),
      }).toPacket();
      request.reset();
      authSwitchRequest(request, connection, new ChangeUser({}, resolve));
    });

    strict.equal(error.message, 'Token expired');
    strict.equal(error.code, 'AUTH_SWITCH_PLUGIN_ERROR');
    strict.equal(error.fatal, true);
  });
});
