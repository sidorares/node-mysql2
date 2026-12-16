'use strict';

// Safety gate for A4: what does each server do with a COM_QUERY that arrives in
// the same write as the handshake response?
// node gate-a4.js servers.json
const fs = require('node:fs');
const mysql = require('../../../promise.js');
const callbackMysql = require('../../../index.js');

const servers = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const TAG = 'A4MARKER';

// Over TLS the login is the first write on the secure socket.
const sendQueryWithLogin = (c, sql) => {
  if (c.config.ssl) {
    const startTLS = c.startTLS;
    c.startTLS = function (onSecure) {
      startTLS.call(this, onSecure);
      hookWrites(c, sql);
    };
  } else {
    hookWrites(c, sql);
  }
};

const hookWrites = (c, sql) => {
  const body = Buffer.from(sql);
  const attributes = () =>
    c.serverCapabilityFlags & c.config.clientFlags & (1 << 27);
  const write = c.stream.write.bind(c.stream);
  let writes = 0;
  let suppressed = false;
  c.stream.write = (data, cb) => {
    writes++;
    if (writes === 1) {
      const head = Buffer.from(attributes() ? [3, 0, 1] : [3]);
      const packet = Buffer.concat([Buffer.alloc(4), head, body]);
      packet.writeUIntLE(packet.length - 4, 0, 3);
      return write(Buffer.concat([data, packet]), cb);
    }
    // the queued command's own copy of the query
    if (!suppressed && data.includes(TAG)) {
      suppressed = true;
      return true;
    }
    return write(data, cb);
  };
};

async function attempt(options, tag, early) {
  const sql = `INSERT INTO test.pv_a4 VALUES ('${TAG} ${tag}')`;
  const c = callbackMysql.createConnection({
    host: '127.0.0.1',
    connectTimeout: 4000,
    allowPublicKeyRetrieval: true,
    ...options,
  });
  c.on('error', () => {});
  if (early) sendQueryWithLogin(c, sql);
  const started = Date.now();
  const outcome = await new Promise((resolve) => {
    const t = setTimeout(() => resolve('hangs'), 5000);
    c.query(sql, (err, r) => {
      clearTimeout(t);
      resolve(err ? `${err.code}: ${err.message}`.slice(0, 90) : 'query OK');
    });
  });
  c.destroy();
  return `${outcome} (${Date.now() - started} ms)`;
}

(async () => {
  for (const [server, options] of Object.entries(servers)) {
    console.log(`\n${server}`);
    const admin = await mysql.createConnection({
      host: '127.0.0.1',
      user: 'root',
      ...options,
    });
    const q = (sql) =>
      admin.query(sql).then(
        ([r]) => r,
        (e) => e
      );
    await q('CREATE TABLE IF NOT EXISTS test.pv_a4 (t VARCHAR(200))');
    await q('DELETE FROM test.pv_a4');
    const proxied = server === 'proxysql' || server === 'maxscale';
    const accounts = [];
    const add = async (name, user, clause, flush) => {
      await q(`DROP USER IF EXISTS ${user}@'%'`);
      const made = await q(`CREATE USER ${user}@'%' ${clause}`);
      if (made instanceof Error) return;
      await q(`GRANT ALL ON test.* TO ${user}@'%'`);
      accounts.push({ name, user, flush });
    };
    if (!proxied) {
      await add(
        'native password',
        'pv_nat',
        server.startsWith('maria')
          ? "IDENTIFIED BY 'pw'"
          : "IDENTIFIED WITH mysql_native_password BY 'pw'"
      );
      await add(
        'caching_sha2, not cached',
        'pv_sha',
        "IDENTIFIED WITH caching_sha2_password BY 'pw'",
        true
      );
      await add(
        'caching_sha2, cached',
        'pv_sha2',
        "IDENTIFIED WITH caching_sha2_password BY 'pw'"
      );
      await add(
        'sha256_password',
        'pv_256',
        "IDENTIFIED WITH sha256_password BY 'pw'"
      );
    } else
      accounts.push({
        name: 'proxy account',
        user: options.user,
        pw: options.password,
      });
    for (const { name, user, flush, pw, tls } of [
      ...accounts,
      ...accounts.map((a) => ({ ...a, tls: true, name: `${a.name}, TLS` })),
    ]) {
      await q('DELETE FROM test.pv_a4');
      const login = {
        port: options.port,
        user,
        password: pw || 'pw',
        database: 'test',
        ...(tls ? { ssl: { rejectUnauthorized: false } } : {}),
      };
      const normal = await attempt(login, `${user} normal`, false);
      if (flush) await q('FLUSH PRIVILEGES');
      const early = await attempt(login, `${user} early`, true);
      const rows = await q(
        `SELECT t, COUNT(*) n FROM test.pv_a4 WHERE t LIKE '%${user} early' GROUP BY t`
      );
      console.log(
        `  ${name.padEnd(26)} normal: ${normal}; early: ${early}; ran ${rows.length ? rows[0].n : 0}x`
      );
    }
    const bad = await attempt(
      {
        port: options.port,
        user: accounts[0].user,
        password: 'wrong',
        database: 'test',
      },
      'badpw early',
      true
    );
    const ranBad = await q(
      `SELECT COUNT(*) n FROM test.pv_a4 WHERE t LIKE '%badpw%'`
    );
    console.log(
      `  ${'wrong password'.padEnd(26)} early: ${bad}; ran ${ranBad[0] && ranBad[0].n}x`
    );
    if (server.startsWith('mysql') && server !== 'mysql5.7') {
      await q(`DROP USER IF EXISTS pv_lock@'%'`);
      await q(
        `CREATE USER pv_lock@'%' IDENTIFIED WITH caching_sha2_password BY 'pw' FAILED_LOGIN_ATTEMPTS 2 PASSWORD_LOCK_TIME 1`
      );
      const login = {
        port: options.port,
        user: 'pv_lock',
        password: 'pw',
        database: 'test',
      };
      await q(`GRANT ALL ON test.* TO pv_lock@'%'`);
      const tries = [];
      for (let i = 0; i < 4; i++)
        tries.push((await attempt(login, 'lock early', true)).slice(0, 28));
      console.log(
        `  4 early queries, full auth, FAILED_LOGIN_ATTEMPTS 2: ${tries.join(' | ')}; then a normal login: ${await attempt(login, 'lock normal', false)}`
      );
      await q(`DROP USER pv_lock@'%'`);
    }
    for (const { user, pw } of accounts)
      if (!pw) await q(`DROP USER IF EXISTS ${user}@'%'`);
    await q('DROP TABLE test.pv_a4');
    await admin.end();
  }
})();
