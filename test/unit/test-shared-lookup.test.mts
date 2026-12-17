import type { LookupAddress, LookupOptions } from 'node:dns';
import dns from 'node:dns';
import { describe, it, strict } from 'poku';
import sharedLookup from '../../lib/shared_lookup.js';

type Result = [NodeJS.ErrnoException | null, unknown?, number?];
type Pending = {
  hostname: string;
  options: LookupOptions;
  reply: (...result: Result) => void;
};

const originalLookup = dns.lookup;
const pending: Pending[] = [];

const stubLookup = (
  hostname: string,
  options: LookupOptions,
  reply: (...result: Result) => void
) => {
  pending.push({ hostname, options, reply });
};

const lookupAll = (hostname: string, options: LookupOptions, count: number) =>
  Array.from(
    { length: count },
    () =>
      new Promise<Result>((resolve) => {
        sharedLookup(hostname, options, (...result: Result) => resolve(result));
      })
  );

await describe('sharedLookup', async () => {
  // @ts-expect-error: test stub with the callback form only
  dns.lookup = stubLookup;

  await it('makes one lookup for callers that wait on the same name and options', async () => {
    pending.length = 0;
    const results = lookupAll('db.example', { family: 4 }, 3);
    strict.equal(pending.length, 1);
    pending[0].reply(null, '10.0.0.1', 4);
    for (const result of await Promise.all(results)) {
      strict.deepEqual(result, [null, '10.0.0.1', 4]);
    }
  });

  await it('gives every caller its own address list', async () => {
    pending.length = 0;
    const results = lookupAll('db.example', { all: true }, 2);
    const addresses: LookupAddress[] = [{ address: '10.0.0.1', family: 4 }];
    pending[0].reply(null, addresses);
    const [first, second] = await Promise.all(results);
    const firstList = first[1] as LookupAddress[];
    const secondList = second[1] as LookupAddress[];
    strict.deepEqual(firstList, addresses);
    strict.deepEqual(secondList, addresses);
    firstList[0].address = '10.9.9.9';
    firstList.push({ address: '10.0.0.2', family: 4 });
    strict.deepEqual(secondList, [{ address: '10.0.0.1', family: 4 }]);
  });

  await it('looks up separately for different names or options', () => {
    pending.length = 0;
    lookupAll('db.example', { family: 4 }, 1);
    lookupAll('db.example', { family: 6 }, 1);
    lookupAll('db.example', { family: 4, all: true }, 1);
    lookupAll('replica.example', { family: 4 }, 1);
    strict.equal(pending.length, 4);
    for (const lookup of pending) {
      lookup.reply(null, '10.0.0.1', 4);
    }
  });

  await it('keeps no answer once the lookup in flight completes', async () => {
    pending.length = 0;
    const first = lookupAll('db.example', {}, 1);
    pending[0].reply(null, '10.0.0.1', 4);
    await Promise.all(first);
    const second = lookupAll('db.example', {}, 1);
    strict.equal(pending.length, 2);
    pending[1].reply(null, '10.0.0.2', 4);
    strict.deepEqual(await second[0], [null, '10.0.0.2', 4]);
  });

  await it('hands every caller an equal error of its own', async () => {
    pending.length = 0;
    const results = lookupAll('missing.example', {}, 3);
    const error: NodeJS.ErrnoException = new Error('getaddrinfo ENOTFOUND');
    error.code = 'ENOTFOUND';
    pending[0].reply(error);
    const errors = (await Promise.all(results)).map(([err]) => err);
    strict.equal(errors[0], error);
    for (const err of errors.slice(1)) {
      strict.ok(err instanceof Error);
      strict.notEqual(err, error);
      strict.equal(err?.message, error.message);
      strict.equal(err?.code, 'ENOTFOUND');
      strict.equal(err?.stack, error.stack);
    }
  });

  await it('forgets a lookup that throws, so later callers are not left waiting', async () => {
    pending.length = 0;
    // @ts-expect-error: test stub with the callback form only
    dns.lookup = () => {
      throw new TypeError('invalid hostname');
    };
    strict.throws(() => sharedLookup('bad', {}, () => {}), TypeError);
    // @ts-expect-error: test stub with the callback form only
    dns.lookup = stubLookup;
    const result = lookupAll('bad', {}, 1);
    strict.equal(pending.length, 1);
    pending[0].reply(null, '10.0.0.1', 4);
    strict.deepEqual(await result[0], [null, '10.0.0.1', 4]);
  });

  dns.lookup = originalLookup;
});
