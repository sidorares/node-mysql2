# Performance hypotheses after pipelining (December 2026)

Ideas from an audit of `lib/` at e570bb1cf (3.27.0), the MySQL and MariaDB server sources, and the earlier rounds in [ANALYSIS.md](ANALYSIS.md) and [../realworld/RESULTS-2026-12.md](../realworld/RESULTS-2026-12.md). **Nothing here is validated unless marked "sized"**, meaning a quick micro-benchmark on Node 26.13 that only says the idea is worth a real test.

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

## Suggested order

1. **Gates first** (cheap, can kill an idea): A2 and A4 protocol probes.
2. **Largest expected gain:** A1, then C1, C2, D3.
3. **Cheap with a sized win:** D1, B2, C3's double formatting.
4. **Needs care:** D2, D4, D5, B1, A5, A3.
5. **Narrower audience:** D6, D7, B3, A6, B4.
6. **Stack:** put every winner together and measure the sum, since they overlap.
