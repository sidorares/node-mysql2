'use strict';

// Time to read the rows of 20 queries that the process has not run before: in a
// fresh process, and again while the rows of 3000 other queries with different
// first column names are in use. No server is needed.
//
// Usage: node --expose-gc benchmarks/perf/row-shapes.js [parser] [columns]
//   parser: text (default), binary, static_text or static_binary

const Packet = require('../../lib/packets/packet.js');

const [kind = 'text', columnCount = '100'] = process.argv.slice(2);
const getParser = require(`../../lib/parsers/${kind}_parser.js`);

const COLUMNS = Number(columnCount);
const ROWS = Math.round(50000 / COLUMNS);
const NEW_QUERIES = 20;
const OTHER_QUERIES = 3000;

function readRows(names, count) {
  const fields = names.map((name) => ({
    name,
    table: 't',
    columnType: 253,
    characterSet: 224,
    encoding: 'utf8',
    flags: 0,
    decimals: 0,
  }));
  const options = {};
  const Parser = getParser(fields, options, { timezone: 'local' });
  const parser = typeof Parser === 'function' ? new Parser(fields) : Parser;

  const nullBitmap = Math.floor((names.length + 7 + 2) / 8);
  const prefix = kind.endsWith('binary') ? 4 + 1 + nullBitmap : 4;
  const buffer = Buffer.concat([
    Buffer.alloc(prefix),
    Buffer.from('\u0005value'.repeat(names.length)),
  ]);
  const packet = new Packet(0, buffer, 0, buffer.length);

  const rows = [];
  for (let i = 0; i < count; i++) {
    packet.offset = 4;
    rows.push(parser.next(packet, fields, options));
  }
  return rows;
}

function heapUsed() {
  global.gc();
  return process.memoryUsage().heapUsed;
}

function measure(label, prefix) {
  const queries = Array.from({ length: NEW_QUERIES }, (_, query) =>
    Array.from({ length: COLUMNS }, (_, i) => `${prefix}_${query}_${i}`)
  );
  const start = process.hrtime.bigint();
  const results = queries.map((names) => readRows(names, ROWS));
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  console.log(`${label.padEnd(32)} ${ms.toFixed(0).padStart(6)} ms`);
  return results;
}

console.log(
  `node ${process.version}, ${kind} parser, ${NEW_QUERIES} new queries, ${ROWS} rows x ${COLUMNS} columns each`
);
measure('fresh process', 'fresh');

const heapBefore = heapUsed();
const rowsInUse = Array.from({ length: OTHER_QUERIES }, (_, i) =>
  readRows([`first_${i}`, 'b', 'c', 'd', 'e'], 1)
);
measure('rows of 3000 queries in use', 'later');

rowsInUse.length = 0;
const parsers = OTHER_QUERIES + NEW_QUERIES;
console.log(
  `memory per cached parser ${Math.round((heapUsed() - heapBefore) / parsers)} bytes`
);
