'use strict';

// Can COM_STMT_EXECUTE reach a statement created by SQL-level PREPARE, at any id?
const fs = require('node:fs');
const Raw = require('./raw.js');

const servers = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));

async function scan(c, from, to) {
  const hits = [];
  for (let id = from; id <= to; id++) {
    c.stream.write(c.execute(id));
    const r = await c.reply();
    if (JSON.stringify(r).includes('OTHER')) hits.push(id);
    else if (![1243, 1105].includes(r.errno)) hits.push(`${id}:${r.errno}`);
  }
  return hits;
}

(async () => {
  for (const [server, options] of Object.entries(servers)) {
    const c = await Raw.open(options);
    try {
      const before = await c.prepareOnly('SELECT 1');
      const sqlPrepare = await c.query(`PREPARE s FROM 'SELECT ''OTHER'''`);
      const viaSql = JSON.stringify(await c.query('EXECUTE s')).includes(
        'OTHER'
      );
      await c.query('DROP PROCEDURE IF EXISTS pv_p');
      await c.query(
        `CREATE PROCEDURE pv_p() BEGIN PREPARE s2 FROM 'SELECT ''OTHER'''; END`
      );
      const call = await c.query('CALL pv_p()');
      const viaCall = JSON.stringify(await c.query('EXECUTE s2')).includes(
        'OTHER'
      );
      const after = await c.prepareOnly('SELECT 2');
      const hits = await scan(c, before.id + 1, after.id + 20);
      await c.query('DROP FUNCTION IF EXISTS pv_f');
      await c.query(
        'CREATE FUNCTION pv_f() RETURNS INT NO SQL BEGIN CALL pv_p(); RETURN 1; END'
      );
      const fn = await c.query('SELECT pv_f()');
      console.log(
        server.padEnd(13),
        `ids ${before.id}..${after.id}; SQL PREPARE ${sqlPrepare.errno || 'ok'}, EXECUTE s ${viaSql}; CALL ${call.errno || 'ok'}, EXECUTE s2 ${viaCall};`,
        `reachable by COM_STMT_EXECUTE: ${hits.length ? hits.join(' ') : 'none'}; function running PREPARE: ${fn.errno || 'ran'}`
      );
    } catch (error) {
      console.log(server.padEnd(13), 'probe failed:', error.message);
    }
    c.destroy();
  }
})();
