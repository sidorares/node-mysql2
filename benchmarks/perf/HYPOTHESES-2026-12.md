# Performance hypotheses after pipelining (December 2026)

Ideas from an audit of `lib/` at e570bb1cf (3.27.0), the MySQL and MariaDB server sources, and the earlier rounds in [ANALYSIS.md](ANALYSIS.md) and [../realworld/RESULTS-2026-12.md](../realworld/RESULTS-2026-12.md). **Nothing here is validated unless marked "sized"**, meaning a quick micro-benchmark on Node 26.13 that only says the idea is worth a real test.

## Ground rule: correctness and security come first

No gain, however large, justifies a wrong result, a weaker security property or a silent change in behaviour. An expensive path that exists for convenience or diagnostics may get an option to turn it off, as `trace: false` does for stack capture. The default stays correct and complete, and an option is never a way to ship something unsafe.

What this means for the ideas below:

| Idea | Consequence                                                                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| A1   | Opt-in. Connections from `getConnection()` and commands that touch session state stay exclusive.                                           |
| A2   | Dropped if any sequence can run a wrong statement. A call rejected today (excess bind values) must still be rejected before anything runs. |
| A3   | `beginTransaction()` keeps its meaning. Deferred BEGIN and batches only through a new, explicit API.                                       |
| A4   | Dropped unless no server can read the query as authentication data, log it as such, or receive it twice.                                   |
| A6   | The reset must take effect before the next caller's command, and a failed reset must still discard the connection.                         |
| B1   | No value may alias the reused buffer.                                                                                                      |
| C1   | Full byte comparison, never a hash alone. Changes a caller makes to `fields` must not reach another result.                                |
| C2   | The default keeps every frame it has today. If the cheaper capture loses any, it is an option, not the default.                            |
| C3   | Skip the second formatting only with a proof that both escaping modes give the same SQL; otherwise keep it.                                |
| D2   | Same strings for every charset and for invalid bytes; no unbounded memory retention.                                                       |
| D3   | Same instants as the `Date` constructor in every zone tested.                                                                              |
| E1   | No reordering of commands on a connection.                                                                                                 |
| E2   | Opt-in, and byte-identical to `JSON.stringify` of the normal rows, escaping included.                                                      |
| E3   | Both parsers give identical rows, including errors.                                                                                        |
| E6   | Share only a lookup that is in flight, for the same host and options.                                                                      |
| E7   | Opt-in or dropped, as it exposes later changes to the caller's buffer.                                                                     |

A verdict of "confirmed" needs this shown by tests, not only the speed.

## What is left to win

From the December run (64 callers, pool 16, Node, `execute()`), client CPU per operation:

| Workload                           | mysql2               | Bun.SQL        | Where the gap is                              |
| ---------------------------------- | -------------------- | -------------- | --------------------------------------------- |
| PK read, pool                      | 13.5 µs, 75k/s       | 3.0 µs, 332k/s | one syscall per command; pools never pipeline |
| PK read, one connection, pipelined | 9.0 µs               | 5.8 µs         | per-query JavaScript                          |
| 50-row list                        | 32 µs                | 13 µs          | per-value decoding                            |
| 100 rows × 40 columns              | 536 µs               | 138 µs         | dates, strings, row objects                   |
| Transaction (5 statements)         | 54 µs, 5 round trips | 33 µs          | round trips                                   |

Four levers follow: fewer round trips (A), fewer syscalls (A1, B), less work per query (C), less work per value (D).

## A. Round trips

### A1. Pool dispatch onto busy connections

`pool.query()`/`pool.execute()` check out a whole connection per command, so a pool never has a second command to pipeline. Once no connection is free and the pool is at its limit, write the command to a busy connection instead of putting it in `_connectionQueue`.

- **Expect:** up to 4× on small pooled queries. The largest item here.
- **Variants:** (a) spread: use free connections first, pipeline only when the pool is full; (b) concentrate: prefer few connections with deeper pipelines, which coalesces more writes; (c) least in flight.
- **Must hold:** a connection handed out by `getConnection()` never receives pool commands; only commands `_canPipeline` accepts; opt-in.
- **Could fail on:** head-of-line blocking. Measure p99 of PK reads with 5% slow queries (`SELECT SLEEP(0.05)` and 10k-row scans), not only uniform load.

### A2. One round trip for the first `execute()`: predict the statement id

