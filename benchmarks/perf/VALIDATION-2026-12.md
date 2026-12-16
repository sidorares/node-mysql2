# Validation of the December 2026 performance hypotheses

Every hypothesis in [HYPOTHESES-2026-12.md](HYPOTHESES-2026-12.md) (A–F) was checked, under its ground rule (no loss of correctness or security; expensive paths may only get an opt-out), against the unmodified `master` at e570bb1cf (3.27.0 plus the sql-escaper bump). Each prototype is one local commit on its own `perfval/<id>` branch, cut from `perfval/base`. Nothing was pushed.

## Summary

The gain column is the change in client CPU per operation, or in latency or throughput where the column says so. Unless noted, the realworld cells use 64 callers on a pool of 16, mysql2 `execute()`, Node 26.13, and a host-native MySQL 8.0.32.

| Id                                 | Verdict                                            | Gain in real scenarios                                                                                        | Correctness and security                                                                                                    | Risk found                                                                             | Effort |
| ---------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------ |
| A1 pool pipelining                 | **Confirmed**, opt-in                              | PK +125% ops (CPU 20.9 → 9.6 µs), web +65%, list50 +26%, insert +23%; 3.4–3.9× at 0.5–2 ms RTT                | Default path unchanged; ordering per connection kept; Node 14 fixed (`perf_hooks`)                                          | Slow neighbours need the cost classifier; worse p99 at 0.5% 50 ms sleeps (2.6 → 10 ms) | L      |
| A2 predicted statement id          | Inconclusive: protocol confirmed, no lib prototype | First `execute()` −1 RTT (2 ms RTT: 4.49 → 2.27 ms)                                                           | Gate passes only with _highest id + 1_ and a client-side placeholder count; "latest + 1" ran the wrong statement on a proxy | Bind count must match the placeholders                                                 | M–L    |
| A3 transactions in fewer RTT       | **Confirmed**, new API only                        | BEGIN + 3 + COMMIT: 5 → 2 RTT, −60% at 2–10 ms RTT                                                            | `beginTransaction()` unchanged; batch rolls back on any failure; session-neutral DML only                                   | Deferred BEGIN not built (would autocommit after a failed BEGIN)                       | M      |
| A4 query in the login flight       | **Dropped** (ground rule)                          | Would save 27–39% of connect + first query                                                                    | Rejected early logins count as failed logins and lock accounts                                                              | Server-side lockout                                                                    | –      |
| A5 one waiter queue                | **Refuted**                                        | p50/p99 unchanged                                                                                             | –                                                                                                                           | –                                                                                      | –      |
| A6 `resetOnRelease` in one flight  | Sized only                                         | Upper bound: −76% of PK and web throughput at 2 ms RTT is the reset's cost                                    | Needs A2                                                                                                                    | –                                                                                      | M      |
| B1 `onread` buffer                 | **Confirmed**, small                               | PK −4.8% CPU pooled, −7.3% one caller                                                                         | Byte stream unchanged; TLS keeps the old path                                                                               | No memory gain                                                                         | S–M    |
| B2 one flush per compressed frame  | **Confirmed**, `compress: true`                    | PK −5…−8% CPU, web −6.9%                                                                                      | Bytes on the wire identical                                                                                                 | –                                                                                      | S      |
| B3 zstd                            | Inconclusive: micro                                | zstd-3 compresses 5–9× faster, decompresses 15–30% faster                                                     | Not built                                                                                                                   | Node 22.15+                                                                            | M      |
| B4 `CLIENT_DEPRECATE_EOF`          | Not prototyped                                     | Ceiling about 1%                                                                                              | –                                                                                                                           | `0xfe` ambiguity                                                                       | M      |
| C1 reuse column definitions        | **Refuted** as built                               | 1 shape: replay PK −18%, pooled 0…+4%; 20–200 shapes: **+4…+23% CPU**                                         | Per-result field copies keep results independent (needed for the rule)                                                      | MRU of 8 misses with many shapes; copy cost eats the gain                              | –      |
| C2 lazy promise stacks             | **Confirmed**, opt-in `trace: 'async'`             | PK +18…+25% ops at 1–200 shapes, list50 +5…+7%                                                                | Default stacks byte-identical to base; opt-in loses non-async frames                                                        | –                                                                                      | S      |
| C3 small-query stack               | **Refuted**                                        | ±1%                                                                                                           | Fuzz: 0 violations                                                                                                          | –                                                                                      | –      |
| D1 row literals                    | **Inconclusive** (version-dependent)               | Node 20 −12.8%, 22 −5.8%, 24 −2.2%, 26 0% on 5k-row wide scan; Node 26 10k scan **+40%**                      | Output identical                                                                                                            | V8 pretenuring heuristic                                                               | –      |
| D2 decode a chunk once             | **Refuted**                                        | Node 24 text −5%; Node 26 wide +3.4%, Bun +4…+7%; scan10k +11.8%                                              | Output identical                                                                                                            | Retains 11 KB per kept value                                                           | –      |
| D3 local dates per day             | **Confirmed**                                      | wide100 `execute()` +127% (Berlin); date scans −1…−5% on Node 20–26 and Bun                                   | 32 zones × 3.6M instants identical; 8 zones × 1.6M wire values with F2                                                      | –                                                                                      | S      |
| D4 reuse repeated values           | **Refuted** for the scenarios                      | Micro only (9–32 bytes)                                                                                       | –                                                                                                                           | –                                                                                      | –      |
| D5 tight row loop                  | Not prototyped                                     | Ceiling 8–9% of scan CPU                                                                                      | –                                                                                                                           | –                                                                                      | M      |
| D6 streaming without clones        | **Refuted**                                        | Clones 1.14M → 33, rows/s unchanged                                                                           | Checksums identical                                                                                                         | –                                                                                      | –      |
| D7 bulk parameters                 | **Confirmed**                                      | bulk1000 +60% ops, CPU 842 → 514 µs                                                                           | Byte-identical over 200k cases                                                                                              | –                                                                                      | S–M    |
| E1 closes inside the pipeline      | **Confirmed** (closing part)                       | 64 callers, one pipelined connection, 5% new statements: +16% ops locally, +65% at 2 ms RTT; 20%: +19% / +79% | Order kept: COM_STMT_CLOSE has no reply and goes out in queue order                                                         | Cold part is A2                                                                        | S      |
| E2 JSON straight from the wire     | Sized only (new API)                               | 50 × 8 rows: 31.3 → 10.7 µs                                                                                   | Probe has no escaping, NULLs, dates or JSON                                                                                 | Needs maintainer interest                                                              | L      |
| E3 compile when hot                | **Refuted**                                        | 200 shapes: +11…+36% CPU; first use 52 → 3 µs                                                                 | Static parser output identical                                                                                              | Static parser 2–4× slower per row                                                      | –      |
| E4 lazy requires                   | Confirmed, tiny                                    | `require('mysql2')` 26.0 → 25.1 ms (−0.4…−0.9 ms), 8 fewer modules                                            | Same exports (getters for `authPlugins` and `BinlogDump`)                                                                   | The rest is loading 95 `lib` files                                                     | S      |
| E5 statement key                   | **Refuted** in scenarios                           | Key 96 → 9 ns at 60 chars; pooled cells within noise                                                          | Variant options kept in their own cache                                                                                     | –                                                                                      | –      |
| E6 shared DNS lookup               | **Confirmed** (modelled resolver)                  | 64-connection cold burst: 109 → 30 ms at 5 ms DNS, 355 → 47 ms at 20 ms                                       | Only the lookup in flight is shared, nothing cached                                                                         | Shared result array                                                                    | S      |
| E7 large parameters without a copy | Sized only, opt-in                                 | 1 MiB: copy 180 of 514 µs client CPU, wall 4.8 ms unchanged                                                   | Caller could mutate the buffer before the flush                                                                             | –                                                                                      | M      |
| E8 SIMD via natives                | Covered by C1 and D2                               | –                                                                                                             | –                                                                                                                           | –                                                                                      | –      |
| E9 `--max-semi-space-size`         | **Refuted** on Node 26                             | 10k scan: 16–128 MB cost +1…+10% CPU against the default                                                      | –                                                                                                                           | –                                                                                      | –      |
| E10 Unix socket                    | Docs                                               | PK one connection: +59% ops, −26% CPU; 10k scan −14% (macOS)                                                  | –                                                                                                                           | –                                                                                      | –      |
| F1 four digits per step            | **Confirmed** (integers)                           | Integer scan: Node 20 −9.4%, 22 −8.6%, 24 −8.1%, 26 −22.7%, Bun −1.0% CPU                                     | 375k fuzz cases identical on Node 26, 14, Bun; new unit test                                                                | Float variant lost on most runtimes, dropped                                           | S      |
| F2 last day of a date column       | **Confirmed** (with D3)                            | Date scan: Node 24 −12.1%, 26 −13.8%, Bun −13.2%; Node 20/22 equal to D3                                      | Identical in 8 zones incl. Lord Howe, Apia, Casablanca, invalid dates                                                       | –                                                                                      | S      |
| F3 lazy rows                       | Sized only, opt-in                                 | 2 of 40 columns read: 3.6× faster; all 40: −15%                                                               | Changes `Object.keys`, spread, JSON; pins the buffer                                                                        | –                                                                                      | M      |
| F4 native string cost              | Folded into D2                                     | D2 still loses on Node 26 and Bun                                                                             | –                                                                                                                           | –                                                                                      | –      |

