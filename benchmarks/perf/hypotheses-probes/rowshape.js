const N = +process.argv[2],
  mode = process.argv[3];
const names = Array.from({ length: N }, (_, i) => 'column_' + i);
let body;
if (mode === 'assign')
  body =
    'const r={};' +
    names.map((n, i) => `r["${n}"]=p.v(${i});`).join('') +
    'return r;';
else if (mode === 'literal')
  body = 'return {' + names.map((n, i) => `"${n}":p.v(${i})`).join(',') + '};';
else
  body =
    names.map((n, i) => `const v${i}=p.v(${i});`).join('') +
    'return {' +
    names.map((n, i) => `"${n}":v${i}`).join(',') +
    '};';
const f = new Function('p', body);
const p = {
  x: 1,
  v(i) {
    return (this.x = (this.x + i) | 0);
  },
};
let keep = [];
const run = (k) => {
  for (let i = 0; i < k; i++) {
    keep.push(f(p));
    if (keep.length > 1000) keep = [];
  }
};
run(2e5);
const t = process.hrtime.bigint();
run(5e5);
const d = Number(process.hrtime.bigint() - t) / 5e5;
global.gc();
const h = process.memoryUsage().heapUsed;
const k = [];
for (let i = 0; i < 2e4; i++) k.push(f(p));
global.gc();
console.log(
  N,
  mode.padEnd(8),
  d.toFixed(0),
  'ns/row',
  ((process.memoryUsage().heapUsed - h) / 2e4).toFixed(0),
  'B/row',
  k.length
);
