import type { RowDataPacket } from '../../../index.js';
import dns from 'node:dns';
import process from 'node:process';
import { describe, it, skip, strict } from 'poku';
import { config, createPool } from '../../common.test.mjs';

if (config.host !== 'localhost') {
  skip('needs a host name to resolve');
}

const originalLookup = dns.lookup;
let lookups = 0;

const countingLookup = (...args: Parameters<typeof dns.lookup>) => {
  lookups++;
  return originalLookup(...args);
};

await describe('Connections that open together share one DNS lookup', async () => {
  // @ts-expect-error: test stub
  dns.lookup = countingLookup;
  const pool = createPool({ connectionLimit: 8 }).promise();

  await it('opens every connection and resolves the host once', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        pool.query<RowDataPacket[]>('SELECT 1 AS v, SLEEP(0.05)')
      )
    );
    strict.equal(results.length, 8);
    strict.equal(lookups, 1, `${lookups} lookups on ${process.version}`);
  });

  dns.lookup = originalLookup;
  await pool.end();
});
