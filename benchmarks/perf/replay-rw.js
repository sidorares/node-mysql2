'use strict';

// Capture and replay of the realworld result shapes in both protocols.
//   node replay-rw.js capture            (MYSQL_PORT, database "bench")
//   node replay-rw.js <name> [ms]        replay one fixture, prints ops/s
// Names: pk, list50, wide100, scan10k, each with -query or -execute.
const fs = require('node:fs');
const path = require('node:path');
const PacketParser = require('../../lib/packet_parser.js');
const QueryCommand = require('../../lib/commands/query.js');
const ExecuteCommand = require('../../lib/commands/execute.js');
const ConnectionConfig = require('../../lib/connection_config.js');

const DIR = path.join(__dirname, 'fixtures');
const SHAPES = {
  pk: 'SELECT * FROM users WHERE id = 4242',
  list50: 'SELECT * FROM users WHERE id >= 4242 ORDER BY id LIMIT 50',
  wide100: 'SELECT * FROM wide WHERE id >= 4242 ORDER BY id LIMIT 100',
  scan10k: 'SELECT * FROM users WHERE id >= 4242 ORDER BY id LIMIT 10000',
};

async function capture() {
  const mysql = require('../../promise.js');
  fs.mkdirSync(DIR, { recursive: true });
  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3330),
    user: 'root',
    database: 'bench',
  });
  const stream = conn.connection.stream;
  for (const [shape, sql] of Object.entries(SHAPES)) {
    for (const mode of ['query', 'execute']) {
      await conn[mode](sql);
      const chunks = [];
      const onData = (d) => chunks.push(Buffer.from(d));
      stream.prependListener('data', onData);
      const [rows] = await conn[mode](sql);
      stream.removeListener('data', onData);
      const statement =
        mode === 'execute'
          ? [...conn.connection._statements.values()].find(
              (s) => s.query === sql
            )
          : null;
      const name = `rw-${shape}-${mode}`;
      fs.writeFileSync(
        path.join(DIR, `${name}.bin`),
        Buffer.concat(
          chunks.flatMap((c) => {
            const len = Buffer.alloc(4);
            len.writeUInt32LE(c.length);
            return [len, c];
          })
        )
      );
      fs.writeFileSync(
        path.join(DIR, `${name}.json`),
        JSON.stringify({
          sql,
          mode,
          rowCount: rows.length,
          statementId: statement && statement.id,
          serverCapabilityFlags: conn.connection.serverCapabilityFlags,
          clientEncoding: conn.connection.clientEncoding,
        })
      );
      console.log(
        name,
        chunks.reduce((a, c) => a + c.length, 0),
        'bytes',
        rows.length,
        'rows'
      );
    }
  }
  await conn.end();
}

const RecentMetadata = (() => {
  try {
    return require('../../lib/parsers/metadata_cache.js').RecentMetadata;
  } catch {
    return undefined;
  }
})();

function load(name) {
  const meta = JSON.parse(
    fs.readFileSync(path.join(DIR, `${name}.json`), 'utf8')
  );
  const raw = fs.readFileSync(path.join(DIR, `${name}.bin`));
  const chunks = [];
  for (let off = 0; off < raw.length;) {
    const len = raw.readUInt32LE(off);
    chunks.push(raw.subarray(off + 4, off + 4 + len));
    off += 4 + len;
  }
  return { meta, chunks };
}

function replayer(meta, chunks, options = {}) {
  const config = new ConnectionConfig({
    host: 'localhost',
    user: 'root',
    database: 'bench',
    ...options,
  });
  const conn = {
    config,
    clientEncoding: meta.clientEncoding,
    serverCapabilityFlags: meta.serverCapabilityFlags,
    _mariadbExtendedMetadata: false,
    _recentMetadata: RecentMetadata && new RecentMetadata(),
    _isMariaDB: false,
    _handshakePacket: {},
    writePacket() {},
    _resetSequenceId() {},
    _sqlMode() {
      return 0;
    },
    protocolError(message) {
      throw new Error(message);
    },
  };
  const statement = {
    id: meta.statementId,
    query: meta.sql,
    parameters: [],
    parameterCount: 0,
    columns: [],
  };
  return () =>
    new Promise((resolve, reject) => {
      const done = (err, rows) => (err ? reject(err) : resolve(rows));
      const cmd =
        meta.mode === 'execute'
          ? new ExecuteCommand({ statement, sql: meta.sql, values: [] }, done)
          : new QueryCommand({ sql: meta.sql }, done);
      cmd.execute(null, conn);
      const parser = new PacketParser((p) => cmd.execute(p, conn));
      for (let i = 0; i < chunks.length; i++) parser.execute(chunks[i]);
    });
}

async function replay(name, ms, options) {
  const { meta, chunks } = load(name);
  const once = replayer(meta, chunks, options);
  const rows = await once();
  if (rows.length !== meta.rowCount)
    throw new Error(`rows ${rows.length} != ${meta.rowCount}`);
  const until = (t) => {
    const end = performance.now() + t;
    return () => performance.now() < end;
  };
  for (const going = until(500); going();) await once();
  let n = 0;
  const t0 = performance.now();
  const c0 = process.cpuUsage();
  for (const going = until(ms); going(); n++) await once();
  const wall = performance.now() - t0;
  const cpu = process.cpuUsage(c0);
  return { ops: (n / wall) * 1000, usPerOp: (cpu.user + cpu.system) / n };
}

module.exports = { replay, load, replayer, SHAPES };

if (require.main === module) {
  const [name, ms, opts] = process.argv.slice(2);
  if (name === 'capture') {
    capture().catch((e) => {
      console.error(e);
      process.exit(1);
    });
  } else {
    replay(name, Number(ms || 2000), opts ? JSON.parse(opts) : {}).then(
      (r) => console.log(JSON.stringify({ name, ...r })),
      (e) => {
        console.error(e);
        process.exit(1);
      }
    );
  }
}
