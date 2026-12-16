const R = process.argv[2];
const { mayChangeClientCharset } = require(R + '/lib/client_charset.js');
const Q = require(R + '/lib/commands/query.js');
const CC = require(R + '/lib/connection_config.js');
const SqlString = require(require.resolve('sql-escaper', { paths: [R] }));
const cfg = new CC({ host: 'x', user: 'u' });
const t = (n, f, k = 1e6) => {
  for (let i = 0; i < k / 5; i++) f(i);
  const s = process.hrtime.bigint();
  for (let i = 0; i < k; i++) f(i);
  console.log(
    n.padEnd(34),
    (Number(process.hrtime.bigint() - s) / k).toFixed(0),
    'ns'
  );
};
const short = 'SELECT * FROM users WHERE id = ?';
const orm =
  'SELECT ' +
  Array.from(
    { length: 30 },
    (_, i) => '`t0`.`column_' + i + '` AS `t0_c' + i + '`'
  ).join(', ') +
  ' FROM `users` `t0` WHERE `t0`.`id` = ? LIMIT 1';
t('charset regex short', () => mayChangeClientCharset(short));
t('charset regex orm ' + orm.length, () => mayChangeClientCharset(orm));
t('charset regex 100KB insert', () => mayChangeClientCharset(big), 2e3);
var big;
big = 'INSERT INTO t VALUES ' + "(1,'some value here',2),".repeat(4500);
t('charset regex 100KB insert', () => mayChangeClientCharset(big), 2e3);
t('new Query', () => new Q({ sql: short, values: [1] }, () => {}));
t('queryOptions', () => CC.queryOptions(cfg, { sql: short, values: [1] }));
t('format short', () => SqlString.format(short, [1]));
t('format orm', () => SqlString.format(orm, [1]));
function cap() {
  const h = {};
  Error.captureStackTrace(h, cap);
  return h;
}
t('captureStackTrace shallow', cap);
const deep = (n) => (n ? deep(n - 1) : cap());
t('captureStackTrace depth 12', () => deep(12));
t(
  'emit end w/ no listener',
  (() => {
    const e = new (require('events'))();
    return () => e.emit('end');
  })()
);