An uncached `execute()` costs two round trips. Alternative: the server numbers statements with a per-connection counter (`++thd->statement_id_counter`: MySQL `sql_prepare.cc:2229`, MariaDB `sql_prepare.cc:4274`, reset only in the `THD` constructor). So the client can send `COM_STMT_PREPARE` and `COM_STMT_EXECUTE(lastId + 1)` in one write.

- **Why it may be safe where −1 is not:** a failed PREPARE still consumes an id in MySQL's source (the constructor runs before the insert), and ids are never reused, so a wrong guess should give `ER_UNKNOWN_STMT_HANDLER` and the command can be retried: it did not run.
- **Safety gate, do this first:** try to make a predicted id run the wrong statement. Known risk: SQL-level `PREPARE s FROM …`, also inside a procedure run by `CALL`, consumes ids and lives in the same map. Also probe: 1461 (`max_prepared_stmt_count`), parse errors, `COM_RESET_CONNECTION`, change user, ProxySQL, MaxScale, TiDB. If a wrong statement can run and no simple rule excludes it, stop and report.
- **Also check:** excess or missing bind values. Today the client rejects an excess after PREPARE returns; here the statement would already have run. MySQL accepts excess values when query attributes are on, and MariaDB misreads them. Parameter type hints are not available on the first run either.
- **Expect:** −1 RTT on the first use of each statement per connection: serverless, deploys, many distinct statements.

### A3. Transactions in fewer round trips

- **Deferred BEGIN:** hold `START TRANSACTION` and write it together with the next command. −1 RTT per transaction. A BEGIN error then surfaces on the next command.
- **Batch inside a transaction:** an explicit API that pipelines independent statements, awaits them all, and only then sends COMMIT or ROLLBACK. Statements behind a failed one still run but are rolled back. BEGIN + 3 statements + COMMIT goes from 5 RTT to 2.
- **Expect:** 20% (deferred BEGIN) to 60% (batch) lower transaction latency at 0.5–2 ms RTT, and shorter lock hold times.
- **Could fail on:** implicit commits (DDL) inside a batch, and statements that depend on an earlier result.

### A4. First query in the same flight as the login

Write the first queued command right behind the handshake response instead of after the OK packet. −1 RTT per new connection.

- **Could fail on:** a server that answers with an auth switch or asks for full `caching_sha2_password` authentication would read the query as authentication data and reject the login. Only viable when the previous login to the same host, user and password used fast authentication, with a reconnect as fallback.
- **Safety gate:** show what each server does with the extra packet, and that SQL text never lands in an error log or is replayed twice.

### A5. Cold pool bursts: do not tie a waiter to a connection that is still opening