## Method and noise floor

- **Instrument.** A private, host-native `mysqld` 8.0.32: no Docker NAT, its own datadir, port 3330. The client runs on the same host on Node 26.13.0. Docker-hosted MySQL and the local Node image (amd64 under emulation) were too noisy for client CPU work and were used only for the protocol gates.
- **Variants.** Each branch is exported to its own directory (`lib`, `index.js`, `promise.js`, plus the benchmarks from e570bb1cf). Every run is a fresh process. Variants rotate and reverse order each repetition: base, then an identical control copy (`ctl`), then the candidate. Medians of 3–6 repetitions are reported.
- **Realworld.** `benchmarks/realworld/bench.mjs` scenarios with `--opt` pass-through. The headline metric is client CPU per operation where throughput is bound by the server.
- **Replay.** `benchmarks/perf/replay-rw.js` (new) captures the realworld shapes (pk, list50, wide100, scan10k, each in query and execute mode) and replays the receive path through a fake connection. Replay repeats the same rows, so it cannot show D3 or anything keyed by buffer identity (D2).
- **Latency.** Small proxies with hrtime-polled deadline queues add 0.5, 2 and 10 ms RTT in front of the same server.
- **Noise floor.** `ctl` sits within ±2% of base on pool cells and within 0.5–1% on replay. Query-mode list50 and web cells are bimodal in CPU for every variant, including base against `ctl` (−27%), probably from scheduling across P and E cores. Those cells are judged by throughput.
- **Many shapes.** `shapes.js` runs pooled PK and list50 with 1, 20 and 200 distinct statement texts (different column aliases, so distinct result metadata), base and control included.
- **Runtimes.** Per-value changes (D1–D3, F1, F2) ran on Node 20.20, 22.23, 24.12, 26.13 and Bun 1.4.5, and every branch was smoke-tested on Node 14.21. The Bun results in sections C and D from before 2026-12-15 were taken on Bun 1.4.0, which the user upgraded to 1.4.5 mid-run; all C1 numbers here were re-measured after the upgrade on a quiet machine.
- **Safety gates** (A2, A4). Raw-protocol probes in `hypotheses-probes/`, run against MySQL 5.7, 8.0, 8.3 and 9.x, MariaDB 10.6 and 11.8, TiDB, ProxySQL and MaxScale.

## A. Round trips

### A1. Pool dispatch onto busy connections: confirmed (opt-in)

Branch `perfval/a1`. With `poolPipelining: true` and `pipelining > 1`, `pool.query()` and `pool.execute()` stop checking out an exclusive connection for statements the pool has learned are fast. Those statements are queued behind commands already running on a shared connection. Unknown or slow statements still take an exclusive connection, and their cost is recorded: one slow run marks the statement slow at once, and fast runs bring it back down by EWMA. `getConnection()` waiters are served first, and a sharable statement never waits behind an exclusive one.

- 64 callers, pool 16, `poolMode: 'concentrate'`, `poolFastMs: 5`:
  - PK +125% (20.9 → 9.6 µs CPU, p99 1.82 → 1.16 ms);
  - web +65%, list50 +26%, insert +23%;
  - wide100 unchanged (learned as slow), tx unchanged (uses `getConnection`);
  - one caller −2% (noise);
  - query mode: PK +114%, web +80%.
- At RTT: PK 3.4× at 0.5 ms and 3.9× at 2 ms; web 2.5× and 3.9×; list50 +28% and 3.1×.
- `spread` mode is weaker (PK +70%). `concentrate` without a cost classifier collapses when 5% of statements sleep (5.5k → 0.7k PK/s, p99 264 ms).
- Slow neighbours with `poolFastMs: 5`:
  - 0.1% sleeps: PK 49k → 122k/s, p99 1.7 → 0.9 ms;
  - 0.2% scans: +55%, p99 10.9 → 8.7 ms;
  - worse at 0.5% 50 ms sleeps (p99 2.6 → 10 ms) and 1% scans (p99.9 25 → 33 ms);
  - `poolFastMs: 1` is too tight (list50 flips between modes, p99 20 ms).
