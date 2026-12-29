import type { RowDataPacket } from '../../../../index.js';
import type { Connection as PromiseConnection } from '../../../../promise.js';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import process from 'node:process';
import { describe, it, skip, strict } from 'poku';
import { createConnection as createPromiseConnection } from '../../../../promise.js';
import { config, createConnection } from '../../../common.test.mjs';

type CurrentUserRow = RowDataPacket & { user: string };

if (`${process.env.MYSQL_CONNECTION_URL}`.includes('pscale_pw_')) {
  skip('Skipping test for PlanetScale');
}

const sha1 = (data: string | Buffer) =>
  createHash('sha1').update(data).digest();

const nativePasswordHash = (password: string) =>
  `*${sha1(sha1(password)).toString('hex').toUpperCase()}`;

const currentUser = async (connection: PromiseConnection) => {
  const [rows] = await connection.query<CurrentUserRow[]>(
    "SELECT SUBSTRING_INDEX(CURRENT_USER(), '@', 1) AS user"
  );

  return rows[0].user;
};

await describe('Change User: explicit password', async () => {
  const root = createConnection({ allowPublicKeyRetrieval: true }).promise();
  const [nativePasswordPlugin] = await root.query<RowDataPacket[]>(
    "SELECT 1 FROM information_schema.PLUGINS WHERE PLUGIN_NAME = 'mysql_native_password' AND PLUGIN_STATUS = 'ACTIVE'"
  );

  await root.query(
    "CREATE USER IF NOT EXISTS 'changeuser_pw'@'%' IDENTIFIED BY 'changeuser_pw_pass'"
  );
  await root.query(
    "CREATE USER IF NOT EXISTS 'changeuser_nopw'@'%' IDENTIFIED BY ''"
  );
  await root.query("GRANT SELECT ON *.* TO 'changeuser_pw'@'%'");
  await root.query("GRANT SELECT ON *.* TO 'changeuser_nopw'@'%'");

  await describe('from a user with a password', async () => {
    const connection = createConnection({
      allowPublicKeyRetrieval: true,
    }).promise();

    await it('should switch to a user with an empty password', async () => {
      await connection.changeUser({
        user: 'changeuser_pw',
        password: 'changeuser_pw_pass',
      });
      await connection.changeUser({ user: 'changeuser_nopw', password: '' });

      strict.equal(await currentUser(connection), 'changeuser_nopw');
    });

    await connection.end();
  });

  await describe('from a connection opened with passwordSha1', async () => {
    if (nativePasswordPlugin.length === 0) {
      console.log('Skipping passwordSha1 test: mysql_native_password is off');
      return;
    }

    await root.query(
      `CREATE USER IF NOT EXISTS 'changeuser_sha1'@'%' IDENTIFIED WITH mysql_native_password AS '${nativePasswordHash('changeuser_sha1_pass')}'`
    );
    await root.query(
      `CREATE USER IF NOT EXISTS 'changeuser_native'@'%' IDENTIFIED WITH mysql_native_password AS '${nativePasswordHash('changeuser_native_pass')}'`
    );
    await root.query("GRANT SELECT ON *.* TO 'changeuser_sha1'@'%'");
    await root.query("GRANT SELECT ON *.* TO 'changeuser_native'@'%'");

    const connection = await createPromiseConnection({
      ...config,
      user: 'changeuser_sha1',
      // @ts-expect-error: TODO: implement typings
      passwordSha1: sha1('changeuser_sha1_pass'),
    });

    await it('should authenticate with the new password', async () => {
      await connection.changeUser({
        user: 'changeuser_native',
        password: 'changeuser_native_pass',
      });

      strict.equal(await currentUser(connection), 'changeuser_native');
    });

    await it('should keep the new credentials for the next changeUser', async () => {
      await connection.changeUser({});

      strict.equal(await currentUser(connection), 'changeuser_native');
    });

    await connection.end();
  });

  await root.query("DROP USER IF EXISTS 'changeuser_pw'@'%'");
  await root.query("DROP USER IF EXISTS 'changeuser_nopw'@'%'");
  await root.query("DROP USER IF EXISTS 'changeuser_sha1'@'%'");
  await root.query("DROP USER IF EXISTS 'changeuser_native'@'%'");
  await root.end();
});
