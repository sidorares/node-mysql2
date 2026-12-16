const L = +process.argv[2];
const b = Buffer.from(Array.from({ length: 65536 }, (_, i) => 97 + (i % 26)));
const vals = Math.floor(65536 / L);
const t = (n, f) => {
  for (let i = 0; i < 200; i++) f();
  const s = process.hrtime.bigint();
  let k = 300;
  for (let i = 0; i < k; i++) f();
  console.log(
    'len',
    L,
    n.padEnd(26),
    (Number(process.hrtime.bigint() - s) / (k * vals)).toFixed(1),
    'ns/value'
  );
};
let out = new Array(vals);
t('utf8Slice', () => {
  for (let i = 0; i < vals; i++) out[i] = b.utf8Slice(i * L, i * L + L);
});
t('chunk latin1 + scan + slice', () => {
  const s = b.latin1Slice(0, 65536);
  for (let i = 0; i < vals; i++) {
    let o = 0;
    const a = i * L,
      e = a + L;
    for (let j = a; j < e; j++) o |= b[j];
    out[i] = o < 128 ? s.slice(a, e) : b.utf8Slice(a, e);
  }
});