- `getConnection()` is not starved (p99 wait 2.65 → 0.34 ms under the same load).

### A2. Predicted statement id: protocol confirmed, lib prototype not built

The gate passed on 9 endpoints, under three rules:

- Predict the highest id ever seen on the connection, plus one; no other prediction rule passed the gate.
- Send exactly as many values as there are placeholders, counted on the client.
- Treat "unknown statement" (1243, or 1105 on TiDB) as a miss. Statements made by SQL-level `PREPARE`, directly or inside `CALL`, are never reachable by id.

On MariaDB the counter carries across connections through the thread cache, so the first guess on a new connection misses (harmlessly).

Through the latency proxy on MySQL 8.0.32, PREPARE and EXECUTE in one write cut the first execution from 2 RTT to 1. That is 0.18 → 0.10 ms locally, 1.39 → 0.73 ms at 0.5 ms RTT, 4.49 → 2.27 ms at 2 ms, and 20.65 → 10.39 ms at 10 ms, with 0 misses in 160 predictions.

The lib prototype was not built. `Execute` would have to write before the prepare reply, swallow a miss and resend, and count placeholders on the client before sending. The gain also only reaches uncached statements: new connections, or statement-cache churn beyond `maxPreparedStatements`. Steady-state realworld scenarios would not change.

### A3. Transactions in fewer round trips: confirmed (batch API)

Branch `perfval/a3`. `connection.transactionBatch([{ sql, values }], cb)` writes START TRANSACTION and the statements in one flight. The pipelining gate is lifted for the batch's own commands only. After all results arrive, it sends COMMIT, or ROLLBACK if any statement failed. Only session-neutral DML is accepted, so no implicit commit can happen inside a batch.

| RTT       | BEGIN, 3 statements, COMMIT, sequential | batch    |
| --------- | --------------------------------------- | -------- |
| 0 (local) | 0.65 ms                                 | 0.43 ms  |
| 0.5 ms    | 3.70 ms                                 | 1.47 ms  |
| 2 ms      | 11.44 ms                                | 4.57 ms  |
| 10 ms     | 52.06 ms                                | 20.84 ms |

With a failing statement in the middle, the batch rolled back: 0 rows were added and no transaction was left open. Pipelining as shipped in #4707 gives nothing here: awaited, unawaited-BEGIN and `Promise.all` forms all cost 5 RTT, because pipelining stops while a transaction is open. Deferred BEGIN alone was not built. If BEGIN failed, the pipelined statement behind it would run in autocommit, and that silent loss of atomicity needs its own design. The `tx` scenario awaits each statement, so it only benefits if rewritten to the batch form.

### A4. First query in the login flight: dropped under the ground rule

An early query works when the login needs no extra round trip:

- native password on MySQL 5.7, MariaDB, TiDB, ProxySQL and MaxScale;
- cached `caching_sha2_password` on MySQL 8+, including over TLS.

Otherwise the server rejects the login, and the query neither runs nor reaches any log. But MySQL 8 counts each rejected early login as a failed login: an account with `FAILED_LOGIN_ATTEMPTS 2` was locked. A "fast login seen" check would only narrow this: a password change, a cache flush on the server, or a new replica behind the same name still turns the early query into a counted failed login. An option does not make that acceptable, so A4 is dropped.

Sizing on MySQL 8.0.32 (connect, then the first query): the query is 27% of the total locally, 34% at 0.5 ms, 38% at 2 ms and 39% at 10 ms RTT (2 ms: 3.78 ms connect + 2.27 ms query). That is what A4 would save, per new connection.

### A5. Cold pool bursts: refuted

Branch `perfval/a5`. Opening connections and released ones serve the same waiter queue. The test was 64 concurrent queries on an empty pool, 8 rounds per run, 3 runs, with limits 16 and 64, plain and TLS, at 0 and 2 ms RTT. p50 and p99 stay within run-to-run spread in every cell; for example, TLS with limit 64 at 2 ms gives p99 52.5–53.7 ms against 50.1–52.5 ms. Handshakes finish together. The cold TLS burst is bound by client CPU (64 handshakes, p50 about 35 ms), and the TLS session resumption from the September round addresses that.

### A6. `resetOnRelease` in one flight: sized only

At 2 ms RTT, `resetOnRelease: true` cuts PK throughput from 7467 to 1792 ops/s (−76%) and web from 3530 to 820 (−77%). The reset clears the statement cache, so every operation pays the reset, the charset read, a re-prepare and the execute. A single flight would need A2's prediction to hide the re-prepare, so this was not prototyped. The upper bound is large, but only for users who enable the option.

## B. Bytes and syscalls

### B1. Read into a reusable buffer: confirmed, small

Branch `perfval/b1`. Non-TLS TCP sockets use `net.connect({ onread })` with a 64 KB per-connection buffer, and each read is copied into an exact-size buffer.

- PK −4.8% CPU (pooled) and −7.3% (one caller): about 1–1.9 µs per query, as expected.
- list50, scan10k and 1 MB BLOB reads unchanged.
- No memory gain: 2000 retained tiny BLOB values take about 392 KB on both base and B1, because Node 26 already shrinks each read buffer to its size. A tiny value pinning 64 KB does not happen on Node.
- TLS and `config.stream` keep the old path. Supporting TLS would need the `onread` hook to survive the upgrade.

### B2. One flush per compressed frame: confirmed, compressed connections only

Branch `perfval/b2`. `cork()`/`uncork()` around the 7-byte header and the body.

- With `compress: true`: pooled PK −5.3% and −8.3% CPU in two runs (+3.7% and +7% ops), web −6.9% (+7.9% ops).
- One caller and insert unchanged.

### B3. zstd: inconclusive (micro only)

Not prototyped end to end. That needs the capability flag, the level byte in the handshake response, and Node 22.15+ for `zlib.zstd*`. On captured result bytes (64 KB frames), zstd level 3 against zlib's default:

| Payload                    | zlib ratio, compress / decompress | zstd-3 ratio, compress / decompress |
| -------------------------- | --------------------------------- | ----------------------------------- |
| scan10k, 0.9 MB            | 4.16, 12.6 / 1.5 ms               | 4.30, 2.6 / 1.1 ms                  |
| wide100, 0.1 MB            | 3.43, 1.1 / 0.2 ms                | 3.61, 0.3 / 0.1 ms                  |
| 100k × 10 columns, 11.2 MB | 3.84, 225 / 17.1 ms               | 6.75, 24.8 / 14.9 ms                |

The large saving is on compression, which falls mostly on the server for results. Client decompression is 15–30% cheaper. A bandwidth-limited end-to-end run is still owed.

