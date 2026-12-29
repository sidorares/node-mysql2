import type { Connection } from '../../../index.js';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import Charsets from '../../../lib/constants/charsets.js';
import ClientFlags from '../../../lib/constants/client.js';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

const READ_CLIENT_CHARSET_SQL = 'SELECT @@character_set_client';

const injectedValue = "\u2010' UNION SELECT secret FROM secrets -- ";

const startServer = async (greetingCharset: number, lexedAs?: string) => {
  const receivedQueries: string[] = [];
  const server = mysql.createServer((conn: Connection) => {
    conn.on('error', () => {});
    conn.serverHandshake({
      protocolVersion: 10,
      serverVersion: '11.8.0-MariaDB',
      connectionId: 1,
      statusFlags: 2,
      characterSet: greetingCharset,
      capabilityFlags: 0xffffff ^ (ClientFlags.COMPRESS | ClientFlags.SSL),
      authCallback: (_params: unknown, accept: () => void) => {
        if (lexedAs) {
          // @ts-expect-error: internal access
          conn.clientHelloReply.encoding = lexedAs;
        }
        accept();
      },
    });
    conn.on('query', (sql: string) => {
      receivedQueries.push(sql);
      if (sql !== READ_CLIENT_CHARSET_SQL) {
        return conn.writeOk();
      }
      conn.writeTextResult(
        [{ charset: 'utf8mb4' }],
        [
          {
            catalog: 'def',
            schema: '',
            table: '',
            orgTable: '',
            name: 'charset',
            orgName: '',
            characterSet: Charsets.UTF8MB4_GENERAL_CI,
            columnLength: 32,
            columnType: 253,
            flags: 0,
            decimals: 0,
          },
        ]
      );
    });
  });
  const port = await new Promise<number>((resolve) => {
    // @ts-expect-error: TODO: implement typings
    server.listen(0, '127.0.0.1', () => {
      // @ts-expect-error: internal access
      resolve(server._server.address().port);
    });
  });
  return { server, port, receivedQueries };
};

const connectAndQuery = async (port: number) => {
  const connection = mysql
    .createConnection({
      host: '127.0.0.1',
      port,
      user: 'root',
      charset: 'GB18030_CHINESE_CI',
    })
    .promise();
  await connection.query('SELECT name FROM users WHERE name = ?', [
    injectedValue,
  ]);
  return connection;
};

await describe('Server keeps utf8mb4 when the requested gb18030 is unsupported', async () => {
  const { server, port, receivedQueries } = await startServer(
    Charsets.UTF8MB4_GENERAL_CI,
    'utf8'
  );
  const connection = await connectAndQuery(port);

  it('should read the client charset back before the first query', () => {
    strict.equal(receivedQueries[0], READ_CLIENT_CHARSET_SQL);
  });

  it('should encode the value for the charset the server reports', () => {
    strict.equal(
      receivedQueries[1],
      `SELECT name FROM users WHERE name = '\u2010\\' UNION SELECT secret FROM secrets -- '`
    );
  });

  await connection.end();
  // @ts-expect-error: TODO: implement typings
  server.close();
});

await describe('Server greets with the requested gb18030', async () => {
  const { server, port, receivedQueries } = await startServer(
    Charsets.GB18030_CHINESE_CI
  );
  const connection = await connectAndQuery(port);

  it('should not read the client charset back', () => {
    strict.deepEqual(receivedQueries, [
      `SELECT name FROM users WHERE name = '\u2010\\' UNION SELECT secret FROM secrets -- '`,
    ]);
  });

  await connection.end();
  // @ts-expect-error: TODO: implement typings
  server.close();
});
