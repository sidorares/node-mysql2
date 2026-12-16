#!/usr/bin/env bash
# Reproduces "Where the PK gap is" in ../VALIDATION-2026-12.md.
# Needs DB_HOST/DB_PORT/DB_USER/DB_PASSWORD for a server with the "bench" schema,
# NODE24, NODE26 and BUN pointing at the runtimes, and node_modules at the repo root.
set -euo pipefail
cd "$(dirname "$0")"

NODE26=${NODE26:-node}
NODE24=${NODE24:-node}
BUN=${BUN:-bun}
OUT=${OUT:-results}
REPS=${REPS:-3}
mkdir -p "$OUT"

POOL='+poolPipelining=true+poolMode=concentrate+poolFastMs=5+trace=async'
VARIANTS=(
  --v "base+pipelining=32"
  --v "stack2+pipelining=32$POOL"
  --v "stack2+pipelining=16$POOL"
  --v "stack3+pipelining=16$POOL"
  --v "pkall+pipelining=16$POOL"
  --v "pkub+pipelining=16$POOL"
)
JOBS=(--job pk:64:16 --job pk:1:1)

for runtime in "node26:$NODE26" "node24:$NODE24" "bun:$BUN"; do
  label=${runtime%%:*}
  bin=${runtime#*:}
  node compare.mjs --runtime "$bin" "${VARIANTS[@]}" "${JOBS[@]}" \
    --reps "$REPS" --out "$OUT/pk-$label.jsonl" | tee "$OUT/pk-$label.txt"
done

node compare.mjs --runtime "$BUN" --driver bun-sql --v base "${JOBS[@]}" \
  --reps "$REPS" --out "$OUT/pk-bunsql.jsonl" | tee "$OUT/pk-bunsql.txt"