### Bun's faster decompression (user request)

`zlib.inflateSync` and async `inflate` on the scan10k result bytes, Bun against Node 26.13, µs per call, best of 3 processes:

| Payload            | Node 26.13 | Bun 1.4.0 | Bun 1.4.5 |
| ------------------ | ---------- | --------- | --------- |
| 300 B sync         | 4.5–5.1    | about 5   | 3.2–3.3   |
| 4 KB sync          | 9.6–9.7    | about 10  | 8.8–9.0   |
| 16 KB sync         | 20–21      | 20–24     | 21.7–22.0 |
| 64 KB sync         | 81–82      | 85–90     | 81.6–83.4 |
| 64 KB frame, async | 29.8–31.5  | 32.7–37.8 | 28.0–29.2 |

Bun 1.4.0 was no faster than Node. Bun 1.4.5 is about 35% faster on small frames and about 20% faster than 1.4.0 on the async path, slightly ahead of Node. mysql2 inflates frames up to 16 KB synchronously, so the small-frame gain is the one it sees. With mysql2 `compress: true` (pooled PK 64/16, and scan10k 8/8), the cost of compression over a plain connection:

|                       | Node 26.13             | Bun 1.4.5             |
| --------------------- | ---------------------- | --------------------- |
| PK, CPU per query     | 21.2 → 46.1 µs (+118%) | 16.0 → 25.5 µs (+59%) |
| scan10k, CPU per scan | 10.9 → 13.1 ms (+20%)  | 7.0 → 7.6 ms (+8%)    |

B2 still applies on both: PK −7.9% CPU on Node, −8.2% on Bun.

### B4. `CLIENT_DEPRECATE_EOF`: not prototyped

A replayed PK reply costs 2.6 µs for about 12 packets, about 0.2 µs per packet. Dropping one packet per result set is worth about 1% of a 20 µs pooled PK query, less once C1 lands. The `0xfe` OK-versus-row ambiguity makes this a medium change for a small gain.

## C. Fixed cost per query

### C1. Reuse column definitions: refuted as built

Branch `perfval/c1`. Each connection keeps a most-recently-used list of 8 raw metadata blocks (the column-definition packets with their headers, copied once). A new result whose column packets start a byte-identical block (one `Buffer.compare` inside the current chunk) skips building `ColumnDefinition` objects and hashing for the parser cache.

- The first design keyed entries by SQL text and regressed query mode by 13% on PK, with +50 MB RSS, because inlined values make every SQL text unique. Keying by bytes fixed that.
- The first byte-keyed version shared field objects between results of the same shape: replay PK −33%, realworld PK +7…+9% ops. Under the ground rule a caller that changes `fields[0].name` must not change a later result, so each result now gets its own copy. The copies share `ColumnDefinition.prototype`; `instanceof`, `Object.keys`, `util.inspect` and `JSON.stringify` match normally parsed fields (only the private `_buf` points at the saved block).
- With copies: replay PK −18%; realworld at one shape: pooled `execute()` PK −0.3%, `query()` PK +3.1%, list50 +1%, one caller −4…−12% CPU.
- With 20 and 200 distinct shapes the list of 8 misses, and every miss pays the comparison and a copy: `execute()` PK **+11.3% / +4.4% CPU**, `query()` PK **+23.1% / +12.6%**, list50 +3…+5%.

A keyed lookup (hash of the block) and a larger cache might recover the single-shape gain without the many-shape loss, but as built it loses on realistic apps.

### C2. Promise stacks without paying on success: confirmed, opt-in

Branch `perfval/c2`. With `trace: 'async'` the promise wrappers `await` the inner promise in an `async` helper and capture the caller stack only in its `catch`. The default (`trace: true`) is untouched: a script that fails queries from eight caller styles prints byte-identical stacks on base and on the branch. Custom `Promise` implementations keep eager capture.

- `trace: 'async'` against the default, pooled, 64 callers: PK +17.7…+18.0% ops (−14% CPU) at 1, 20 and 200 shapes in `execute()`; `query()` +15…+25%; list50 +5…+7%.
- What the option gives up, on Node 18–26: functions that only `return pool.query()` without awaiting, and the callback line inside a `.then()`. Bun loses more (a `.then()` chain keeps no user frames).

### C3. The small-query stack: refuted on realworld

Branch `perfval/c3`, four items together:

- a single format pass when neither the template nor the result contains a backslash;
- direct dispatch for `pool.query()`/`pool.execute()` on a free connection;
- one shared write callback per connection;
- the client-charset scan cached per prepared statement.

The single-pass rule is proven by a 300k-case fuzz: every case where the two modes differ has a backslash in the default-mode text, so there are 0 violations. Realworld cells stay within ±1%. The one exception is query mode on a single shared connection, at −2.5% CPU. The realworld SQL is short, and a pool of 16 with 64 callers rarely has a free connection, so the free-connection path is seldom taken.

## D. Cost per row and value

### D1. Row literals: inconclusive (depends on the V8 version)

Branch `perfval/d1`. Output is identical across `typeCast` (function, false), `nestTables`, `rowsAsArray` and duplicate names.

- Replay: PK and list50 −0.4…−1.9% (noise), wide100 −1.5…−2.1%, 100k × 10 columns −23.6%, 100k × 3 −13%.
- But the 10k-row scan of `users` is **+40% slower**, in both modes.
- The profile shows GC rising from 4% to 11%. V8's allocation-site pretenuring moves the literal's rows to old space: 16 Mark-Compacts instead of 1. With `--no-allocation-site-pretenuring` the scan is −2%.

Across runtimes (section F) the 5k-row wide scan is −12.8% on Node 20, −5.8% on 22, −2.2% on 24 and flat on 26 and Bun. A win on old V8 and a 40% loss on current V8 is inconclusive by the validation rule, and the result depends on a heuristic a driver cannot control.

### D2. Decode a chunk once: refuted

Branch `perfval/d2`. Strings over 8 bytes are sliced from one latin1 decode of the chunk, with a per-value regular expression check for non-ASCII.

- Realworld: PK, list50 and web within ±1%, wide100 −1.3%, scan10k **+11.8% CPU**.
- Retained memory: 200 kept values cost +2.2 MB (about 11 KB each, the pinned chunk strings); keeping every row costs +23%.
- The design also relies on buffers never being reused, which B1 would break.
- Across runtimes (section F): a loss on Node 26 (+3.4% wide) and Bun (+4.2% wide, +6.9% text), a small win on Node 24 text (−5.3%).

### D3. Local dates per day: confirmed

Branch `perfval/d3`. Each wall-clock day's offset is cached when the day is proven stable: the offset at the day's start must equal the offset at the end of every hour of it. Days with a transition fall back to the hour cache, then to the constructor.

