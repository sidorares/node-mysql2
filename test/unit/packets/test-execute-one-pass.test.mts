import { Buffer } from 'node:buffer';
import { describe, it, skip, strict } from 'poku';
import fastExecutePacket from '../../../lib/packets/execute_fast.js';
import Execute from '../../../lib/packets/execute.js';
import StringParser from '../../../lib/parsers/string.js';

if (!StringParser.hasFastUtf8Write) {
  skip('the runtime has no Buffer#utf8Write');
}

type Definition = { columnType: number; flags: number } | undefined;

const PARAMETER_COUNT = 0x08000000;
const UTF8MB4 = 224;
const LATIN1 = 8;

const build = (
  parameters: unknown[],
  definitions: Definition[] = [],
  options: {
    charset?: number;
    timezone?: string;
    clientFlags?: number;
    attributes?: Record<string, unknown>;
  } = {}
) =>
  new Execute(
    7,
    parameters,
    options.charset ?? UTF8MB4,
    options.timezone ?? 'local',
    options.attributes,
    options.clientFlags ?? 0,
    false,
    definitions
  );

const general = (execute: InstanceType<typeof Execute>): Buffer => {
  StringParser.hasFastUtf8Write = false;
  try {
    return execute.toPacket().buffer.subarray(4);
  } finally {
    StringParser.hasFastUtf8Write = true;
  }
};

const onePass = (execute: InstanceType<typeof Execute>): Buffer | null => {
  const packet = fastExecutePacket(execute);
  return packet === null ? null : packet.buffer.subarray(4);
};

const integer = (columnType: number, unsigned = false): Definition => ({
  columnType,
  flags: unsigned ? 32 : 0,
});

const TINY = 1;
const SHORT = 2;
const LONG = 3;
const LONGLONG = 8;
const BIT = 16;
const VAR_STRING = 253;

const cases: [string, unknown[], Definition[]][] = [
  ['no hints', [1, -1, 1.5, true, false, null, 'a', ''], []],
  [
    'signed bounds',
    [-128, 127, -32768, 32767, -2147483648, 2147483647],
    [
      integer(TINY),
      integer(TINY),
      integer(SHORT),
      integer(SHORT),
      integer(LONG),
      integer(LONG),
    ],
  ],
  [
    'values past the signed bounds',
    [-129, 128, -32769, 32768, -2147483649, 2147483648],
    [
      integer(TINY),
      integer(TINY),
      integer(SHORT),
      integer(SHORT),
      integer(LONG),
      integer(LONG),
    ],
  ],
  [
    'unsigned bounds and negatives',
    [0, 255, 65535, 4294967295, -1, 256],
    [
      integer(TINY, true),
      integer(SHORT, true),
      integer(SHORT, true),
      integer(LONG, true),
      integer(LONG, true),
      integer(TINY, true),
    ],
  ],
  [
    'BIGINT at the safe integer bounds',
    [
      Number.MAX_SAFE_INTEGER,
      Number.MIN_SAFE_INTEGER,
      Number.MAX_SAFE_INTEGER + 1,
      -1,
    ],
    [
      integer(LONGLONG),
      integer(LONGLONG),
      integer(LONGLONG),
      integer(LONGLONG, true),
    ],
  ],
  [
    'numbers that are not integers',
    [1.5, Number.NaN, Infinity, -0, 1e300],
    [
      integer(LONG),
      integer(LONG),
      integer(LONG),
      integer(LONG),
      integer(LONGLONG),
    ],
  ],
  ['booleans with hints', [true, false], [integer(TINY), integer(LONG)]],
  ['a number for a BIT placeholder', [5], [integer(BIT)]],
  [
    'strings across length-coded boundaries',
    ['x'.repeat(250), 'y'.repeat(251), 'z'.repeat(65536), 'héllo 😀'],
    [integer(VAR_STRING)],
  ],
  [
    'dates',
    [new Date(0), new Date(Date.UTC(2024, 1, 29, 23, 59, 59, 999))],
    [],
  ],
  [
    'nine values, two NULL bitmap bytes',
    [1, null, 2, null, 3, 4, 5, 6, null],
    [],
  ],
];

describe('Execute: plain parameters encoded in one pass', () => {
  for (const [name, parameters, definitions] of cases) {
    for (const clientFlags of [0, PARAMETER_COUNT]) {
      for (const timezone of ['local', 'Z', '+05:30']) {
        it(`matches the general encoding: ${name}, flags ${clientFlags}, ${timezone}`, () => {
          const execute = build(parameters, definitions, {
            clientFlags,
            timezone,
          });
          const fast = onePass(execute);
          strict.ok(fast !== null);
          strict.deepEqual(
            fast,
            general(build(parameters, definitions, { clientFlags, timezone }))
          );
        });
      }
    }
  }

  it('matches the general encoding for seeded random parameters', () => {
    let state = 0x2545f491;
    const random = (n: number): number => {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return (state >>> 0) % n;
    };
    const numbers = [
      0,
      1,
      -1,
      127,
      128,
      -129,
      255,
      256,
      32768,
      65536,
      2147483648,
      4294967296,
      2 ** 53 - 1,
      2 ** 53,
      1.5,
      -0.5,
      Number.NaN,
      -0,
    ];
    const strings = ['', 'a', 'héllo', '😀', 'x'.repeat(251)];
    const hints = [TINY, SHORT, LONG, LONGLONG, BIT, VAR_STRING, 4, 5, 12];
    const value = (): unknown => {
      switch (random(5)) {
        case 0:
          return null;
        case 1:
          return strings[random(strings.length)];
        case 2:
          return random(2) === 1;
        case 3:
          return new Date(random(2 ** 31) * 1000 + random(1000));
        default:
          return numbers[random(numbers.length)];
      }
    };
    const mismatches: string[] = [];
    for (let i = 0; i < 5000; i++) {
      const count = 1 + random(20);
      const parameters = Array.from({ length: count }, value);
      const definitions = Array.from({ length: count }, (): Definition =>
        random(3) === 0
          ? undefined
          : integer(hints[random(hints.length)], random(2) === 1)
      );
      const clientFlags = random(2) === 1 ? PARAMETER_COUNT : 0;
      const fast = onePass(build(parameters, definitions, { clientFlags }));
      const expected = general(build(parameters, definitions, { clientFlags }));
      if (fast === null || !fast.equals(expected)) {
        mismatches.push(String(i));
      }
    }
    strict.deepEqual(mismatches.slice(0, 10), []);
  });

  it('leaves every other parameter to the general encoding', () => {
    const others: [string, unknown[], Parameters<typeof build>[2]][] = [
      ['a Buffer', [Buffer.from('a')], {}],
      ['a BigInt', [1n], {}],
      ['an object', [{ a: 1 }], {}],
      ['an array', [[1]], {}],
      ['undefined', [undefined], {}],
      ['a string in a non-UTF-8 charset', ['a'], { charset: LATIN1 }],
      ['query attributes', [1], { attributes: { trace: 'x' } }],
      ['no parameters', [], {}],
    ];
    for (const [name, parameters, options] of others) {
      strict.equal(onePass(build(parameters, [], options)), null, name);
    }
  });

  it('keeps the general encoding when the runtime has no utf8Write', () => {
    StringParser.hasFastUtf8Write = false;
    try {
      strict.equal(onePass(build([1, 'a'])), null);
    } finally {
      StringParser.hasFastUtf8Write = true;
    }
  });
});
