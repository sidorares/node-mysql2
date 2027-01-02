import { Buffer } from 'node:buffer';
import { describe, it, strict } from 'poku';
import Packet from '../../../lib/packets/packet.js';

function packetFor(value: string) {
  const payload = Buffer.from(value, 'latin1');
  const buf = Buffer.concat([
    Buffer.alloc(4),
    Buffer.from([payload.length]),
    payload,
  ]);
  return new Packet(0, buf, 0, buf.length);
}

/** Reference: the previous implementation, Date-from-string. */
function legacyParse(value: string, timezone?: string) {
  if (!timezone || timezone === 'local') {
    return new Date(value);
  }
  return new Date(`${value}${timezone}`);
}

function sameDate(a: Date, b: Date) {
  return (
    (Number.isNaN(a.getTime()) && Number.isNaN(b.getTime())) ||
    a.getTime() === b.getTime()
  );
}

/** parseDateTime only returns null for SQL NULL, which these helpers never encode. */
function parseNonNull(value: string, timezone?: string): Date {
  const parsed = packetFor(value).parseDateTime(timezone);
  if (parsed === null) {
    strict.fail(`unexpected null for ${value} @ ${timezone}`);
  }
  return parsed;
}

describe('Packet.parseDateTime', () => {
  const values = [
    '2020-01-01 13:45:56',
    '2020-01-01 13:45:56.123456',
    '2020-12-31 23:59:59.9',
    '1000-01-01 00:00:00',
    '9999-12-31 23:59:59',
    '2024-02-29 12:00:00',
    // zero/invalid dates -> Invalid Date, like Date-from-string
    '0000-00-00 00:00:00',
    '2020-00-15 10:00:00',
    '2020-01-00 10:00:00',
    // years below 100 take the string fallback (Date(y, ...) would remap them)
    '0099-01-01 00:00:00',
    '0001-06-15 12:30:45',
    // non-standard shapes take the string fallback
    '2020-01-01',
    '2020/01/01 10:00:00',
    'not a date at all!!',
  ];
  // '+05:30' appears twice: the second pass hits the memoized offset
  const timezones = [
    undefined,
    'local',
    'Z',
    '+05:30',
    '+05:30',
    '-08:00',
    '+00:00',
    'PST',
  ];

  it('matches Date-from-string semantics for every timezone', () => {
    for (const timezone of timezones) {
      for (const value of values) {
        const parsed = parseNonNull(value, timezone);
        const expected = legacyParse(value, timezone);
        strict.ok(
          sameDate(parsed, expected),
          `${value} @ ${timezone}: got ${parsed}, expected ${expected}`
        );
      }
    }
  });

  it('keeps millisecond precision from fractional seconds', () => {
    strict.equal(
      parseNonNull('2020-01-01 00:00:00.123456', 'Z').getTime(),
      Date.UTC(2020, 0, 1, 0, 0, 0, 123)
    );
    strict.equal(
      parseNonNull('2020-01-01 00:00:00.5', 'Z').getTime(),
      Date.UTC(2020, 0, 1, 0, 0, 0, 500)
    );
  });

  it('applies fixed timezone offsets', () => {
    strict.equal(
      parseNonNull('2020-01-01 05:30:00', '+05:30').getTime(),
      Date.UTC(2020, 0, 1, 0, 0, 0)
    );
    strict.equal(
      parseNonNull('2020-01-01 00:00:00', '-08:00').getTime(),
      Date.UTC(2020, 0, 1, 8, 0, 0)
    );
  });

  it('keeps every instant when consecutive values share or change the day', () => {
    const sequence = [
      '2020-03-08 01:59:59',
      '2020-03-08 02:30:00',
      '2020-03-08 23:59:59.999',
      '2020-03-09 00:00:00',
      '2020-03-08 12:00:00',
      '2021-03-08 12:00:00',
      '2020-04-08 12:00:00',
      '2020-03-09 12:00:00',
      '2020-03-08 00:00:00',
      '2020-02-31 10:00:00',
      '2020-03-02 10:00:00',
      '0099-03-08 10:00:00',
      '2020-03-08 10:00:00',
    ];
    const mismatches: string[] = [];
    for (const timezone of ['Z', '+05:30', '-08:00', 'local']) {
      for (const value of [...sequence, ...sequence.slice().reverse()]) {
        const parsed = parseNonNull(value, timezone);
        const expected = legacyParse(value, timezone);
        if (!sameDate(parsed, expected)) {
          mismatches.push(`${value} @ ${timezone}: ${parsed} vs ${expected}`);
        }
      }
    }
    strict.deepEqual(mismatches, []);
  });

  it('returns null for SQL NULL', () => {
    const buf = Buffer.concat([Buffer.alloc(4), Buffer.from([0xfb])]);
    const packet = new Packet(0, buf, 0, buf.length);
    strict.equal(packet.parseDateTime('Z'), null);
  });

  it('leaves the offset at the end of the value', () => {
    const packet = packetFor('2020-01-01 13:45:56');
    packet.parseDateTime('local');
    strict.equal(packet.haveMoreData(), false);
  });

  // Date is mutable (setFullYear on an Invalid Date makes it valid), so a
  // shared invalid-date instance would let one caller corrupt every later
  // zero-date result in the process
  it('returns a fresh Date instance for each invalid date', () => {
    const first = parseNonNull('0000-00-00 00:00:00', 'local');
    const second = parseNonNull('0000-00-00 00:00:00', 'local');
    strict.notEqual(first, second);
    first.setFullYear(1999);
    const third = parseNonNull('0000-00-00 00:00:00', 'local');
    strict.ok(Number.isNaN(third.getTime()));
  });
});

describe('Packet.readDateTime (binary protocol)', () => {
  function readZeroDate(): Date {
    // length 4: year int16 + month + day, all zero
    const buf = Buffer.concat([Buffer.alloc(4), Buffer.from([4, 0, 0, 0, 0])]);
    const parsed = new Packet(0, buf, 0, buf.length).readDateTime('local');
    if (parsed === null) {
      strict.fail('unexpected null for a zero binary date');
    }
    return parsed;
  }

  it('returns a fresh Date instance for each zero date', () => {
    const first = readZeroDate();
    const second = readZeroDate();
    strict.ok(Number.isNaN(first.getTime()));
    strict.notEqual(first, second);
    first.setFullYear(1999);
    strict.ok(Number.isNaN(readZeroDate().getTime()));
  });
});