- Correctness: 32 zones × 3.6M instants match `new Date(y, m, d, …)` with 0 mismatches (Node 26). Europe/Berlin and Australia/Lord_Howe also match on Bun and Node 18.
- TZ=Europe/Berlin: wide100 `execute()` 888 → 339 µs (+127%, faster than `timezone: 'Z'` on base), wide100 `query()` +82%, list50 +16%, scan10k +17%, PK +6.6%, web +7%.
- TZ=UTC: wide100 722 → 319 µs (+90%), list50 +10.6%.

### D4. Reuse repeated values: refuted for these scenarios

Not prototyped in `lib`. Values of up to 8 bytes already avoid the native call. A micro-benchmark with 93% repeats measures 55 → 21 ns at 12 bytes, 57 → 34 ns at 24 bytes, and break-even at 48 bytes. No realworld column falls in the 9–32 byte range with high repetition: `country` is `CHAR(2)` and `status` is `TINYINT`.

### D5. A tight loop for rows: not prototyped

On a 10k-row scan replay (with D3), self time in the dispatch chain (`Query.row` with the inlined `handlePacket` and `Command.execute`, plus `executeStart`) is 8–9%. A dedicated row loop cannot remove all of it, so the realistic ceiling is a few percent, not the 10–20% expected.

### D6. Streaming large results: refuted

Branch `perfval/d6`. While paused, the parser holds the rest of the chunk instead of cloning each packet. Under a writable with backpressure (an async yield every 64 rows), about 95% of row packets were cloned on base: 1.14M clones for about 1.2M rows. The prototype brings that to 33, with identical checksums, but rows/s (about 1.08M) and CPU per row (about 0.85 µs) are unchanged. Cloning is cheap, and `highWaterMark` (16, 256, 4096) makes no difference.

### D7. Bulk parameters in `execute()`: confirmed

