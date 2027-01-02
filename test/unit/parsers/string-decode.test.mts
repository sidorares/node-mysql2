import { Buffer } from 'node:buffer';
import { describe, it, strict } from 'poku';
import CharsetToEncoding from '../../../lib/constants/charset_encodings.js';
import Charsets from '../../../lib/constants/charsets.js';
import StringParser from '../../../lib/parsers/string.js';

describe('StringParser.decode', () => {
  const buf = Buffer.from('hello, world', 'latin1');

  it('decodes the fast-path encodings like buffer.toString', () => {
    for (const encoding of ['utf8', 'utf-8', 'latin1', 'binary', 'ascii']) {
      strict.equal(
        StringParser.decode(buf, encoding, 0, 5),
        buf.toString(encoding as BufferEncoding, 0, 5),
        encoding
      );
    }
  });

  it('coerces every degenerate offset shape like buffer.toString', () => {
    const offsets = [
      undefined,
      Number.NaN,
      Number.NEGATIVE_INFINITY,
      Number.POSITIVE_INFINITY,
      -5,
      -0.5,
      0,
      1,
      2.7,
      buf.length - 1,
      buf.length,
      buf.length + 5,
    ];
    for (const encoding of ['utf8', 'latin1', 'ascii'] as const) {
      for (const start of offsets) {
        for (const end of offsets) {
          let expected: string | Error;
          try {
            expected = buf.toString(encoding, start, end);
          } catch (err) {
            expected = err as Error;
          }
          if (expected instanceof Error) {
            continue; // decode only needs to match where toString succeeds
          }
          strict.equal(
            StringParser.decode(buf, encoding, start, end),
            expected,
            `${encoding} decode(${start}, ${end})`
          );
        }
      }
    }
  });

  it('clamps out-of-range offsets like buffer.toString', () => {
    // end past the buffer
    strict.equal(
      StringParser.decode(buf, 'ascii', 7, buf.length + 100),
      buf.toString('ascii', 7, buf.length + 100)
    );
    // negative start
    strict.equal(
      StringParser.decode(buf, 'utf8', -3, 5),
      buf.toString('utf8', -3, 5)
    );
    // empty and inverted ranges
    strict.equal(StringParser.decode(buf, 'utf8', 5, 5), '');
    strict.equal(StringParser.decode(buf, 'latin1', 9, 2), '');
    strict.equal(
      StringParser.decode(buf, 'ascii', buf.length + 5, buf.length + 10),
      ''
    );
  });

  it('supports other Buffer encodings through toString', () => {
    strict.equal(
      StringParser.decode(buf, 'hex', 0, 5),
      buf.toString('hex', 0, 5)
    );
    strict.equal(
      StringParser.decode(buf, 'base64', 0, 6),
      buf.toString('base64', 0, 6)
    );
  });

  it('decodes iconv encodings with and without options', () => {
    const win1251 = Buffer.from([0xef, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2]);
    strict.equal(
      StringParser.decode(win1251, 'win1251', 0, win1251.length),
      'привет'
    );
    strict.equal(
      StringParser.decode(win1251, 'win1251', 0, win1251.length, {}),
      'привет'
    );
    // decoder is cached: a second call with the same options key
    strict.equal(
      StringParser.decode(win1251, 'win1251', 0, win1251.length, {}),
      'привет'
    );
  });
});

describe('MySQL latin1', () => {
  const encoding = CharsetToEncoding[Charsets.LATIN1_SWEDISH_CI];
  const everyByte = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
  const decode = (buffer: Buffer) =>
    StringParser.decode(buffer, encoding, 0, buffer.length);

  it('decodes 80 to 9F as cp1252, keeping its five undefined bytes', () => {
    strict.equal(
      decode(everyByte.subarray(0x80, 0xa0)),
      '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ'
    );
  });

  it('returns every byte unchanged after a round trip', () => {
    strict.deepEqual(
      StringParser.encode(decode(everyByte), encoding),
      everyByte
    );
  });

  it('decodes the other bytes like ISO 8859-1', () => {
    const others = Buffer.concat([
      everyByte.subarray(0, 0x80),
      everyByte.subarray(0xa0),
    ]);

    strict.equal(decode(others), others.toString('latin1'));
  });

  it('keeps the byte of a character from U+0080 to U+009F, unlike the server', () => {
    for (let byte = 0x80; byte <= 0x9f; byte++) {
      strict.deepEqual(
        StringParser.encode(String.fromCharCode(byte), encoding),
        Buffer.from([byte])
      );
    }
  });

  it('encodes a character latin1 lacks as a single "?"', () => {
    for (const character of ['ł', 'ħ', '中', '\u{1f600}', '\ud800']) {
      strict.equal(
        StringParser.encode(character, encoding).toString('latin1'),
        '?'
      );
    }
  });
});
