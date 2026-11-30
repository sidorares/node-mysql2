'use strict';

const StringParser = require('./string.js');

const SUBSTITUTE = '?';
const NON_ASCII = /[\u0080-￿]/;

const UNKNOWN = 0;
const SAFE = 1;
const UNSAFE = 2;

const UNICODE_ENCODINGS = new Set([
  'utf8',
  'utf-8',
  'cesu8',
  'ucs2',
  'utf16',
  'utf16-le',
  'utf32',
]);

const TRUNCATING_ENCODING_LIMITS = new Map([
  ['latin1', 0xff],
  ['binary', 0xff],
  ['ascii', 0x7f],
]);

const inRange = (byte, low, high) => byte >= low && byte <= high;

const doubleByte = (isHead, isTail) => ({
  isHead,
  isCharacter: (bytes) =>
    bytes.length === 2 && isHead(bytes[0]) && isTail(bytes[1]),
});

const isSjisHead = (byte) =>
  inRange(byte, 0x81, 0x9f) || inRange(byte, 0xe0, 0xfc);
const isSjisTail = (byte) =>
  inRange(byte, 0x40, 0x7e) || inRange(byte, 0x80, 0xfc);
const sjis = doubleByte(isSjisHead, isSjisTail);

const isGbkHead = (byte) => inRange(byte, 0x81, 0xfe);
const isGbkTail = (byte) =>
  inRange(byte, 0x40, 0x7e) || inRange(byte, 0x80, 0xfe);
const isGb18030FourByteTail = (byte) => inRange(byte, 0x30, 0x39);

const isEucJpByte = (byte) => inRange(byte, 0xa1, 0xfe);
const EUCJP_SS2 = 0x8e;
const EUCJP_SS3 = 0x8f;

// Byte layouts MySQL's lexer accepts as one multi-byte character, mirroring
// my_ismbchar in strings/ctype-*.cc. iconv-lite emits sequences outside these
// (Big5-HKSCS for big5, GBK for gb2312), which the server splits apart.
const MULTI_BYTE_GRAMMARS = new Map([
  [
    'big5',
    doubleByte(
      (byte) => inRange(byte, 0xa1, 0xf9),
      (byte) => inRange(byte, 0x40, 0x7e) || inRange(byte, 0xa1, 0xfe)
    ),
  ],
  [
    'gb2312',
    doubleByte(
      (byte) => inRange(byte, 0xa1, 0xf7),
      (byte) => inRange(byte, 0xa1, 0xfe)
    ),
  ],
  ['gbk', doubleByte(isGbkHead, isGbkTail)],
  [
    'gb18030',
    {
      isHead: isGbkHead,
      isCharacter: (bytes) =>
        (bytes.length === 2 && isGbkHead(bytes[0]) && isGbkTail(bytes[1])) ||
        (bytes.length === 4 &&
          isGbkHead(bytes[0]) &&
          isGb18030FourByteTail(bytes[1]) &&
          isGbkHead(bytes[2]) &&
          isGb18030FourByteTail(bytes[3])),
    },
  ],
  [
    'euckr',
    doubleByte(
      (byte) => inRange(byte, 0x81, 0xfe),
      (byte) =>
        inRange(byte, 0x41, 0x5a) ||
        inRange(byte, 0x61, 0x7a) ||
        inRange(byte, 0x81, 0xfe)
    ),
  ],
  ['sjis', sjis],
  ['cp932', sjis],
  [
    'eucjp',
    {
      isHead: (byte) =>
        isEucJpByte(byte) || byte === EUCJP_SS2 || byte === EUCJP_SS3,
      isCharacter: (bytes) =>
        (bytes.length === 2 &&
          ((isEucJpByte(bytes[0]) && isEucJpByte(bytes[1])) ||
            (bytes[0] === EUCJP_SS2 && inRange(bytes[1], 0xa1, 0xdf)))) ||
        (bytes.length === 3 &&
          bytes[0] === EUCJP_SS3 &&
          isEucJpByte(bytes[1]) &&
          isEucJpByte(bytes[2])),
    },
  ],
]);

const SINGLE_BYTE_GRAMMAR = {
  isHead: () => false,
  isCharacter: () => false,
};

const isLexedAsOneCharacter = (character, encoding, grammar) => {
  const bytes = StringParser.encode(character, encoding);
  if (bytes.length === 1) {
    return bytes[0] >= 0x80 && !grammar.isHead(bytes[0]);
  }
  return grammar.isCharacter(bytes);
};

const createTranscodingCheck = (encoding) => {
  const grammar = MULTI_BYTE_GRAMMARS.get(encoding) || SINGLE_BYTE_GRAMMAR;
  const verdicts = new Uint8Array(0x10000);

  return (sql, index, width) => {
    if (width === 2) {
      return isLexedAsOneCharacter(
        sql.slice(index, index + 2),
        encoding,
        grammar
      );
    }
    const code = sql.charCodeAt(index);
    if (verdicts[code] === UNKNOWN) {
      verdicts[code] = isLexedAsOneCharacter(
        String.fromCharCode(code),
        encoding,
        grammar
      )
        ? SAFE
        : UNSAFE;
    }
    return verdicts[code] === SAFE;
  };
};

const createTruncationCheck = (limit) => (sql, index, width) =>
  width === 1 && sql.charCodeAt(index) <= limit;

const checks = new Map();

const checkFor = (encoding) => {
  if (UNICODE_ENCODINGS.has(encoding)) {
    return null;
  }
  let check = checks.get(encoding);
  if (check === undefined) {
    const limit = TRUNCATING_ENCODING_LIMITS.get(encoding);
    check =
      limit === undefined
        ? createTranscodingCheck(encoding)
        : createTruncationCheck(limit);
    checks.set(encoding, check);
  }
  return check;
};

const isHighSurrogate = (code) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code) => code >= 0xdc00 && code <= 0xdfff;

/**
 * Replaces every character whose bytes in `encoding` the MySQL lexer would
 * not read back as that same single character, the way the server itself
 * substitutes characters a charset cannot represent.
 *
 * Escaping happens on JavaScript strings, so it is only sound when no
 * non-ASCII character encodes into a quote or backslash, or into a lead byte
 * that swallows the escape after it.
 */
const replaceUnsafeCharacters = (sql, encoding) => {
  const check = checkFor(encoding);
  if (check === null) {
    return sql;
  }
  const firstNonAscii = sql.search(NON_ASCII);
  if (firstNonAscii === -1) {
    return sql;
  }

  let result = '';
  let copiedUpTo = 0;
  for (let index = firstNonAscii; index < sql.length; index++) {
    const code = sql.charCodeAt(index);
    if (code < 0x80) {
      continue;
    }
    const width =
      isHighSurrogate(code) && isLowSurrogate(sql.charCodeAt(index + 1))
        ? 2
        : 1;
    if (!check(sql, index, width)) {
      result += sql.slice(copiedUpTo, index) + SUBSTITUTE;
      copiedUpTo = index + width;
    }
    index += width - 1;
  }

  return copiedUpTo === 0 ? sql : result + sql.slice(copiedUpTo);
};

module.exports = { replaceUnsafeCharacters };
