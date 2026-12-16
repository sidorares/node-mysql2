import { execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const BUILD = join(HERE, '.variants');

const VARIANTS = {
  base: { commit: 'e570bb1cf' },
  stack2: { commit: 'a105468a4' },
  stack3: { commit: 'a75611c53' },
  pkall: { commit: 'a105468a4', patch: 'pkall.patch' },
  pkub: { commit: 'a105468a4', patch: 'pkub.patch' },
};
const LIBRARY_PATHS = ['lib', 'index.js', 'promise.js', 'package.json'];

const { values: args } = parseArgs({
  options: {
    v: { type: 'string', multiple: true },
    job: { type: 'string', multiple: true },
    driver: { type: 'string', multiple: true, default: ['mysql2-execute'] },
    runtime: { type: 'string', default: process.execPath },
    reps: { type: 'string', default: '3' },
    warmup: { type: 'string', default: '1' },
    duration: { type: 'string', default: '3' },
    out: { type: 'string' },
    rebuild: { type: 'boolean', default: false },
  },
});

if (!args.v?.length || !args.job?.length) {
  console.error(
    'usage: node compare.mjs --v <variant[+option=value...]> ... --job <scenario:callers:pool[:single]> ...\n' +
      `variants: ${Object.keys(VARIANTS).join(', ')}`
  );
  process.exit(2);
}

function buildVariant(name) {
  const spec = VARIANTS[name];
  if (!spec) throw new Error(`unknown variant ${name}`);
  const dir = join(BUILD, name);
  if (existsSync(dir) && !args.rebuild) return dir;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const archive = execFileSync(
    'git',
    ['archive', spec.commit, ...LIBRARY_PATHS],
    { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 }
  );
  execFileSync('tar', ['-x', '-C', dir], { input: archive });
  if (spec.patch) {
    execFileSync(
      'git',
      [
        'apply',
        `--directory=${relative(ROOT, dir)}`,
        join(HERE, 'probes', spec.patch),
      ],
      { cwd: ROOT }
    );
  }
  cpSync(
    join(ROOT, 'benchmarks', 'realworld'),
    join(dir, 'benchmarks', 'realworld'),
    {
      recursive: true,
      filter: (path) =>
        !path.includes('node_modules') && !path.includes('results'),
    }
  );
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'), 'dir');
  return dir;
}

function runOnce(driver, variant, job) {
  const [name, ...options] = variant.split('+');
  const [scenario, callers, pool, single] = job.split(':');
  const run = spawnSync(
    args.runtime,
    [
      'bench.mjs',
      ...['--driver', driver, '--scenario', scenario],
      ...['--vus', callers, '--pool', pool],
      ...['--warmup', args.warmup, '--duration', args.duration],
      ...(single ? ['--single'] : []),
      ...options.flatMap((option) => ['--opt', option]),
    ],
    {
      cwd: join(buildVariant(name), 'benchmarks', 'realworld'),
      encoding: 'utf8',
      timeout: 180_000,
    }
  );
  const line = run.stdout
    ?.split('\n')
    .find((l) => l.startsWith('@@RESULT@@'));
  if (!line) {
    console.log('FAIL', driver, variant, job, (run.stderr || '').slice(0, 300));
    return null;
  }
  return JSON.parse(line.slice('@@RESULT@@'.length));
}

const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
const results = {};

for (let rep = 0; rep < Number(args.reps); rep++) {
  for (const driver of args.driver) {
    for (const job of args.job) {
      const order = args.v.map((_, i) => args.v[(i + rep) % args.v.length]);
      if (rep % 2) order.reverse();
      for (const variant of order) {
        const result = runOnce(driver, variant, job);
        if (!result) continue;
        ((results[`${driver} ${job}`] ??= {})[variant] ??= []).push(result);
        if (args.out) {
          appendFileSync(
            args.out,
            `${JSON.stringify({ variant, job, driver, rep, runtime: args.runtime, ...result })}\n`
          );
        }
      }
    }
  }
}

for (const [key, byVariant] of Object.entries(results)) {
  console.log(key);
  const reference = byVariant[args.v[0]];
  const referenceOps = reference && median(reference.map((s) => s.opsPerSec));
  for (const variant of args.v) {
    const samples = byVariant[variant];
    if (!samples) continue;
    const ops = median(samples.map((s) => s.opsPerSec));
    const cpu = median(samples.map((s) => s.clientCpuUsPerOp));
    const busy = median(samples.map((s) => s.clientCpuPct));
    const ratio = referenceOps ? ops / referenceOps : 1;
    console.log(
      `  ${variant.padEnd(72)} ${ops.toFixed(0).padStart(8)} ops/s  x${ratio.toFixed(2)}  ${cpu.toFixed(2).padStart(7)} µs CPU/op  client ${busy.toFixed(0)}% busy`
    );
  }
}