Branch `perfval/d7`. A one-pass encoder covers numbers (with the server's integer hints), strings (utf8), null, booleans and Dates, with no per-value objects and no BigInt. It falls back to the existing path for anything else, for attributes, and for non-utf8 connections.

- Equivalence: byte-identical to the old encoder over 200k random cases, mixing hints, unsigned flags, latin1 fallback and three time zones.
- Encoding 1000 rows × 5 columns: 486 → 247 µs.
- Realworld bulk1000: +60% ops, CPU 842 → 514 µs per statement (−39%), p99 4.07 → 2.55 ms.
- Small inserts and PK within ±2%.
- A first version without Date support showed no realworld gain, because the bulk rows carry a Date.

## E. Second round

### E1. Statement closes inside the pipeline: confirmed

Branch `perfval/e1`. An evicted statement's `COM_STMT_CLOSE` waited for every command in flight, because `_canPipeline` did not accept it, which stalled a pipelined connection each time the statement cache turned over. The prototype lets the close go out in queue order. The close has no reply, the server reads it after the commands already written, and nothing is reordered. The cold half of E1 (an `execute()` whose statement is not yet prepared) needs the statement id, which is A2.

64 callers on one connection with `pipelining: 32` and `maxPreparedStatements: 100`, a share of new statement texts:

| New statements | local, base → E1 | 2 ms RTT, base → E1                   |
| -------------- | ---------------- | ------------------------------------- |
| 1%             | 70k → 74k ops/s  | 10.4k → 12.0k (+15%), p99 13 → 9.6 ms |
| 5%             | 55k → 64k (+16%) | 4.1k → 6.8k (+64%), p99 31 → 19 ms    |
| 20%            | 35k → 42k (+19%) | 1.1k → 2.0k (+79%), p99 76 → 48 ms    |

### E2. JSON straight from the wire: sized only

The probe decodes 50 rows × 8 columns: objects plus `JSON.stringify` take 31.3 µs, direct JSON text 10.7 µs. A `lib` prototype was not built: it is new public API, and the probe has no string escaping, NULLs, dates or JSON columns, each of which needs exact `JSON.stringify` semantics to be safe.

### E3. Compile a row parser only when hot: refuted

Branch `perfval/e3`. A new shape uses the static parser until it has read 200 rows, then compiles. First use drops from 52 to 3 µs (8 columns, 1 row) and from 99 to 11 µs (30 columns). Output is identical. But a shape that returns one row per query never reaches the threshold and stays on the static parser, which is 2–4× slower per row: at 200 shapes `execute()` PK costs **+36% CPU** and `query()` PK +11.5%. A threshold by executions would bound the loss, but the saving is a one-off 50–100 µs per shape against a per-row cost that never stops.

### E4. Load modules on first use: confirmed, tiny

Branch `perfval/e4`. The error-name table, `iconv-lite`, the `authPlugins` export and the binlog commands load on first use, and the pool uses its three read-only error numbers directly. `require('mysql2')` goes from 26.0 to 25.1 ms and `require('mysql2/promise')` from 26.5 to 26.1 ms (medians of 5 fresh processes, 8 and 7 fewer modules). The profile shows the rest is module loading for 95 `lib` files; only bundling would move it.

### E5. Statement key: refuted in scenarios

Branch `perfval/e5`. Plain statements are keyed by their SQL text alone (options that change the parser get a second cache), and an idle connection skips the `Prepare` command on a hit. The key costs 96 → 9 ns at 60 characters and 381 → 9 ns at 2000. In pooled PK and list50 cells at 1 and 200 shapes, all differences stay inside the control's ±5%.

### E6. Share the DNS lookup in flight: confirmed (modelled resolver)

Branch `perfval/e6`. Connections to the same host share a lookup that is still running; nothing is cached after it completes, so DNS failover keeps working. The resolver was modelled as `dns.lookup` behind four thread-pool slots plus a fixed delay, since the real resolver on the test host answers in microseconds.

| DNS delay | 16 connections, base → E6 (total) | 64 connections, base → E6 (total) |
| --------- | --------------------------------- | --------------------------------- |
| 1 ms      | 20 → 19 ms                        | 35 → 28 ms                        |
| 5 ms      | 32 → 22 ms                        | 109 → 30 ms                       |
| 20 ms     | 94 → 38 ms                        | 355 → 47 ms                       |

Lookups per burst drop from n to 1. Every waiter receives the same result, so with `all: true` the address array is shared between sockets; Node only reads it.

### E7. Large parameters without a copy: sized only, opt-in at most

A 1 MiB `Buffer` parameter costs 514 µs of client CPU per `execute()`, of which the copy is about 180 µs; at 8 MiB 3.1 ms, of which 1.1 ms. Wall time is server-bound (4.8 ms for 1 MiB) and does not change. Writing the caller's buffer without a copy lets a later change to that buffer reach the server, so by the ground rule it could only be an option. Not prototyped.

### E8. SIMD through native calls: covered

C1 already compares metadata with `Buffer.compare`. D2 lost on Node 26 and Bun even with native decoding, so a whole-chunk `isAscii` has nothing to build on.

### E9. Semi-space size: refuted on Node 26

10k-row scans on one connection, CPU per scan: default 6.03 ms; `--max-semi-space-size` 16 MB 6.61, 32 MB 6.10, 64 MB 6.17, 128 MB 6.20. Nothing to document.

### E10. Unix socket against loopback TCP: documentation

One connection to the same server, macOS: PK `execute()` 21.5k → 34.2k ops/s (+59%), client CPU 23 → 17 µs, p50 43 → 27 µs. The 10k-row scan is 14% slower over the socket (157 → 136 scans/s). Worth a line in the docs for co-located servers, with the scan caveat; Linux was not measured.

## F. Turning bytes into values

The runtimes: Node 20.20, 22.23, 24.12, 26.13 and Bun 1.4.5, each against base, an identical control copy and the candidate, one connection, text protocol, 5000 rows, TZ=Europe/Berlin, medians of 3 rotated runs (ns of client CPU per row). The control stays within ±3% of base everywhere. The Node 20 and 22 columns come from that one run; the user then asked to benchmark Node 24 and 26 only, so no later measurement uses them, and the verdicts weigh 24, 26 and Bun.

| Scan                | Node 20           | Node 22           | Node 24           | Node 26            | Bun 1.4.5         |
| ------------------- | ----------------- | ----------------- | ----------------- | ------------------ | ----------------- |
| Integers, F1        | 351 → 318 (−9.4%) | 326 → 298 (−8.6%) | 310 → 285 (−8.1%) | 392 → 303 (−22.7%) | 197 → 195 (−1.0%) |
| Dates, D3           | −4.7%             | −0.2%             | −2.8%             | −3.9%              | −4.0%             |
| Dates, D3 + F2      | −4.5%             | +1.3%             | −12.1%            | −13.8%             | −13.2%            |
| Wide `SELECT *`, D1 | −12.8%            | −5.8%             | −2.2%             | +0.3%              | −0.8%             |
| Wide, D2            | −5.8%             | +0.2%             | −0.6%             | +3.4%              | +4.2%             |
| Text, D2            | −0.7%             | −0.4%             | −5.3%             | −2.3%              | +6.9%             |
| Wide, F1            | +2.5%             | +0.2%             | +1.1%             | +0.2%              | −0.8%             |

Every branch above, and the combined branch, gives byte-identical output to base on Node 14.21 for a smoke script covering text and binary rows, dates, big integers, `rowsAsArray` and an error. The pool pipelining prototype first hung on Node 14 because it used the global `performance` (Node 16+); it now reads it from `perf_hooks`.

### F1. Four digits per step: confirmed for integers

Branch `perfval/f1`. `parseInt` and `parseIntNoBigCheck` read four digits per step for runs of up to 15 digits (exact in a double), then the old loop. Longer values keep their existing paths, including `Number(string)` and the big-number strings.

- Correctness: 375,640 cases (lengths 0–24, signs `-`, `+` and none, dots and exponents, `supportBigNumbers` on and off, boundary values) give the same value, including `-0`, and the same offset as base, on Node 26, Node 14 and Bun. A unit test (`test/unit/packets/test-parse-digits.test.mts`) checks the same properties against `Number`, `BigInt` and `Number.parseFloat`.
- Micro (folklore probe, ns per value): 13-digit integers 32 → 10 (Node 20), 25 → 10 (22), 17 → 10 (24), 49 → 19 (26), 15.5 → 10 (Bun), 32 → 16 (Node 14). Four-digit values are flat on Bun.
- The same idea in `parseFloat` lost on most runtimes for typical `1234.56` values (Node 26 15 → 22 ns, Bun 16 → 20), so it was removed.

### F2. The last day of a date column: confirmed with D3

Branch `perfval/f2`, on top of D3. The local-time path remembers the previous value's year, month and day with its start and proven offset, and the `timezone: 'Z'` path remembers the previous day's `Date.UTC`. A value on the same day adds only the time of day; anything outside 0–24 h takes the full path. A new `Date` is still created for every value.

- Correctness: 400,000 wire values per run (runs within a day, jumps across years 1900–2100, fractional seconds, zero dates, 31 February, month 13, year 50, hour 24), each parsed as local, `Z`, `+05:30` and `-08:00`, in 8 zones including Australia/Lord_Howe, Pacific/Apia and Africa/Casablanca: 0 differences from base on Node 26, Node 14 and Bun.
- Speed: see the table. A win on Node 24, 26 and Bun and no loss on Node 20 and 22.

### F3. Lazy rows: sized only, opt-in

Probe, 100 rows × 40 text columns on Node 26, ns per row: reading 2 columns 2077 → 583, 10 columns 2242 → 857, all 40 2264 → 2615. Getters change `Object.keys`, spread and `JSON.stringify`, and each row keeps its network buffer alive, so it can only be an option. Not built in `lib`.

### F4. Native string calls: folded into D2

D2 remains a loss on Node 26 (+3.4% wide) and Bun (+4…+7%), so the costlier native call on Node 26 does not rescue it.

## Combined result

Branch `perfval/stack2`: A1, A3, B1, B2, C2, D3, F2, D7, E1, E6 and F1 on top of e570bb1cf, plus a fix so A1 runs on Node 14. Every change in it is either byte-identical by default or behind an option. C1 is left out (it loses at 20+ shapes) and A4 is dropped. Lint passes.

**Defaults only**, Node 26.13, 64 callers on a pool of 16 (scan10k 8/8), median of 3 rotated runs against base and an identical control:

| Scenario       | base                 | stack2         | change               |
| -------------- | -------------------- | -------------- | -------------------- |
| PK             | 49.2k ops/s, 20.3 µs | 54.0k, 18.5 µs | +9.7% ops, −9.2% CPU |
| web            | 17.9k, 56.6 µs       | 19.3k, 51.8 µs | +8.2%, −8.5%         |
| list50         | 18.4k, 55.6 µs       | 21.1k, 47.6 µs | +14.4%, −14.3%       |
| wide100        | 1320, 882 µs         | 2883, 352 µs   | +118%, −60%          |
| bulk1000       | 1075, 919 µs         | 1668, 680 µs   | +55%, −26%           |
| scan10k        | 124, 10.9 ms         | 138, 9.9 ms    | +11%, −9.3%          |
| PK, one caller | 19.1k, 25.5 µs       | 20.5k, 22.3 µs | +7.4%, −12.6%        |

The control stayed within ±1.4% except bulk1000 (+4.6%). On Bun 1.4.5 the defaults give wide100 +62%, bulk1000 +22%, PK +3%, one caller −6% CPU, and list50 −3.7% ops at equal CPU (the control moved −0.2% in ops and +2.4% in CPU).

### With pipelining on, and mysql2 against Bun.SQL

The most efficient settings: base with `pipelining: 32`; stack2 with `pipelining: 32`, `poolPipelining: true`, `poolMode: 'concentrate'`, `poolFastMs: 5` and `trace: 'async'`. `Bun.SQL` uses its defaults with `max` equal to the pool size. Ops per second, same server and scenarios. mysql2 and Bun.SQL ran in separate rotations of the same session.

| Scenario       | Node 26: base → stack2 | Node 24: base → stack2 | Bun 1.4.5: base → stack2 | Bun.SQL | best mysql2 / Bun.SQL |
| -------------- | ---------------------- | ---------------------- | ------------------------ | ------- | --------------------- |
| PK             | 47.9k → 134.4k (2.8×)  | 43.6k → 135.6k (3.1×)  | 66.0k → 129.3k (2.0×)    | 225.2k  | 0.60                  |
| web            | 17.7k → 37.5k (2.1×)   | 16.9k → 37.5k (2.2×)   | 23.8k → 36.7k (1.5×)     | 64.5k   | 0.58                  |
| list50         | 18.4k → 28.2k (1.5×)   | 19.0k → 31.7k (1.7×)   | 29.2k → 32.9k (1.1×)     | 56.3k   | 0.56                  |
| wide100        | 1315 → 2889 (2.2×)     | 1388 → 2810 (2.0×)     | 2964 → 5015 (1.7×)       | 6573    | 0.76                  |
| bulk1000       | 1132 → 1621 (1.4×)     | 967 → 1461 (1.5×)      | 1747 → 2056 (1.2×)       | 3246    | 0.63                  |
| scan10k        | 121 → 138 (1.1×)       | 158 → 189 (1.2×)       | 147 → 147 (1.0×)         | 362     | 0.52                  |
| PK, one caller | 19.3k → 21.2k          | 18.7k → 21.8k          | 22.8k → 23.9k            | 26.1k   | 0.83                  |

- In every pooled cell the client runs at about 100% of one core, so these are client-CPU limits: Bun.SQL spends 4.5 µs per PK query, stack2 7.4–7.7 µs, base 16–23 µs.
- The combined branch halves the gap on small queries (PK from 0.21–0.29 of Bun.SQL to 0.60). It narrows least on scans (0.52), where row decoding dominates and Bun.SQL decodes natively.
- Tail risk with the opt-ins: on Node 24 wide100 p99 reached 253 ms (base 58 ms), the slow-neighbour case A1 describes. On Node 26 and Bun wide100 p99 stayed at 27–35 ms.

### Where the PK gap is

Profiled and re-measured later, with 64 callers and a pool of 16, against the same host server.

**The lead is consistent.** In six rotated rounds Bun.SQL won every one:

| Client          | PK, 64 callers | PK, one caller |
| --------------- | -------------- | -------------- |
| Bun.SQL         | 223.6–226.1k   | 26.1–26.7k     |
| stack2, Node 26 | 132.1–137.6k   | 21.7–22.1k     |
| stack2, Node 24 | 136.2–139.0k   | 21.3–22.1k     |
| stack2 on Bun   | 127.0–131.9k   | 23.3–24.1k     |

Run-to-run spread was under 4%.

**Kernel time is not the gap.** Per pooled query:

| Client          | user    | kernel  |
| --------------- | ------- | ------- |
| Bun.SQL         | 2.33 µs | 2.19 µs |
| stack2, Node 26 | 5.73 µs | 1.63 µs |
| stack2 on Bun   | 5.22 µs | 2.41 µs |

The whole difference is user-space work per query.

**Correction to the bullets above.** Pooled PK at `pipelining: 32` with `poolMode: 'concentrate'` is not limited by client CPU alone:

- Concentrate fills one connection to the depth before it opens the next, so 64 callers sit on 2 connections, and 2 server threads run their statements one after another.
- A probe that removed about 7% of client CPU left the client 92% busy at the same 135k.

**Depth 16 lifts that cap.** It spreads the 64 callers over 4 connections. The results below are the median of 3 rotated rounds, in ops per second:

| Variant at depth 16                                                                           | Node 26 | Node 24 | Bun 1.4.5 | vs Bun.SQL (225k) |
| --------------------------------------------------------------------------------------------- | ------- | ------- | --------- | ----------------- |
| stack2 at depth 32 (the table above)                                                          | 136.0k  | 136.4k  | 129.4k    | 0.57–0.61         |
| stack2                                                                                        | 142.9k  | 135.1k  | 178.3k    | 0.60–0.79         |
| probe: per-statement metadata reuse, safe byte compare, plus cached SQL checks and no TZ read | 159.9k  | 159.0k  | 212.3k    | 0.71–0.94         |
| probe: metadata reuse with no compare (upper bound)                                           | 175.0k  | 169.2k  | 218.5k    | 0.75–0.97         |

**What the Node 26 profile at depth 32 attributes, per PK query (about 7.4 µs):**

| Item                                                                                                                       | Cost          |
| -------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Column definitions: 8 `ColumnDefinition` objects per execute, `readField` plus `fieldsEOF`, including the parser-cache key | about 1.9 µs  |
| Row decode                                                                                                                 | 0.9 µs        |
| Two datetime columns                                                                                                       | 0.45 µs       |
| Write path, mostly the `writev` syscall                                                                                    | 1.0 µs        |
| Per-query fixed costs                                                                                                      | about 0.75 µs |

The fixed costs break down as:

- `process.env.TZ` read by `checkTimezone` once per result set: 0.29 µs. This read was added by D3/F2.
- Pipelining safety regexes run on the SQL every query: 0.18 µs.
- The statement LRU lookup: 0.15 µs.
- `ConnectionConfig.queryOptions`: 0.13 µs.

Bun.SQL's own profile spends about half its time in its JS wrapper, and 25% in the native `run`.

**Removing metadata in a probe is worth less than the profile suggests:**

- The probe compares each column packet with a stored copy and reuses the statement's parser when all match. It saves 0.6–1.0 µs at depth 16.
- The no-compare upper bound saves 1.3–1.6 µs.
- A `subarray` plus `equals` per column costs almost as much as the object it avoids. A real version should compare the whole metadata block once.

**The probes are not shippable as they stand:**

- They hand the same field objects to every result. That is C1's sharing problem, and per-result copies cost what C1 measured.
- They skip the time-zone check, which D3/F2 need for correctness.
- The gain that stands is a per-statement rather than global cache key: it avoids C1's many-shapes regression, but it still needs copies.

**What is left at depth 16 with metadata gone:**

- About 0.9 µs per query in uncorked `socket.write` calls, one per execute.
- 0.45 µs in dates.
- `performance.now` for `poolFastMs`.
- `trace` wrapping.
- An `EventEmitter` per command.
- About 1.5 µs more user time per query than Bun.SQL in all.

### C1s. Per-statement metadata reuse: confirmed, safe by default

Branch `perfval/c1s` (from base); `perfval/stack3` is `stack2` plus this commit.

**What it does:**

- An execute keeps the column-definition packets of a statement's last result, as one copy of their bytes, on the prepared statement (`lib/commands/result_metadata.js`).
- A later result reuses the definitions only for packets whose bytes are equal:
  - When the packets sit inside one received buffer, one compare covers the whole block, headers included.
  - Otherwise each payload is compared on its own; this is the path under compression, where sequence ids differ.
  - The first mismatch falls back to parsing, and the kept copy is rebuilt.
- Every result gets its own definitions through `ColumnDefinition.prototype.copy()`, so a change to one result's fields never reaches another.
- The compiled row parser is reused only when the options half of the parser-cache key matches. `effectiveTypeCast` still runs, and `clearParserCache()` invalidates reused parsers through a generation counter.
- A statement keeps nothing until it runs a second time.
- A change in client encoding or MariaDB metadata mode, a different column count, or a later result set of a multi-result execute always parses afresh.

**Correctness:**

- A unit test covers block and payload comparison, a buffer too short for the block, and copies matching a fresh parse in keys, JSON, `inspect` and lazy names.
- An integration test covers:
  - reused definitions equal to fresh ones;
  - per-result isolation;
  - `rowsAsArray`, `dateStrings` and `typeCast` on the same statement;
  - `clearParserCache()`;
  - an added column;
  - a same-length column rename, which takes the mid-block mismatch path.
- It passes with compiled and static parsers, with compression and with pipelining.
- Full suite on MySQL 8.3: 322 pass, 0 fail, 3 skip (base 320 plus the 2 new files). Lint and typecheck are clean.
- Node 14 output is identical to base, and the reuse path runs there too.

**Visible change:** a field's private `_buf` is now the kept metadata copy instead of the whole received chunk. Base's chunk could hold row bytes; the copy also stops a long-lived fields array from keeping the chunk alive.

**Results:**

- **Against base:** PK CPU −2.7% and ops +2.2% (the control copy moved 0.3%). list50 and wide100 are within noise.
- **Many shapes:** 1, 20 and 200 query shapes are all within ±1% CPU of base, so C1's global-MRU regression is gone.
- **In the stack, median of 3 rotated rounds, ops per second:**

| PK, 64 callers       | stack2   | stack3   | change                | vs Bun.SQL (218k) |
| -------------------- | -------- | -------- | --------------------- | ----------------- |
| Node 26, depth 16    | 140.8k   | 148.2k   | +5.3%                 | 0.68              |
| Node 24, depth 16    | 133.4k   | 145.6k   | +9.1%                 | 0.67              |
| Bun 1.4.5, depth 16  | 171.8k   | 199.2k   | +16%                  | 0.91              |
| Node 26/24, depth 32 | 132–133k | 133–134k | +0…1% (server-capped) |                   |

- list50 and wide100 gain 0–2% in the stack.
- CPU per PK query falls by 5% on Node 26, 9% on Node 24 and 13% on Bun.
- On Node the safe version gets about half of the unsafe probe's gain: the copies and compares cost about 0.4 µs of the 1 µs. On Bun it gets most of it.

## Test suite

`npx poku` (unit, integration and global suites) against MySQL 8.3 (`mysql:8.3`, :3313, root with an empty password), Node 26.13:

| Branch                           | Pass | Fail | Skip |
| -------------------------------- | ---- | ---- | ---- |
| `perfval/base`                   | 320  | 0    | 3    |
| `perfval/stack2`, first run      | 318  | 3    | 3    |
| `perfval/stack2` after two fixes | 320  | 1    | 3    |

None of the stack failures occur on base. Triage:

- `test/unit/pool/test-query-error-propagation`: the test builds a bare pool whose config lacks `sharing`; A1 checked `=== null`, so `undefined` took the sharing path. Fixed (falsy check), in A1 and the stack.
- `test/unit/test-compressed-protocol-inline-zlib`: its fake connection has no `stream`; B2 read `stream.cork`. Fixed (guard), in B2 and the stack.
- `test/unit/packets/test-serialize-exact-length` ("a writer that drifts from its declared length throws", COM_STMT_EXECUTE): the test injects drift by patching `Packet.prototype.writeDouble`, which D7's one-pass encoder never calls. The fast path has its own exact-length check and falls back to the old encoder on a mismatch, so the guard still holds; the test needs to target the fallback path (a value the fast encoder declines) and gain a fast-path case. Left failing on purpose: changing the test is part of the D7 PR.

The new F1 unit test (`test/unit/packets/test-parse-digits.test.mts`) passes on `perfval/f1` and in the stack.

## Recommended order of pull requests

Each is safe by default under the ground rule; the options are marked.

1. **D3 + F2**: dates. Small, proven identical in 8 zones; wide100 2.2× on Node 26, date scans −12…−14% on Node 24, 26 and Bun.
2. **D7**: bulk parameters. Byte-identical; bulk1000 +55–60%.
3. **F1**: integers, with its unit test. −8% (Node 24) to −23% (Node 26) on integer-heavy scans.
4. **E1**: closes inside the pipeline. A few lines; up to +79% for pipelined connections whose statement cache turns over.
5. **E6**: shared DNS lookup. Small; cold bursts behind a slow resolver.
6. **B2**: compressed connections, a few lines.
7. **C2** as `trace: 'async'` (option, typings, docs). +15–25% for promise users who opt in.
8. **B1**: small gain; settle the TLS path first.
9. **A3**: `transactionBatch` (new API, typings, docs); 5 → 2 RTT per transaction.
10. **A1**: pool pipelining (option); the largest throughput change (2–3× PK), but a dispatch rewrite with the slow-neighbour tail seen on wide100.
11. Design notes before code: **A2** with client-side placeholder counting (then **A6**), **B3** behind Node 22.15, **E2** and **F3** as opt-in result modes if the maintainer wants them, **C1** with a keyed lookup.
12. Documentation: **E10** (Unix socket for co-located servers, with the scan caveat).

Dropped or not worth pursuing: A4 (ground rule), A5, C1 as built, C3, D1 (version-dependent), D2, D4, D6, E3, E5, E9. B4, D5 and E4 have small ceilings.
