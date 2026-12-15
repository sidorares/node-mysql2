import type { RowDataPacket } from '../../../../index.js';
import type { Connection as PromiseConnection } from '../../../../promise.js';
import { describe, it, strict } from 'poku';
import encodingToCharset from '../../../../lib/constants/encoding_charset.js';
import { createConnection } from '../../../common.test.mjs';

const EncodingToCharset: Record<string, number> = encodingToCharset;

const injectionPayloads = {
  utf8ToGbk: ["中'", ' OR 1=1 -- '],
  gbkToLatin1: ['乗', ' OR 1=1 -- '],
  gb18030Fallback: ["\u2010'", ' OR 1=1 -- '],
};

const prepareUsers = async (connection: PromiseConnection) => {
  await connection.query(
    'CREATE TEMPORARY TABLE users (name VARCHAR(40), secret VARCHAR(40)) CHARSET utf8mb4'
  );
  await connection.query(
    "INSERT INTO users VALUES ('alice', 'a'), ('bob', 'b')"
  );
};

const disableSessionTracking = (connection: PromiseConnection) =>
  connection.query("SET SESSION session_track_system_variables = ''");

const selectUsers = async (connection: PromiseConnection, values: string[]) => {
  const [rows] = await connection.query<RowDataPacket[]>(
    'SELECT name FROM users WHERE name = ? AND secret = ?',
    values
  );
  return rows;
};

const serverClientCharset = async (connection: PromiseConnection) => {
  const [[row]] = await connection.query<RowDataPacket[]>(
    'SELECT @@character_set_client AS charset'
  );
  return row.charset;
};

const countClientCharsetReads = (connection: PromiseConnection) => {
  const counter = { reads: 0 };
  // @ts-expect-error: internal access
  const base = connection.connection;
  const readClientCharset = base._readClientCharsetCommand.bind(base);
  base._readClientCharsetCommand = () => {
    counter.reads++;
    return readClientCharset();
  };
  return counter;
};

await describe('SET NAMES to a GBK-family charset without session tracking', async () => {
  const connection = createConnection().promise();
  await prepareUsers(connection);
  await disableSessionTracking(connection);
  await connection.query('SET NAMES gbk');
  const rows = await selectUsers(connection, injectionPayloads.utf8ToGbk);

  it('should keep the value inside its literal', () => {
    strict.equal(rows.length, 0);
  });

  it('should encode for the charset the server reports', () => {
    strict.equal(
      // @ts-expect-error: internal access
      connection.connection.config.charsetNumber,
      EncodingToCharset.gbk
    );
  });

  await connection.end();
});

await describe('SET NAMES away from a GBK-family charset without session tracking', async () => {
  const connection = createConnection({ charset: 'GBK_CHINESE_CI' }).promise();
  await prepareUsers(connection);
  await disableSessionTracking(connection);
  await connection.query('SET NAMES latin1');
  const rows = await selectUsers(connection, injectionPayloads.gbkToLatin1);

  it('should keep the value inside its literal', () => {
    strict.equal(rows.length, 0);
  });

  await connection.end();
});

await describe('A query queued behind an untracked SET NAMES', async () => {
  const connection = createConnection().promise();
  await prepareUsers(connection);
  await disableSessionTracking(connection);
  const [, [rows]] = await Promise.all([
    connection.query('SET NAMES gbk'),
    connection.query<RowDataPacket[]>(
      'SELECT name FROM users WHERE name = ? AND secret = ?',
      injectionPayloads.utf8ToGbk
    ),
  ]);

  it('should run after the charset is read back', () => {
    strict.equal(rows.length, 0);
  });

  await connection.end();
});

await describe('SET character_set_client through execute() without session tracking', async () => {
  const connection = createConnection().promise();
  await prepareUsers(connection);
  await disableSessionTracking(connection);
  await connection.execute("SET character_set_client = 'gbk'");
  const rows = await selectUsers(connection, injectionPayloads.utf8ToGbk);

  it('should keep the value inside its literal', () => {
    strict.equal(rows.length, 0);
  });

  await connection.end();
});

await describe('reset() after SET NAMES', async () => {
  const connection = createConnection().promise();
  await connection.query('SET NAMES gbk');
  await connection.reset();
  await prepareUsers(connection);
  const rows = await selectUsers(connection, injectionPayloads.gbkToLatin1);
  const charset = await serverClientCharset(connection);

  it('should keep the value inside its literal', () => {
    strict.equal(rows.length, 0);
  });

  it('should follow the charset the reset restored', () => {
    strict.equal(
      // @ts-expect-error: internal access
      connection.connection.config.charsetNumber,
      EncodingToCharset[charset]
    );
  });

  await connection.end();
});

await describe('Reading the charset back with result options that reshape rows', async () => {
  const connection = createConnection({
    rowsAsArray: false,
    nestTables: true,
    typeCast: () => 'not a charset',
  }).promise();
  await disableSessionTracking(connection);
  await connection.query('SET NAMES gbk');
  await connection.query('SELECT 1');

  it('should still read the charset', () => {
    strict.equal(
      // @ts-expect-error: internal access
      connection.connection.config.charsetNumber,
      EncodingToCharset.gbk
    );
  });

  await connection.end();
});

await describe('Statements that report the charset or cannot change it', async () => {
  const connection = createConnection().promise();
  const counter = countClientCharsetReads(connection);
  await prepareUsers(connection);
  await connection.query('SET NAMES gbk');
  await connection.query('SET NAMES utf8mb4');
  await disableSessionTracking(connection);
  await connection.query("UPDATE users SET name = ? WHERE name = 'bob'", [
    'names',
  ]);

  it('should not read the charset back', () => {
    strict.equal(counter.reads, 0);
  });

  await connection.end();
});

await describe('A charset the driver cannot map', async () => {
  const connection = createConnection().promise();
  const fatalError = new Promise<{ code?: string }>((resolve) =>
    connection.once('error', resolve)
  );
  await disableSessionTracking(connection);
  const gbk = EncodingToCharset.gbk;
  delete EncodingToCharset.gbk;
  await connection.query('SET NAMES gbk');
  const error = await fatalError;
  EncodingToCharset.gbk = gbk;

  it('should close the connection instead of guessing', () => {
    strict.equal(error.code, 'CLIENT_CHARSET_UNKNOWN');
  });
});

await describe('A gb18030 connection to a server that may not implement gb18030', async () => {
  const connection = createConnection({
    charset: 'GB18030_CHINESE_CI',
  }).promise();
  await prepareUsers(connection);
  const rows = await selectUsers(connection, injectionPayloads.gb18030Fallback);
  const reportedCharset = await serverClientCharset(connection);

  it('should keep the value inside its literal', () => {
    strict.equal(rows.length, 0);
  });

  it('should encode for the charset the server reports', () => {
    strict.equal(
      // @ts-expect-error: internal access
      connection.connection.config.charsetNumber,
      EncodingToCharset[reportedCharset]
    );
  });

  await connection.end();
});