In `getConnection()` the caller that triggers a new connection waits for that handshake, even if another connection is released meanwhile. Put every waiter in one queue and let opening connections and released ones both serve it (Go's `database/sql` does this).

- **Expect:** lower p99 for 64 concurrent queries on an empty pool, most with TLS.

### A6. `resetOnRelease: true` costs up to two round trips

Each release waits for `COM_RESET_CONNECTION`, which clears the statement cache and marks the client charset unknown, so the next command first runs `SELECT @@character_set_client`. Write the reset, the charset read and the next command in one flight. Off by default, so only for those who enable it.

## B. Bytes and syscalls

### B1. Read into a reusable buffer (`onread`)

Node allocates a 64 KB buffer per socket read and runs the `Readable` machinery for what is often a 300-byte reply. With `net.connect({ onread })`, copy small reads into an exact-size pooled buffer and pass that to the parser, so nothing aliases the shared buffer.

- **Expect:** 1–2 µs per small query, lower RSS, and an end to a tiny BLOB value pinning 64 KB.
- **Could fail on:** TLS upgrade on the same socket, `config.stream`, `pause()`/`resume()`, large results (the extra copy).

### B2. Single write per compressed packet

`writeCompressedFrame` writes the 7-byte header and the body separately: two syscalls and, with `TCP_NODELAY`, possibly two segments. Same for packets over 16 MB. Join or cork them. Small and low-risk.

### B3. zstd instead of zlib

MySQL 8.0.18+ supports `CLIENT_ZSTD_COMPRESSION_ALGORITHM`; Node 22.15+ has zstd built in. **Expect** much lower server and client CPU on compressed large results. Measure against `compress: true` over a bandwidth-limited proxy.

### B4. `CLIENT_DEPRECATE_EOF`

One packet less per result set (not sent today). Alone maybe 2–3% on small queries. Beware: the final OK packet starts with `0xfe`, as a row can.

## C. Fixed cost per query

### C1. Reuse column definitions when the bytes are the same

For a PK read, column definitions are most of the reply and most of the parsing: one `ColumnDefinition` per column, one name string each, then hashing and comparing every field to find the cached row parser. The bytes are identical on every execution. Remember the raw metadata block per statement (or per SQL text), compare with `Buffer.compare`, and on a match reuse the fields and the parser.

- **Expect:** 1–3 µs per small query, more on wide tables.
- **Could fail on:** callers that mutate `fields`; a metadata block split across chunks (fall back); memory held by the saved block.
- **Related:** MariaDB's `CACHE_METADATA` capability lets the server omit unchanged metadata altogether. MySQL's `resultset_metadata=NONE` does not tell the client when the types change, so it is not safe here.

### C2. Promise stack traces without paying on success

`trace: true` (the default) captures a stack on every promise call. **Sized:** 1.2 µs with a shallow stack, 1.9 µs at depth 12; `trace: false` gave +15% on PK reads in November. Instead, make the wrapper an `async` function that awaits the inner promise and captures in its `catch`: V8's async stack traces then include the awaiting callers.

- **Could fail on:** frames that are not `async` (`return pool.query()`), `.then()` chains, custom `Promise` implementations, older Node versions, Bun. Compare real stack outputs side by side, as losing useful frames would be a regression.

### C3. The small-query stack

Individually 1–4%, worth measuring only together:

- `pool.query()` with a free connection: skip the `getConnection` closure and its `nextTick`.
- No per-write callback closure in `write()` (issue #640); the socket's `'error'` event already covers it.
- `Command` extends `EventEmitter`, with `once('end')` and several `emit` calls per query: call internal hooks directly and emit only when someone listens.
- `queryOptions` copies 50 keys per query (**sized:** 70 ns, so low value).
- `ResultSetHeader`: a closure with string-keyed flag lookups and a regular expression on every OK packet.
- `query()` formats the SQL twice whenever the connection is busy, pipelining or not, to cover both escaping modes. **Sized:** 2 µs for a 900-character ORM query. If neither the template nor the result contains a backslash, both modes should give the same text: prove it, then skip the second pass.
- `mayChangeClientCharset` scans every SQL text. **Sized:** 0.2 µs at 900 characters, 20 µs at 100 KB. Cache it per prepared statement.

## D. Cost per row and value

### D1. Row objects as literals

Generated parsers do `const result = {}` followed by one assignment per column; a literal lets V8 allocate the final shape at once. ANALYSIS.md §4 found no gain, apparently on a narrow row. **Sized** (shape only, no decoding):

| Columns | assignments | literal |
| ------- | ----------- | ------- |
| 3       | 7 ns        | 8 ns    |
| 8       | 15 ns       | 9 ns    |
| 20      | 51 ns       | 21 ns   |
| 40      | 90 ns       | 25 ns   |
| 100     | 503 ns      | 56 ns   |

- **Keep:** column order, duplicate names (last one wins), `nestTables`, reserved names, evaluation order.

### D2. Decode a chunk once, then slice

Each string value costs a ~57 ns call into C++ whatever its length. Decode the chunk once with `latin1Slice` and cut values out with `String#slice`, falling back to `utf8Slice` for values with a byte ≥ 0x80. **Sized**, per value: 10–16 bytes 58 → 14 ns, 40 bytes 60 → 23 ns, 80 bytes 64 → 40 ns.

- **Could fail on:** slices of 13+ characters keep the whole chunk string alive, so one retained value could pin 64 KB. Measure retained memory for both "keep all rows" and "keep one value". Small results may not repay the up-front decode.

### D3. Local dates: cache offsets per interval, not per hour

`local_date.js` proves an offset per wall-clock hour. With timestamps spread over years almost every value misses; `proveHourOffset` was 35% of client CPU on wide rows, and `timezone: 'Z'` took Node `execute()` from 4.9 to 2.0 µs per row. Cache per DST-stable interval instead: `Temporal`'s `getTimeZoneTransition` gives exact transitions where it exists (Node 26); elsewhere prove a day, and make a miss no slower than the plain constructor.

- **Expect:** up to 2× on date-heavy rows for everyone on the default `timezone: 'local'`.
- **Must hold:** the 31-zone comparison with the constructor from the September round.

### D4. Reuse repeated values in a column

Status, country, currency and enum columns repeat. Keep each column's last bytes and string, and reuse the string when the bytes match; switch off per column after a run of misses. Saves the decode and the memory of every duplicate.

### D5. A tight loop for rows

Every row goes through `handlePacket` → sequence check → `Command.execute` → `isError` → `Query.row` → `isEOF`. While a command is reading rows, let the packet parser call a row loop directly. Then inline the binary integer reads in generated code with a local offset instead of `packet.readInt32()`.

- **Expect:** 10–20% on scans; more for narrow rows.

### D6. Streaming large results

`.stream()` uses the default `highWaterMark` of 16 rows; each pause clones every remaining packet of the chunk into `_paused_packets`. Compare rows/s with the buffered query, then stop the parser mid-chunk instead of cloning, and try a larger default `highWaterMark`.

- **Expect:** 2× or more for exports, if the cloning shows up in a profile.

### D7. Bulk parameters in `execute()`

1000 rows × 5 columns: 0.76 ms vs 0.59 ms through `query()` and 0.18 ms for Bun.SQL. One object per parameter plus `integerHint`, then byte-by-byte `writeUInt8`. Encode plain numbers, strings and dates in one pass with direct index writes.

## Already refuted or out of scope

- Pool connections' configuration copy (`Object.create` with descriptors) being a slow dictionary object: **refuted**, it has fast properties and `queryOptions` costs the same 70 ns.
- WebAssembly or worker-thread decoding, send-buffer pools, `Object.create(config)` options: see ANALYSIS.md §4, §5 and §7.

## E. Second pass: ideas the first list missed

Scripts for the sized items are in `hypotheses-probes/`.

### E1. Do not stall a pipeline on cold or closing statements

`_writePipelinedCommands` stops at the first command it cannot send. An `execute()` whose PREPARE is still in flight is one, and so is `COM_STMT_CLOSE`, although the server never replies to it. One new or evicted statement therefore holds back everything queued behind it. Send CLOSE as part of the pipeline, and remove the stall for first-time statements with A2 if it passes its gate.

- **Measure:** pipelined PK reads mixed with 1%, 5% and 20% first-time statements, and a statement cache smaller than the working set.
- **Must hold:** commands on one connection keep their order.

### E2. Answer API requests without building objects

Many list endpoints read rows and immediately call `JSON.stringify`. An opt-in result mode could write JSON bytes straight from the wire. **Sized:** 50 rows × 8 columns, objects plus `JSON.stringify` 32 µs, direct 11 µs, identical output. The probe has ASCII text and integers only: no escaping, dates, JSON columns or NULLs.

- **Expect:** 2–3× less CPU for that endpoint, and far less garbage. This is new API, so it needs the maintainer's interest before more than a prototype.

### E3. Compile a row parser only once it is hot

Every distinct result shape compiles a class with `new Function` on first use. **Sized**, time to first result: 8 columns × 1 row 56 µs compiled, 3 µs static; 40 columns × 1 row 133 µs vs 11 µs; the two break even near 200 rows. Start each shape on the static parser and compile after a number of rows.

- **Expect:** faster cold starts, and no compile storm for dynamic `SELECT` lists.
- **Must hold:** identical output from both parsers (`STATIC_PARSER=1` suite). Benchmarks normally use one hot shape, so also run 200 distinct ones.

### E4. Load less at startup

`require('mysql2/promise')` takes 28 ms and loads 110 modules (**sized**, warm file cache). Single modules loaded alone: `constants/errors.js` 5 ms, `aws-ssl-profiles` 3.5 ms, `iconv-lite` 1.7 ms. Load server-side commands, binlog, auth plugins, iconv and the error table on first use.

- **Expect:** 10–15 ms off a serverless cold start, on slower CPUs more.

### E5. Cheaper statement cache hits

Each `execute()` builds a key string from the options and the whole SQL, which must be flattened and hashed every time, and allocates a `Prepare` command even when the statement is cached. **Sized:** key and lookup 107 ns at 60 characters, 214 ns at 900, 377 ns at 2000; using the SQL string itself as the key, 9 ns, as V8 keeps its hash. That holds for SQL literals; SQL built per call is hashed once either way.

- **Expect:** 0.2–0.5 µs per `execute()` together with skipping the `Prepare` object.

### E6. Share one DNS lookup between connections

Every connection runs its own `dns.lookup`, on a thread pool of 4. A cold pool of 16 does 16 identical lookups in 4 rounds. Share the lookup that is in flight; never cache beyond it, as RDS failover relies on DNS changing.

- **Measure:** cold burst with a resolver delay of 1, 5 and 20 ms. Include in A5.

### E7. Large parameters without copying

`toPacket` copies a 1 MiB `Buffer` parameter into a new packet. Write the header and the caller's buffer with one `writev` instead.

- **Could fail on:** a caller that changes the buffer before it is flushed, compression, packets over 16 MB.

### E8. SIMD through what Node already ships

JavaScript has no SIMD, but `isAscii`, `latin1Slice`, `utf8Slice`, `Buffer.compare` and `indexOf` are vectorised natively. Two uses: C1 (compare metadata blocks) and D2 (one `isAscii` per row or chunk replaces the per-byte scan). NULL (`0xfb`) and long length prefixes are not ASCII, so a whole-chunk check will often fail. Only if D2 wins and the scan shows up in its profile: try a small WASM SIMD routine that returns a bitmap of non-ASCII bytes.

### E9. Garbage collector settings

Row objects from a large result outlive the young generation and are copied twice. Measure scans with `--max-semi-space-size` at 16, 32, 64 and 128 MB. If the gain is large this is documentation, not code.

### E10. Socket options

`TCP_NODELAY` and keep-alive are already set; Node exposes no buffer-size, quick-ACK, Fast Open or TLS early-data controls, so there is little left here. Measure only a Unix socket against loopback TCP, for the docs.

## F. Turning bytes into values: are the old rules still true?

Creating numbers, dates, strings and objects is the largest cost per row. The driver's answers are custom `Buffer` to value parsers and lazy decoding, and both date from much older V8 releases. They were re-measured on Node 14 to 26 (arm64, one fresh process per case, best of 7; another session was loading the machine, so trust ratios more than absolute numbers). Scripts: `folklore.js`, `materialise.js`, `bigint-digits.js`, `lazy-row.js`. x64 is not measured.

ns per value, using the driver's real `Packet` methods:

| Value              | Method             | 14  | 18  | 20  | 22  | 24  | 26     |
| ------------------ | ------------------ | --- | --- | --- | --- | --- | ------ |
| integer, 8 digits  | driver             | 21  | 21  | 22  | 18  | 16  | 15     |
|                    | `Number(string)`   | 110 | 59  | 63  | 60  | 61  | 75     |
| integer, 13 digits | driver             | 32  | 33  | 34  | 27  | 18  | **51** |
|                    | `Number(string)`   | 127 | 76  | 86  | 78  | 69  | 87     |
| `1234.56`          | driver             | 21  | 21  | 21  | 15  | 18  | 16     |
|                    | `Number(string)`   | 141 | 86  | 95  | 86  | 66  | 85     |
| DATETIME, local    | driver             | 96  | 91  | 91  | 90  | 84  | 94     |
|                    | `new Date(string)` | 315 | 264 | 280 | 268 | 261 | 304    |
| text, 8 bytes      | driver             | 23  | 27  | 22  | 21  | 20  | 21     |
|                    | `utf8Slice`        | 86  | 55  | 62  | 41  | 44  | 63     |
| text, 20 bytes     | driver             | 91  | 69  | 69  | 44  | 46  | 67     |
|                    | `utf8Slice`        | 88  | 62  | 64  | 42  | 45  | 62     |

| Rule                                        | Verdict                                                                                 |
| ------------------------------------------- | --------------------------------------------------------------------------------------- |
| Parse numbers without a string              | **Still right**, 3–5× at 8 digits, but only 1.7× at 13 digits on Node 26.               |
| Parse dates without a string                | **Still right**, about 3× on every version.                                             |
| `fromCharCode` for up to 8 ASCII bytes      | **Still right**, 2–4×.                                                                  |
| Custom decoding of longer strings           | **No longer relevant**: the driver already calls the native slice. D2 is the next step. |
| Lazy decoding                               | **Right when little is read.** See F3.                                                  |
| Literal rows are no faster (ANALYSIS.md §4) | **Outdated**: at 40 columns 3–4× faster on every version from 14 to 26. See D1.         |

On Bun 1.4.0 the number and date rules hold too (2–4×); the short-string shortcut is worth only 6–20%.

### F1. Parse four digits at a time

`r = r * 10000 + (b[o] * 1000 + b[o+1] * 100 + b[o+2] * 10 + b[o+3] - 53328)`. **Sized**, results kept in an array:

| Digits | Node 22: loop, groups | Node 24   | Node 26    |
| ------ | --------------------- | --------- | ---------- |
| 8      | 16 → 5 ns             | 13 → 5 ns | 13 → 5 ns  |
| 10     | 12 → 6 ns             | 13 → 6 ns | 33 → 8 ns  |
| 13     | 26 → 8 ns             | 18 → 7 ns | 49 → 12 ns |

Node 26 made the digit loop about 2.7× slower once a value no longer fits a small integer: BIGINT ids, millisecond timestamps. The same shows in 12-character decimals (25 → 59 ns). Apply it to `parseInt`, `parseIntNoBigCheck` and the digits of `parseFloat`.

- **Must hold:** the same results for every length, sign and `supportBigNumbers` setting, with the existing switch to `Number(string)` for long values.

### F2. Remember the last day of a date column

Neighbouring rows often share a date. Keep the last year-month-day and its day number, and add only the time. **Sized**, UTC: 74 → 45 ns on Node 26, with rows a minute apart. Use with D3, which solves the local-time part. A new `Date` is created every time, as `Date` is mutable.

### F3. Lazy rows as an option

Return rows whose getters decode a column when it is read. **Sized**, 40 text columns on Node 26, ns per row: 2 columns read 2227 → 520, 10 read 2327 → 901, all 40 read 2155 → 2489.

- **Must hold:** opt-in only. Getters on a prototype change `Object.keys`, spread, `JSON.stringify` and equality, and a row keeps its network buffer alive. Selecting fewer columns in SQL beats it whenever that is possible.

### F4. Native string calls got slower in Node 26

`utf8Slice` takes about 42 ns on Node 22, 44 on 24 and 62 on 26. Crossing into C++ once per chunk instead of once per value (D2) therefore matters more on current Node: 62 → 15 ns at 10 bytes, 66 → 24 ns at 40 bytes.

### Rule for the validation

Measure every per-value change on Node 20, 22, 24 and 26 and on Bun, not on one version. A change that wins on one and loses on another is inconclusive, and nothing may break on Node 14.

## Ranking by lever

Ordered by expected effect on a typical production app, where a round trip costs 0.2–2 ms and client CPU per query 10–50 µs.

| Rank | Lever                   | Ideas                                 | Who benefits                              |
| ---- | ----------------------- | ------------------------------------- | ----------------------------------------- |
| 1    | Fewer round trips       | A1, A3, A2, E1, A4, A5 + E6, A6       | everyone; most across availability zones  |
| 2    | Work that is not needed | C1, C2, E2, E3, E5, E4, B4            | every query; E3 and E4 for serverless     |
| 3    | Less garbage            | D1, D2, D4, B1, D6, E7, E9            | lists, reports, exports                   |
| 4    | Better algorithms       | D3, D7, C3 (double formatting)        | date columns, bulk writes                 |
| 5    | Cheaper network writes  | A1's coalescing, B2, B3, E10          | pipelined and compressed connections      |
| 6    | Cache friendliness      | D5, B1 (one warm buffer), many shapes | scans; apps with hundreds of query shapes |
| 7    | SIMD                    | E8, inside C1 and D2                  | text-heavy results                        |

Cache friendliness has a blind spot in all harnesses: they run one query shape, so every call site stays monomorphic. Run the PK and list scenarios with 1, 20 and 200 distinct shapes, on the baseline too.

## Suggested order

1. **Gates first** (cheap, can kill an idea): A2 and A4 protocol probes.
2. **Largest expected gain:** A1, then A3, E1, C1, C2, D3.
3. **Cheap with a sized win:** D1, E5, E3, E4, B2, C3's double formatting.
4. **Needs care:** D2 with E8, D4, D5, B1, A5 with E6.
5. **Narrower audience:** D6, D7, B3, A6, B4, E2, E7, E9, E10.
6. **Stack:** put every winner together and measure the sum, since they overlap.
