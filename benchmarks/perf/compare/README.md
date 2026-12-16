# Variant comparison for VALIDATION-2026-12

`compare.mjs` runs `benchmarks/realworld/bench.mjs` against several library versions in fresh processes, rotating their order every repetition, and prints median ops/s, client CPU per query and how busy the client was.

Each variant is the library (`lib`, `index.js`, `promise.js`, `package.json`) of one commit on this branch, plus an optional patch, combined with this branch's benchmark harness. Builds go to `.variants/` (`--rebuild` to refresh).

| Variant  | What it is                                                                                        |
| -------- | ------------------------------------------------------------------------------------------------- |
| `base`   | e570bb1cf, the release the report starts from                                                     |
| `stack2` | every confirmed change (see "Combined result" in the report), safe by default or behind an option |
| `stack3` | `stack2` plus per-statement column definition reuse with a byte compare and a copy per result     |
| `pkall`  | throwaway probe: `stack2` plus shared field objects, cached SQL checks, no time zone check        |
| `pkub`   | throwaway probe: `pkall` without the byte compare, an upper bound                                 |

`pkall` and `pkub` are not safe to ship; they only size what the PK profile pointed at.

```sh
npm ci --omit=dev --ignore-scripts      # from the repo root
export DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=root DB_PASSWORD=
(cd ../../realworld && node setup.mjs)  # "bench" schema: 100k users, 10k wide rows

POOL='+poolPipelining=true+poolMode=concentrate+poolFastMs=5+trace=async'
node compare.mjs --v base+pipelining=32 --v "stack3+pipelining=16$POOL" --job pk:64:16 --reps 3
node compare.mjs --runtime bun --driver bun-sql --v base --job pk:64:16 --reps 3
NODE26=node NODE24=~/.nvm/versions/node/v24.12.0/bin/node BUN=bun ./pk-gap.sh
```

Jobs are `scenario:callers:pool[:single]`; scenarios are listed in `../../realworld/README.md`. With `--driver bun-sql` the variant only picks the harness copy: Bun.SQL does not use mysql2.
