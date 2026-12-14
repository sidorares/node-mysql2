# December rerun: mysql2 `master`, mysql2 with pipelining, and Bun.SQL

_14 December 2026 · Apple M5 Pro host, colima Linux VM (12 vCPUs, 8 GiB) · MySQL 8.3.0 on 4 pinned vCPUs · client on 2 pinned vCPUs · Node 24.22.3 · Bun 1.4.5 · mysql2 3.26.6: `master` @ 24f8c09ce, and [#4707](https://github.com/sidorares/node-mysql2/pull/4707) rebased on it @ bf393db0f_

The full matrix from [RESULTS.md](RESULTS.md), rerun on current `master` and on #4707 with `pipelining: 32` (the depth `pipelining: true` gives):

| Configuration                      | Runtime | mysql2 code             | Modes                     |
| ---------------------------------- | ------- | ----------------------- | ------------------------- |
| Bun.SQL                            | Bun     | –                       | tagged templates          |
| mysql2 `master`                    | Node    | `master`                | `query()` and `execute()` |
| mysql2 `master`                    | Bun     | `master`                | `query()` and `execute()` |
| mysql2 with pipelining (`+pipe32`) | Bun     | #4707, `pipelining: 32` | `query()` and `execute()` |
| mysql2 with pipelining (`+pipe32`) | Node    | #4707, `pipelining: 32` | `query()` and `execute()` |

1,377 runs (9 driver/runtime/mode combinations × 51 scenario/load cells × 3 repetitions, 2 s warmup + 4 s measured, a fresh process per run), 0 failures, no server restarts. `master` ran from its own checkout and #4707 from its branch; each repetition ran all of `master` and then all of #4707, so drift over the 2.5 hours hit both. Cells are medians of the 3 repetitions. All nine suites ran: `core`, `large`, `connect`, `noisy`, `sweep`, `openloop` (5k–60k/s), `pipeline`, `parse`, `single`.

## Headline: one connection, 64 concurrent callers (`single` suite)

`execute()` for mysql2, the like-for-like comparison with Bun.SQL's prepared statements:

| 1 connection, 64 callers    | `SELECT 1` ops/s | PK read ops/s | PK p99      | PK client µs/op | 50 rows ops/s | 100 wide rows ops/s |
| --------------------------- | ---------------- | ------------- | ----------- | --------------- | ------------- | ------------------- |
| mysql2 `master`, Node       | 27k              | 19k           | 8.70 ms     | 23.9            | 10.1k         | 1.8k                |
| **mysql2 pipelining, Node** | **317k**         | **112k**      | **1.09 ms** | **9.0**         | **33.1k**     | 2.2k                |
| mysql2 `master`, Bun        | 28k              | 21k           | 6.11 ms     | 19.8            | 11.1k         | 2.9k                |
| **mysql2 pipelining, Bun**  | **282k**         | **91k**       | **1.84 ms** | **9.4**         | **30.5k**     | **4.5k**            |
| Bun.SQL                     | 245k             | 103k          | 0.95 ms     | 5.8             | 34.8k         | 5.5k                |

`query()` with pipelining: Node 252k `SELECT 1`/s and 85k PK reads/s, Bun 221k and 81k.

1. **Pipelining closes the single-connection gap to Bun.SQL.** On Node, PK reads go from 19k/s to 112k/s (5.8×), p99 from 8.7 ms to 1.1 ms, and client CPU per query from 23.9 µs to 9.0 µs; Bun.SQL does 103k/s. On `SELECT 1` pipelined mysql2 on Node outruns Bun.SQL (317k vs 245k). These match the spike's November numbers (118k PK reads/s, 326k `SELECT 1`/s at depth 64), now on the finished, tested branch at depth 32.
2. **Pipelined cells are server-bound.** One connection is one MySQL thread, and it sits at 97–104% in every pipelined small-query cell (`master`: 35–58%). Client CPU per op is what is left to compare: mysql2 9.0–9.4 µs vs Bun.SQL 5.8 µs on PK reads.
3. **Wide rows stay decode-bound.** 100 rows × 40 columns: Node 1.8k → 2.2k/s; Bun 2.9k → 4.5k/s. Bun.SQL 5.5k/s.

## Pools: pipelining changes nothing yet, and costs nothing

A pool still hands each connection to one caller at a time, so `pool.query()` and `pool.execute()` never have a second command queued on a connection to pipeline. Across the 184 pool and sequential cells (every suite except `single`), the median ratio of pipelined to `master` throughput is **1.000**; 169 cells are within ±10% and 183 within ±20%, which is the run-to-run noise (median spread 8.9%).

The one cell outside ±20% (sequential `tx`, Node `query()`, 2,073 vs 3,715 tx/s) came from two slow repetitions; rerun 5 more times each, alternating, it was 3,478 vs 3,575 tx/s. Open loop at 60k/s on Node (p99 79 ms pipelined vs 5.5 ms `master`) is likewise noise: rerun 5 times, both swing between ~10 ms and ~1 s p99 from one repetition to the next, because Node's mysql2 is at 76–92% of its core at that rate.

Making the pool dispatch onto busy connections, as Bun.SQL's pool does, is what would carry the single-connection gains to pools. Bun.SQL's pool lead is unchanged from November:

| 64 callers, pool 16              | mysql2 `master` query, Node | mysql2 `master` execute, Node | mysql2 `master` execute, Bun | Bun.SQL  |
| -------------------------------- | --------------------------- | ----------------------------- | ---------------------------- | -------- |
| PK read, ops/s                   | 73k                         | 75k                           | 91k                          | **332k** |
| PK read, client CPU µs/query     | 15.5                        | 13.5                          | 11.3                         | **3.0**  |
| PK read, p99 ms                  | 3.30                        | 1.64                          | 1.48                         | **0.54** |
| Web handler (PK + list), req/s   | 29k                         | 28k                           | 33k                          | **94k**  |
| 100 wide rows, ops/s             | 2.1k                        | 2.3k                          | 4.2k                         | **8.4k** |
| Transaction (5 statements), tx/s | 18k                         | 19k                           | 21k                          | **30k**  |
| Single-row insert, ops/s         | 77k                         | 80k                           | 76k                          | 76k      |

Absolute numbers are 10–15% above November's for `master` (PK reads 65k → 75k on Node `execute()`) and for Bun.SQL alike (300k → 332k). Both moved, and the VM was quieter this time (below), so this is not evidence of a mysql2 speed-up between `9f99d418f` and `24f8c09ce`.

## Measurement quality

- **Client cores were ~96% ours**: other work in the VM took a median of 3.6% of one core on the client's two vCPUs (max 10.3%), against 9.9% in November.
- **Run-to-run spread** (max − min over median, 3 repetitions): median 8.9%, p90 64%. The tail comes from single repetitions that collapse to a fraction of the other two, in every combination including `master` and Bun.SQL (Bun.SQL inserts: 169k, 72k, 76k/s): transient stalls in the shared VM, which ~30 unrelated database containers share. The median of 3 absorbs one such stall per cell.
- **Server CPU** reached 378–399% of 400% for every driver on 1 MiB inserts at 8 callers, and 350–389% for mysql2 on Bun and Bun.SQL on 10k-row scans at 8–32 callers: those cells are server-bound and do not rank drivers. Bun.SQL also reached 391–396% on PK reads at 256–1024 callers, so its numbers there are a lower bound. mysql2's small-query pool cells stayed at or below 331%, client-bound.

## Reproducing

From a checkout of `master` and one of #4707, each with `npm ci --omit=dev --ignore-scripts`, and the server and `--setup` from [README.md](README.md):

```sh
SUITES="--suite core --suite large --suite connect --suite noisy --suite sweep --suite openloop --suite pipeline --suite parse --suite single"
COMMON="--reps 1 --warmup 2 --duration 4 --rates 5000,20000,40000,60000"
# per repetition: master (all five combos), then #4707 (mysql2 combos only)
(cd master/benchmarks/realworld && node run.mjs $SUITES $COMMON --out results/A-rep0.jsonl)
(cd pr-4707/benchmarks/realworld && node run.mjs $SUITES $COMMON --opt pipelining=32 \
  --combo node/mysql2-query --combo node/mysql2-execute --combo bun/mysql2-query --combo bun/mysql2-execute \
  --out results/B-rep0.jsonl)
```

Relabel the #4707 records' `combo` with a `+pipe32` suffix and pass every file to `node report.mjs`, which adds a column per combination it finds.

## Appendix: full tables

Runs: 1377 (0 failed). Cells are medians across repetitions.

#### Throughput, ops/s, 64 VUs, pool 16

|         | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| tx      |            17,728 |              18,516 |           20,894 |             20,796 |      30,058 |                    19,887 |                  22,826 |                     18,171 |                   19,951 |
| update  |            93,304 |              89,046 |          113,222 |            101,780 |     156,953 |                   110,589 |                 121,807 |                     90,641 |                   91,102 |
| web     |            29,397 |              28,094 |           31,650 |             33,141 |      94,058 |                    31,903 |                  33,005 |                     27,585 |                   30,386 |
| insert  |            77,488 |              79,816 |           83,159 |             76,419 |      75,580 |                    81,965 |                  71,772 |                     73,710 |                   69,715 |
| pk      |            73,190 |              74,930 |           93,695 |             90,628 |     331,903 |                    91,994 |                  94,598 |                     74,776 |                   76,190 |
| select1 |            88,079 |              95,121 |          114,832 |            112,259 |     364,571 |                   116,148 |                 115,505 |                     90,366 |                   91,240 |
| wide100 |             2,124 |               2,348 |            3,582 |              4,224 |       8,363 |                     4,148 |                   3,594 |                      2,321 |                    2,127 |
| list50  |            26,946 |              32,156 |           37,545 |             39,176 |      78,546 |                    39,335 |                  35,810 |                     28,690 |                   26,652 |

#### Client CPU per op (µs), 64 VUs, pool 16

Lower is better. Pure client cost, independent of server speed.

|         | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| tx      |              56.1 |                54.2 |             48.6 |               48.7 |        33.1 |                      51.4 |                    44.3 |                       54.9 |                     50.4 |
| update  |              11.5 |                11.3 |              8.4 |                9.9 |         4.1 |                       8.9 |                     8.2 |                       11.1 |                     12.0 |
| web     |              36.2 |                36.4 |             32.8 |               31.2 |        10.7 |                      32.5 |                    31.4 |                       36.8 |                     33.8 |
| insert  |              11.8 |                11.1 |              9.3 |                9.6 |         6.2 |                       9.3 |                     9.8 |                       11.3 |                     12.2 |
| pk      |              15.5 |                13.5 |             10.9 |               11.3 |         3.0 |                      11.1 |                    10.8 |                       13.6 |                     14.1 |
| select1 |              12.5 |                10.6 |              8.9 |                9.0 |         2.8 |                       8.7 |                     8.8 |                       11.1 |                     12.1 |
| wide100 |             580.2 |               535.6 |            312.6 |              267.5 |       137.5 |                     273.3 |                   311.7 |                      535.1 |                    575.4 |
| list50  |              48.3 |                32.1 |             28.1 |               27.0 |        13.2 |                      27.0 |                    29.7 |                       36.0 |                     48.6 |

#### p99 latency (ms), 64 VUs, pool 16

|         | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| tx      |              6.99 |                5.81 |             5.53 |               5.70 |        4.18 |                      7.55 |                    4.61 |                       5.74 |                     5.89 |
| update  |              2.03 |                1.34 |             1.10 |               1.50 |        5.33 |                      1.18 |                    1.08 |                       1.25 |                     2.07 |
| web     |              4.17 |                4.27 |             4.26 |               3.87 |        1.78 |                      4.18 |                    4.05 |                       4.68 |                     3.85 |
| insert  |              3.16 |                2.53 |             3.19 |               3.76 |        5.56 |                      3.35 |                    3.81 |                       3.80 |                     3.55 |
| pk      |              3.30 |                1.64 |             1.34 |               1.48 |        0.54 |                      1.32 |                    1.37 |                       1.56 |                     1.87 |
| select1 |              2.27 |                1.30 |             1.02 |               1.11 |        0.45 |                      1.02 |                    1.11 |                       1.39 |                     2.16 |
| wide100 |             41.41 |               36.82 |            24.50 |              21.76 |       15.35 |                     24.08 |                   25.67 |                      37.16 |                    40.54 |
| list50  |              6.61 |                3.44 |             3.27 |               3.40 |        2.03 |                      3.32 |                    4.01 |                       5.47 |                     6.74 |

#### Server CPU, % of one core, 64 VUs

MySQL has 4 dedicated vCPUs (400%).

|         | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| tx      |               212 |                 202 |              221 |                208 |         274 |                       215 |                     237 |                        192 |                      218 |
| update  |               256 |                 245 |              284 |                278 |         240 |                       268 |                     301 |                        244 |                      260 |
| web     |               195 |                 167 |              220 |                194 |         313 |                       195 |                     219 |                        165 |                      201 |
| insert  |               310 |                 331 |              307 |                292 |         284 |                       300 |                     304 |                        254 |                      294 |
| pk      |               164 |                 150 |              212 |                178 |         320 |                       184 |                     211 |                        148 |                      170 |
| select1 |               122 |                 110 |              152 |                133 |         190 |                       135 |                     157 |                        110 |                      122 |
| wide100 |                74 |                  47 |              122 |                 85 |         154 |                        84 |                     124 |                         48 |                       76 |
| list50  |               147 |                 142 |              224 |                196 |         239 |                       204 |                     227 |                        143 |                      144 |

#### Latency p50 (ms), sequential (1 VU, 1 connection)

|               | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| scan10k       |             4.529 |               3.503 |            4.182 |              3.396 |       2.803 |                     3.388 |                   4.141 |                      3.598 |                    4.442 |
| scan100k      |            48.659 |              49.914 |           30.806 |             30.386 |      23.815 |                    30.916 |                  31.879 |                     50.328 |                   48.159 |
| update        |             0.067 |               0.066 |            0.060 |              0.057 |       0.052 |                     0.056 |                   0.061 |                      0.064 |                    0.068 |
| blob1m-read   |             0.240 |               0.241 |            0.233 |              0.213 |       0.187 |                     0.211 |                   0.221 |                      0.241 |                    0.251 |
| wide100       |             0.497 |               0.427 |            0.409 |              0.271 |       0.233 |                     0.268 |                   0.403 |                      0.420 |                    0.501 |
| pk            |             0.052 |               0.050 |            0.050 |              0.046 |       0.042 |                     0.047 |                   0.050 |                      0.051 |                    0.052 |
| connect       |             0.195 |               0.226 |            0.175 |              0.208 |       0.237 |                     0.208 |                   0.175 |                      0.227 |                    0.193 |
| list50        |             0.101 |               0.098 |            0.095 |              0.084 |       0.072 |                     0.088 |                   0.096 |                      0.099 |                    0.104 |
| bulk1000      |             1.475 |               1.290 |            1.315 |              1.060 |       0.825 |                     1.047 |                   1.324 |                      1.307 |                    1.451 |
| web           |             0.135 |               0.126 |            0.127 |              0.117 |       0.101 |                     0.119 |                   0.126 |                      0.128 |                    0.134 |
| tx            |             0.251 |               0.249 |            0.239 |              0.234 |       0.212 |                     0.228 |                   0.237 |                      0.249 |                    0.281 |
| insert        |             0.052 |               0.052 |            0.051 |              0.051 |       0.043 |                     0.052 |                   0.055 |                      0.054 |                    0.054 |
| blob1m-insert |             7.140 |               8.046 |            6.580 |              7.982 |       7.922 |                     7.842 |                   6.736 |                      8.528 |                    7.520 |
| text1m-insert |             4.938 |               4.413 |            4.916 |              4.739 |       4.655 |                     4.478 |                   5.130 |                      4.506 |                    4.726 |
| select1       |             0.040 |               0.038 |            0.035 |              0.035 |       0.033 |                     0.035 |                   0.037 |                      0.039 |                    0.040 |
| text1m-read   |             0.964 |               0.966 |            0.718 |              0.742 |       0.681 |                     0.720 |                   0.717 |                      0.957 |                    0.962 |

#### Latency p99 (ms), sequential

|               | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| scan10k       |            10.949 |               6.371 |            7.381 |              5.356 |       4.531 |                     5.356 |                   6.246 |                      7.125 |                    9.539 |
| scan100k      |            65.137 |              60.705 |           38.009 |             35.294 |      29.708 |                    45.725 |                  45.280 |                     59.246 |                   55.187 |
| update        |             0.166 |               0.152 |            0.156 |              0.140 |       0.101 |                     0.129 |                   0.155 |                      0.156 |                    0.152 |
| blob1m-read   |             0.893 |               0.809 |            1.790 |              1.371 |       0.940 |                     1.319 |                   1.341 |                      0.846 |                    0.910 |
| wide100       |             2.794 |               0.937 |            1.003 |              0.824 |       0.529 |                     0.800 |                   0.954 |                      0.858 |                    2.845 |
| pk            |             0.123 |               0.113 |            0.120 |              0.130 |       0.099 |                     0.096 |                   0.116 |                      0.142 |                    0.114 |
| connect       |             0.552 |               0.643 |            0.717 |              0.596 |       0.570 |                     0.493 |                   0.416 |                      0.682 |                    0.460 |
| list50        |             0.263 |               0.227 |            0.211 |              0.185 |       0.170 |                     0.237 |                   0.217 |                      0.298 |                    0.269 |
| bulk1000      |             2.567 |               2.425 |            2.483 |              2.406 |       1.332 |                     2.411 |                   2.473 |                      2.576 |                    2.266 |
| web           |             0.329 |               0.297 |            0.315 |              0.377 |       0.253 |                     0.346 |                   0.334 |                      0.322 |                    0.315 |
| tx            |             0.620 |               0.651 |            0.752 |              0.593 |       0.679 |                     0.559 |                   0.570 |                      0.734 |                    2.970 |
| insert        |             0.161 |               0.130 |            0.186 |              0.118 |       0.126 |                     0.157 |                   0.160 |                      0.192 |                    0.211 |
| blob1m-insert |             9.520 |              10.063 |            9.058 |             10.128 |       9.840 |                     9.997 |                   9.452 |                     12.426 |                    9.682 |
| text1m-insert |             6.568 |               5.849 |            6.857 |              6.508 |       6.269 |                     5.910 |                   8.050 |                      6.220 |                    6.435 |
| select1       |             0.084 |               0.079 |            0.079 |              0.084 |       0.072 |                     0.076 |                   0.081 |                      0.130 |                    0.081 |
| text1m-read   |             1.968 |               2.116 |            2.105 |              2.175 |       1.736 |                     2.082 |                   1.926 |                      1.922 |                    2.214 |

#### Client CPU per op (µs), sequential

|               | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| scan10k       |            6613.2 |              4339.7 |           3841.1 |             3142.3 |      2432.7 |                    3145.4 |                  3637.7 |                     4454.3 |                   6504.2 |
| scan100k      |           68770.8 |             73273.3 |          34960.3 |            32195.4 |     23862.1 |                   34602.3 |                 36908.3 |                    69209.2 |                  63375.6 |
| update        |              26.4 |                27.4 |             22.1 |               22.3 |        16.8 |                      21.6 |                    22.3 |                       26.6 |                     26.6 |
| blob1m-read   |             307.4 |               306.6 |            343.5 |              291.9 |       176.2 |                     281.0 |                   287.3 |                      321.1 |                    333.0 |
| wide100       |             600.1 |               401.8 |            309.7 |              235.4 |       138.7 |                     232.1 |                   299.2 |                      383.3 |                    609.6 |
| pk            |              22.7 |                23.8 |             20.4 |               20.7 |        14.8 |                      19.8 |                    19.4 |                       24.7 |                     22.5 |
| connect       |             117.2 |               146.2 |            110.6 |              113.1 |        98.8 |                     114.5 |                    94.5 |                      136.4 |                    112.2 |
| list50        |              62.5 |                45.1 |             37.5 |               34.9 |        25.8 |                      38.4 |                    37.5 |                       47.4 |                     63.4 |
| bulk1000      |             518.4 |               660.2 |            342.9 |              480.5 |       171.1 |                     466.6 |                   343.8 |                      664.1 |                    488.0 |
| web           |              57.3 |                57.9 |             51.0 |               51.3 |        35.8 |                      50.4 |                    50.2 |                       58.6 |                     56.8 |
| tx            |             101.5 |               106.1 |             92.1 |               94.0 |        73.6 |                      93.1 |                    92.8 |                      107.0 |                    179.5 |
| insert        |              21.1 |                21.1 |             19.3 |               18.1 |        14.7 |                      19.3 |                    18.1 |                       22.7 |                     22.4 |
| blob1m-insert |            3015.2 |               392.7 |           1013.7 |              340.8 |       183.4 |                     302.1 |                  1107.7 |                      590.1 |                   3229.8 |
| text1m-insert |            1476.4 |              1266.7 |            973.5 |              881.2 |       871.2 |                     818.4 |                  1111.0 |                     1376.4 |                   1317.3 |
| select1       |              18.4 |                18.6 |             15.5 |               15.5 |        13.1 |                      15.7 |                    15.6 |                       20.5 |                     18.7 |
| text1m-read   |            1361.6 |              1349.7 |            870.4 |              922.9 |       712.2 |                     896.5 |                   868.6 |                     1351.3 |                   1348.5 |

#### Throughput, ops/s, sequential

|               | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| scan10k       |               188 |                 257 |              220 |                278 |         340 |                       280 |                     230 |                        249 |                      193 |
| scan100k      |                19 |                  19 |               31 |                 32 |          41 |                        31 |                      30 |                         20 |                       20 |
| update        |            14,052 |              14,403 |           15,651 |             16,533 |      18,166 |                    16,678 |                  15,429 |                     14,935 |                   14,089 |
| blob1m-read   |             3,312 |               3,398 |            2,510 |              3,028 |       4,069 |                     3,126 |                   2,992 |                      3,360 |                    3,220 |
| wide100       |             1,715 |               2,183 |            2,248 |              3,308 |       4,020 |                     3,345 |                   2,301 |                      2,289 |                    1,683 |
| pk            |            17,534 |              18,349 |           18,463 |             19,663 |      21,802 |                    20,037 |                  18,594 |                     17,593 |                   17,665 |
| connect       |             4,789 |               4,025 |            4,887 |              4,577 |       3,983 |                     4,553 |                   5,460 |                      4,115 |                    4,914 |
| list50        |             8,658 |               9,819 |            9,929 |             11,265 |      13,223 |                    10,654 |                   9,780 |                      9,432 |                    8,534 |
| bulk1000      |               641 |                 752 |              715 |                860 |       1,178 |                       875 |                     713 |                        734 |                      668 |
| web           |             6,781 |               7,227 |            7,221 |              7,513 |       8,917 |                     7,581 |                   7,159 |                      7,103 |                    6,817 |
| tx            |             3,715 |               3,701 |            3,900 |              4,000 |       4,318 |                     4,076 |                   3,983 |                      3,703 |                    2,073 |
| insert        |            16,200 |              17,748 |           16,491 |             17,878 |      19,888 |                    17,700 |                  16,440 |                     15,947 |                   15,715 |
| blob1m-insert |               137 |                 122 |              147 |                121 |         124 |                       124 |                     144 |                        113 |                      131 |
| text1m-insert |               199 |                 225 |              198 |                208 |         211 |                       220 |                     188 |                        217 |                      208 |
| select1       |            23,281 |              24,403 |           25,677 |             26,348 |      27,718 |                    26,394 |                  25,670 |                     22,717 |                   23,004 |
| text1m-read   |               941 |                 935 |            1,123 |              1,078 |       1,279 |                     1,099 |                   1,125 |                        948 |                      939 |

#### Throughput, ops/s, 8 VUs, pool 8

|               | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| scan10k       |             209.9 |               189.7 |            282.7 |              287.0 |       504.4 |                     286.2 |                   276.5 |                      202.4 |                    204.7 |
| connect       |           15915.8 |             12791.0 |          17024.1 |            16185.5 |     14894.9 |                   16074.4 |                 17374.6 |                    11107.4 |                  15925.5 |
| text1m-read   |            1006.6 |              1060.0 |           1239.1 |             1238.7 |      1451.1 |                    1259.0 |                  1240.5 |                     1028.6 |                   1008.2 |
| blob1m-insert |             582.7 |               472.4 |            598.9 |              481.2 |       474.4 |                     476.5 |                   614.6 |                      469.9 |                    604.2 |
| bulk1000      |            2447.5 |              1256.1 |           2976.6 |             2250.4 |      4207.9 |                    2258.6 |                  2924.0 |                     1261.1 |                   2337.4 |
| text1m-insert |             873.7 |               939.2 |            868.3 |              926.8 |       926.3 |                     937.6 |                   840.2 |                      983.0 |                    874.0 |
| blob1m-read   |            4765.9 |              4854.9 |           3721.5 |             3723.6 |      6045.4 |                    3652.6 |                  3909.1 |                     4430.0 |                   4806.8 |

#### Client CPU per op (µs), 8 VUs, pool 8

|               | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| scan10k       |             6,117 |               6,641 |            3,809 |              3,504 |       2,292 |                     3,546 |                   3,906 |                      6,367 |                    6,301 |
| connect       |                64 |                  85 |               60 |                 63 |          67 |                        64 |                      60 |                         97 |                       64 |
| text1m-read   |             1,139 |               1,085 |              914 |                919 |         750 |                       893 |                     913 |                      1,100 |                    1,129 |
| blob1m-insert |             1,884 |                 659 |              850 |                206 |         162 |                       238 |                     762 |                        878 |                    1,750 |
| bulk1000      |               433 |                 868 |              369 |                467 |         173 |                       467 |                     378 |                      1,006 |                      469 |
| text1m-insert |               940 |                 818 |              940 |                770 |         848 |                       751 |                   1,021 |                        713 |                      996 |
| blob1m-read   |               287 |                 282 |              342 |                345 |         198 |                       353 |                     329 |                        307 |                      286 |

#### p99 latency (ms), 8 VUs, pool 8

|               | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| scan10k       |             75.40 |               83.08 |            42.03 |              39.95 |       30.86 |                     40.69 |                   39.46 |                      76.56 |                    76.09 |
| connect       |              1.26 |                2.49 |             1.29 |               1.22 |        3.32 |                      1.22 |                    1.27 |                       2.98 |                     1.24 |
| text1m-read   |             16.95 |               15.80 |            13.76 |              13.67 |       11.06 |                     12.63 |                   13.37 |                      16.55 |                    17.54 |
| blob1m-insert |             21.85 |               27.93 |            22.79 |              25.20 |       24.80 |                     24.50 |                   22.20 |                      28.18 |                    23.11 |
| bulk1000      |              6.53 |               13.71 |             5.32 |               7.26 |        4.14 |                      7.28 |                    5.64 |                      13.62 |                     7.00 |
| text1m-insert |             15.97 |               14.96 |            15.86 |              15.12 |       14.97 |                     14.69 |                   16.35 |                      14.14 |                    15.04 |
| blob1m-read   |              4.44 |                4.16 |             5.99 |               5.01 |        3.10 |                      5.19 |                    4.67 |                       5.04 |                     4.30 |

#### Event-loop lag max (ms), 8 VUs, pool 8

|               | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| scan10k       |              38.6 |                45.7 |              5.8 |                8.5 |        10.3 |                       9.8 |                     5.0 |                       42.8 |                     40.3 |
| connect       |               1.1 |                 2.9 |              1.0 |                1.7 |         1.0 |                       1.4 |                     1.9 |                        3.4 |                      1.3 |
| text1m-read   |              10.3 |                 8.6 |              9.9 |                9.2 |         7.1 |                       9.3 |                    10.7 |                       13.6 |                     13.3 |
| blob1m-insert |               8.2 |                 3.1 |              5.7 |                1.8 |         2.0 |                       2.6 |                     4.6 |                        4.4 |                      4.1 |
| bulk1000      |               3.3 |                 6.9 |              3.6 |                4.0 |         2.0 |                       4.7 |                     6.0 |                        7.7 |                      3.9 |
| text1m-insert |               4.9 |                 2.6 |              4.8 |                4.9 |         3.7 |                       4.1 |                     6.9 |                        2.1 |                      3.8 |
| blob1m-read   |               3.8 |                 3.0 |              4.4 |                3.0 |         2.1 |                       3.8 |                     4.2 |                        6.5 |                      3.8 |

#### Peak RSS (MB), 8 VUs, pool 8

|               | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| scan10k       |               246 |                 242 |              192 |                188 |         122 |                       187 |                     187 |                        247 |                      243 |
| connect       |               157 |                 162 |               92 |                 93 |          79 |                        96 |                      93 |                        163 |                      160 |
| text1m-read   |               249 |                 264 |              118 |                117 |          99 |                       115 |                     120 |                        260 |                      252 |
| blob1m-insert |               229 |                 141 |              146 |                 88 |          66 |                        87 |                     149 |                        108 |                      210 |
| bulk1000      |               159 |                 117 |               94 |                119 |          78 |                       122 |                      96 |                        172 |                      166 |
| text1m-insert |               146 |                 104 |              102 |                 97 |          72 |                        91 |                     106 |                        146 |                      143 |
| blob1m-read   |               251 |                 257 |              113 |                106 |          94 |                       106 |                     103 |                        238 |                      264 |

#### Throughput, ops/s, 64 VUs on one connection

|         | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| wide100 |             1,670 |               1,784 |            2,121 |              2,866 |       5,491 |                     4,460 |                   3,071 |                      2,211 |                    2,164 |
| select1 |            26,276 |              27,391 |           26,395 |             28,411 |     244,784 |                   281,502 |                 220,864 |                    316,634 |                  251,627 |
| list50  |            10,034 |              10,144 |           10,179 |             11,148 |      34,846 |                    30,482 |                  25,328 |                     33,134 |                   26,875 |
| pk      |            19,417 |              19,278 |           19,688 |             21,299 |     102,901 |                    91,404 |                  80,802 |                    111,534 |                   85,185 |

#### p99 latency (ms), 64 VUs on one connection

|         | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| wide100 |             58.54 |               55.91 |            51.33 |              40.97 |       15.56 |                     22.73 |                   27.03 |                      58.73 |                    37.79 |
| select1 |              5.05 |                4.62 |             5.07 |               4.65 |        0.43 |                      0.51 |                    0.59 |                       0.49 |                     0.51 |
| list50  |             11.78 |               12.30 |            11.95 |              10.39 |        2.97 |                      3.75 |                    4.19 |                       3.23 |                     3.59 |
| pk      |              6.31 |                8.70 |             7.20 |               6.11 |        0.95 |                      1.84 |                    1.37 |                       1.09 |                     1.42 |

#### Client CPU per op (µs), 64 VUs on one connection

|         | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| wide100 |             616.8 |               608.1 |            367.2 |              302.7 |       150.1 |                     255.4 |                   328.3 |                      554.5 |                    547.0 |
| select1 |              17.9 |                17.9 |             16.2 |               15.2 |         4.0 |                       3.6 |                     4.6 |                        3.1 |                      4.0 |
| list50  |              44.0 |                46.6 |             40.5 |               38.5 |        19.1 |                      26.3 |                    29.8 |                       29.5 |                     31.7 |
| pk      |              22.3 |                23.9 |             19.9 |               19.8 |         5.8 |                       9.4 |                     9.2 |                        9.0 |                     10.6 |

#### Server CPU, % of one core, 64 VUs on one connection

|         | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| wide100 |                59 |                  44 |               76 |                 57 |         103 |                        82 |                     103 |                         45 |                       75 |
| select1 |                38 |                  35 |               42 |                 36 |          99 |                        98 |                      98 |                         97 |                       99 |
| list50  |                56 |                  51 |               58 |                 55 |         102 |                        98 |                      98 |                        102 |                      102 |
| pk      |                49 |                  43 |               49 |                 47 |         104 |                        98 |                     101 |                        103 |                       99 |

#### Client CPU per op (µs), 32 VUs, pool 16

|         | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| scan10k |             6,067 |               6,357 |            3,853 |              3,628 |       2,366 |                     3,532 |                   3,755 |                      6,111 |                    6,086 |
| list50  |                49 |                  32 |               28 |                 26 |          15 |                        26 |                      27 |                         31 |                       48 |
| wide100 |               570 |                 517 |              320 |                266 |         129 |                       269 |                     319 |                        493 |                      588 |

#### Client CPU per op (µs), 2 VUs, pool 2

|          | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| -------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| scan100k |            76,496 |              73,756 |           33,265 |             31,599 |      21,819 |                    31,045 |                  33,593 |                     72,216 |                   75,704 |

#### Concurrency sweep (pk, pool ≤ 16): ops/s

|          | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| -------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| 1 VUs    |            17,598 |              18,054 |           18,818 |             19,991 |      22,047 |                    19,722 |                  18,049 |                     18,278 |                   17,480 |
| 4 VUs    |            74,469 |              73,360 |           76,283 |             83,928 |      92,297 |                    78,578 |                  79,587 |                     73,136 |                   66,069 |
| 16 VUs   |            71,666 |              73,308 |           93,450 |             90,983 |     143,393 |                    90,785 |                  82,782 |                     75,347 |                   60,498 |
| 64 VUs   |            75,593 |              75,064 |           93,968 |             88,494 |     313,970 |                    77,176 |                  96,173 |                     73,523 |                   77,504 |
| 256 VUs  |            70,634 |              74,959 |           90,959 |             89,396 |     490,179 |                    89,722 |                  89,260 |                     74,552 |                   65,977 |
| 1024 VUs |            72,717 |              68,576 |           85,703 |             83,532 |     517,282 |                    84,349 |                  86,300 |                     64,815 |                   66,709 |

#### Concurrency sweep: p99 ms

|          | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| -------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| 1 VUs    |              0.15 |                0.12 |             0.11 |               0.10 |        0.09 |                      0.10 |                    0.14 |                       0.11 |                     0.12 |
| 4 VUs    |              0.14 |                0.15 |             0.16 |               0.14 |        0.10 |                      0.16 |                    0.14 |                       0.15 |                     0.19 |
| 16 VUs   |              0.72 |                0.56 |             0.52 |               0.54 |        0.27 |                      0.55 |                    0.70 |                       0.49 |                     1.04 |
| 64 VUs   |              1.78 |                1.58 |             1.29 |               1.49 |        0.62 |                      1.98 |                    1.28 |                       1.61 |                     1.88 |
| 256 VUs  |              7.13 |                5.92 |             4.76 |               4.85 |        5.55 |                      4.86 |                    5.40 |                       5.78 |                     8.27 |
| 1024 VUs |             22.05 |               22.52 |            18.12 |              19.68 |       13.95 |                     18.54 |                   17.27 |                      26.86 |                    24.36 |

#### Concurrency sweep: fairness (CV of per-VU op counts)

Lower is fairer: 0 means every VU completed the same number of queries.

|          | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| -------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| 1 VUs    |                 – |                   – |                – |                  – |           – |                         – |                       – |                          – |                        – |
| 4 VUs    |             0.001 |               0.000 |            0.001 |              0.001 |       0.001 |                     0.001 |                   0.002 |                      0.001 |                    0.001 |
| 16 VUs   |             0.040 |               0.053 |            0.031 |              0.045 |       0.029 |                     0.043 |                   0.030 |                      0.048 |                    0.040 |
| 64 VUs   |             0.001 |               0.001 |            0.001 |              0.001 |       0.010 |                     0.001 |                   0.001 |                      0.001 |                    0.001 |
| 256 VUs  |             0.001 |               0.001 |            0.001 |              0.001 |       0.021 |                     0.001 |                   0.001 |                      0.001 |                    0.001 |
| 1024 VUs |             0.001 |               0.002 |            0.001 |              0.001 |       0.029 |                     0.002 |                   0.001 |                      0.002 |                    0.002 |

#### Open loop (pk, pool 16): p50 ms

Poisson arrivals, latency from the scheduled arrival time (includes queueing, no coordinated omission).

|          | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| -------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| 5,000/s  |              1.00 |                0.95 |             0.83 |               0.85 |        0.82 |                      0.83 |                    0.84 |                       0.97 |                     0.97 |
| 20,000/s |              1.41 |                1.41 |             1.04 |               0.99 |        0.88 |                      1.03 |                    0.99 |                       1.38 |                     1.29 |
| 40,000/s |              1.65 |                1.73 |             1.10 |               1.14 |        0.94 |                      1.14 |                    1.15 |                       1.65 |                     1.73 |
| 60,000/s |              1.82 |                1.73 |             1.22 |               1.20 |        1.01 |                      1.22 |                    1.19 |                       2.22 |                     1.82 |

#### Open loop: p99 ms

|          | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| -------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| 5,000/s  |              2.84 |                2.49 |             1.99 |               1.99 |        2.06 |                      1.91 |                    1.93 |                       2.39 |                     2.53 |
| 20,000/s |              3.43 |                2.75 |             2.45 |               2.13 |        2.29 |                      2.16 |                    2.15 |                       2.60 |                     3.71 |
| 40,000/s |              4.06 |                9.75 |             2.26 |               2.02 |        2.48 |                      2.33 |                    3.63 |                       3.00 |                    12.48 |
| 60,000/s |              5.72 |                5.50 |             5.85 |               2.77 |        2.36 |                      3.80 |                    2.93 |                      79.47 |                    10.99 |

#### Open loop: p99.9 ms

|          | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| -------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| 5,000/s  |              4.51 |                4.11 |             3.59 |               3.05 |        5.28 |                      3.43 |                    3.11 |                       3.76 |                     3.65 |
| 20,000/s |              5.53 |                4.38 |             5.35 |               3.27 |        4.05 |                      3.25 |                    3.24 |                       4.22 |                     5.36 |
| 40,000/s |              6.83 |               11.44 |             4.74 |               3.09 |        4.86 |                      5.72 |                    6.92 |                       4.64 |                    18.38 |
| 60,000/s |             10.13 |                6.57 |             7.90 |               4.80 |        3.80 |                      5.23 |                    4.57 |                      84.19 |                    14.86 |

#### Open loop: client CPU %

|          | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| -------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| 5,000/s  |                20 |                  17 |               16 |                 18 |          10 |                        19 |                      17 |                         19 |                       17 |
| 20,000/s |                37 |                  40 |               39 |                 34 |          22 |                        38 |                      34 |                         38 |                       41 |
| 40,000/s |                56 |                  63 |               51 |                 56 |          27 |                        56 |                      54 |                         60 |                       71 |
| 60,000/s |                78 |                  76 |               68 |                 70 |          34 |                        71 |                      66 |                         92 |                       78 |

#### Noisy neighbour: 32 VUs of pk + 1 VU of 10k-row scans, pool 16

|                 | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| --------------- | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| pk ops/s        |            12,924 |              10,714 |           32,119 |             31,828 |      81,078 |                    31,190 |                  35,608 |                     11,441 |                   14,730 |
| pk p50 ms       |              1.80 |                3.67 |             0.75 |               0.81 |        0.28 |                      0.82 |                    0.70 |                       3.54 |                     1.53 |
| pk p99 ms       |              8.52 |                7.50 |             4.10 |               3.70 |        2.71 |                      3.93 |                    3.66 |                       7.26 |                     8.00 |
| pk max ms       |              18.7 |                19.2 |              8.4 |                8.2 |         7.9 |                       9.3 |                     8.2 |                       21.0 |                     16.1 |
| 10k scans/s     |             163.4 |               215.6 |            181.7 |              208.2 |       325.2 |                     208.7 |                   188.7 |                      221.0 |                    166.5 |
| loop lag p99 ms |               5.6 |                 5.7 |              3.1 |                2.1 |         1.4 |                       2.5 |                     2.2 |                        5.4 |                      5.5 |
| loop lag max ms |               9.0 |                 6.0 |              3.4 |                3.2 |         2.1 |                       4.4 |                     3.0 |                        9.2 |                      7.0 |

#### Single connection, 64 concurrent pk queries (pipelining check)

|              | node/mysql2-query | node/mysql2-execute | bun/mysql2-query | bun/mysql2-execute | bun/bun-sql | bun/mysql2-execute+pipe32 | bun/mysql2-query+pipe32 | node/mysql2-execute+pipe32 | node/mysql2-query+pipe32 |
| ------------ | ----------------: | ------------------: | ---------------: | -----------------: | ----------: | ------------------------: | ----------------------: | -------------------------: | -----------------------: |
| ops/s        |            17,243 |              19,343 |           19,667 |             21,041 |     104,455 |                    20,883 |                  19,704 |                     19,518 |                   18,148 |
| p99 ms       |             10.04 |                7.45 |             6.65 |               6.38 |        0.96 |                      6.23 |                    7.16 |                       6.39 |                     7.17 |
| server CPU % |                48 |                  41 |               51 |                 47 |         100 |                        47 |                      50 |                         43 |                       46 |

#### Measurement quality

- Foreign load on client vCPUs: median 3.6%, max 10.3% of one core.
- Run-to-run throughput spread (max−min)/median: median 8.9%, p90 63.6%.
- Highest server CPU in any cell: 399% of 400%.
