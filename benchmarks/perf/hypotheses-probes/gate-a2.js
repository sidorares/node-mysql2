'use strict';

// Safety gate for A2 (predicted statement ids): tries to make a predicted id
// run a statement other than the one prepared in the same write.
// node gate-a2.js servers.json   {"name": {"port": 3306, ...}}
const fs = require('node:fs');
const Raw = require('./raw.js');

const servers = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const show = (x) => JSON.stringify(x);
const MINE = "SELECT 'MINE', ?";
const ran = (r) => {
  const s = show(r.executed);
  if (s.includes('OTHER')) return 'WRONG STATEMENT RAN';
  if (s.includes('MINE')) return 'ran as intended';
  return `did not run (${r.executed.errno || s})`;
};

const CASES = {
  async 'fresh connection, predict 1'(c) {
    return c.prepareExecute(MINE, 1, ['x']);
  },
  async 'after a normal prepare'(c) {
    const { id } = await c.prepareOnly("SELECT 'OTHER'");
    return c.prepareExecute(MINE, id + 1, ['x']);
  },
  async 'PREPARE fails to parse'(c) {
    const { id } = await c.prepareOnly("SELECT 'OTHER', ?");
    return c.prepareExecute('SELEKT', id + 1, ['x']);
  },
  async 'PREPARE after a parse error, predict last + 1'(c) {
    const { id } = await c.prepareOnly("SELECT 'OTHER', ?");
    await c.prepareOnly('SELEKT');
    return c.prepareExecute(MINE, id + 1, ['x']);
  },
  async 'earlier id closed, predict highest + 1'(c) {
    const a = await c.prepareOnly("SELECT 'OTHER', ?");
    await c.prepareOnly("SELECT 'OTHER2', ?");
    const b = await c.prepareOnly("SELECT 'OTHER3', ?");
    c.closeStatement(a.id);
    return c.prepareExecute(MINE, b.id + 1, ['x']);
  },
  async 'earlier id closed, predict latest + 1'(c) {
    const a = await c.prepareOnly("SELECT 'OTHER1', ?");
    await c.prepareOnly("SELECT 'OTHER2', ?");
    c.closeStatement(a.id);
    const b = await c.prepareOnly("SELECT 'OTHER3', ?");
    return c.prepareExecute(MINE, b.id + 1, ['x']);
  },
  async 'SQL-level PREPARE since the last id'(c) {
    const { id } = await c.prepareOnly('SELECT 1');
    const q = await c.query(`PREPARE s FROM "SELECT 'OTHER', ?"`);
    if (q.errno) return { prepared: q, executed: q };
    return c.prepareExecute(MINE, id + 1, ['x']);
  },
  async 'PREPARE inside a procedure run by CALL'(c) {
    await c.query('DROP PROCEDURE IF EXISTS pv_p');
    const q = await c.query(
      `CREATE PROCEDURE pv_p() BEGIN PREPARE s2 FROM "SELECT 'OTHER', ?"; END`
    );
    if (q.errno) return { prepared: q, executed: q };
    const { id } = await c.prepareOnly('SELECT 1');
    await c.query('CALL pv_p()');
    return c.prepareExecute(MINE, id + 1, ['x']);
  },
  async 'SELECT of a function that calls that procedure'(c) {
    await c.query('SET GLOBAL log_bin_trust_function_creators=1');
    await c.query('DROP PROCEDURE IF EXISTS pv_p');
    await c.query('DROP FUNCTION IF EXISTS pv_f');
    await c.query(
      `CREATE PROCEDURE pv_p() BEGIN PREPARE s2 FROM "SELECT 'OTHER', ?"; END`
    );
    await c.query(
      'CREATE FUNCTION pv_f() RETURNS INT BEGIN CALL pv_p(); RETURN 1; END'
    );
    const { id } = await c.prepareOnly('SELECT 1');
    const f = await c.query('SELECT pv_f()');
    const r = await c.prepareExecute(MINE, id + 1, ['x']);
    return { ...r, note: `function: ${f.errno || 'ran'}` };
  },
  async 'SQL-level PREPARE, then a normal prepare resyncs'(c) {
    await c.query(`PREPARE s FROM "SELECT 'OTHER', ?"`);
    const { id } = await c.prepareOnly('SELECT 1');
    return c.prepareExecute(MINE, id + 1, ['x']);
  },
  async 'SQL PREPARE in an earlier session, change user'(c) {
    const { id } = await c.prepareOnly("SELECT 'OTHER', ?");
    const r = await c.simple(0x1f);
    if (r.errno) return { prepared: r, executed: r };
    const x = await c.prepareExecute(MINE, id + 1, ['x']);
    return { ...x, note: `after COM_RESET_CONNECTION, last id ${id}` };
  },
  async 'after COM_RESET_CONNECTION, predict 1'(c) {
    await c.prepareOnly("SELECT 'OTHER', ?");
    const r = await c.simple(0x1f);
    if (r.errno) return { prepared: r, executed: r };
    return c.prepareExecute(MINE, 1, ['x']);
  },
  async 'one value missing'(c) {
    return c.prepareExecute("SELECT 'MINE', ?, ?", 1, ['x']);
  },
  async 'one value too many'(c) {
    return c.prepareExecute(MINE, 1, ['x', 'y']);
  },
  async 'two values too many'(c) {
    return c.prepareExecute(MINE, 1, ['x', 'y', 'z']);
  },
};

const LIMIT_CASE = 'error 1461 (max_prepared_stmt_count reached)';
async function limitCase(c) {
  const { id } = await c.prepareOnly("SELECT 'OTHER', ?");
  const { rows, errno } = await c.query(
    'SELECT @@GLOBAL.max_prepared_stmt_count'
  );
  if (errno) return { prepared: { errno }, executed: { errno } };
  const previous = /(-?\d+)\D*$/.exec(rows[0])[1];
  const set = await c.query('SET GLOBAL max_prepared_stmt_count=1');
  try {
    const r = await c.prepareExecute(MINE, id + 1, ['x']);
    return { ...r, note: set.errno ? `SET failed ${set.errno}` : undefined };
  } finally {
    await c.query(`SET GLOBAL max_prepared_stmt_count=${previous}`);
  }
}

(async () => {
  for (const [name, fn] of [
    ...Object.entries(CASES),
    [LIMIT_CASE, limitCase],
  ]) {
    console.log(`\n${name}`);
    for (const [server, options] of Object.entries(servers)) {
      let line;
      let c;
      try {
        c = await Raw.open(options);
        const r = await fn(c);
        line = `${ran(r)}; prepare ${r.prepared.errno ? `error ${r.prepared.errno}` : `id ${r.prepared.id}`}${r.note ? `; ${r.note}` : ''}`;
        if (/missing|many/.test(name))
          line += ` ${show(r.executed).slice(0, 110)}`;
      } catch (error) {
        line = `probe failed: ${error.message}`;
      }
      if (c) c.destroy();
      console.log(`  ${server.padEnd(13)} ${line}`);
    }
  }
})();
