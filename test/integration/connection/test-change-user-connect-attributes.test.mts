import type { RowDataPacket } from '../../../index.js';
import type { Connection as PromiseConnection } from '../../../promise.js';
import { describe, it, skip, strict } from 'poku';
import { createConnection } from '../../../promise.js';
import { config } from '../../common.test.mjs';

type Attribute = RowDataPacket & { name: string; value: string };

const connectAttributes = { app: 'change-user-test' };

const readAttributes = async (connection: PromiseConnection) => {
  const [rows] = await connection.query<Attribute[]>(
    'SELECT ATTR_NAME AS name, ATTR_VALUE AS value FROM performance_schema.session_connect_attrs WHERE PROCESSLIST_ID = CONNECTION_ID() ORDER BY ATTR_NAME'
  );
  return Object.fromEntries(rows.map(({ name, value }) => [name, value]));
};

const probe = await createConnection({ ...config, connectAttributes });
const visible = await readAttributes(probe).then(
  (attributes) => attributes.app === connectAttributes.app,
  () => false
);
await probe.end();

if (!visible) {
  skip('Server does not expose session_connect_attrs');
}

await describe('changeUser keeps the connection attributes', async () => {
  const connection = await createConnection({ ...config, connectAttributes });

  const beforeChange = await readAttributes(connection);
  await connection.changeUser({ user: config.user });
  const afterChange = await readAttributes(connection);

  it('sends the attributes of the handshake again', () => {
    strict.equal(beforeChange.app, connectAttributes.app);
    strict.deepEqual(afterChange, beforeChange);
  });

  await connection.end();
});
