'use strict';

const Charsets = require('./constants/charsets.js');
const EncodingToCharset = require('./constants/encoding_charset.js');
const CharsetToEncoding = require('./constants/charset_encodings.js');

const MAX_COMMENT_LENGTH = 64;
const MAX_COMMENTS = 4;

const SQL_COMMENT = String.raw`(?:/\*(?:[^*]|\*(?!/)){0,${MAX_COMMENT_LENGTH}}\*/|(?:--(?=\s)|#)[^\n]{0,${MAX_COMMENT_LENGTH}}\n)`;
const SQL_GAP = String.raw`\s*(?:${SQL_COMMENT}\s*){0,${MAX_COMMENTS}}`;

const CLIENT_CHARSET_CHANGE = new RegExp(
  String.raw`\bSET\b${SQL_GAP}(?:NAMES|CHARSET|CHARACTER\b${SQL_GAP}SET)\b(?!${SQL_GAP}:?=)|\bcharacter_set_client${SQL_GAP}:?=`,
  'i'
);

const READ_CLIENT_CHARSET_SQL = 'SELECT @@character_set_client';

const mayChangeClientCharset = (sql) =>
  typeof sql === 'string' && CLIENT_CHARSET_CHANGE.test(sql);

const charsetNumberOf = (charsetName) =>
  Object.prototype.hasOwnProperty.call(EncodingToCharset, charsetName)
    ? EncodingToCharset[charsetName]
    : undefined;

const charsetNameOfCollation = new Map(
  Object.entries(Charsets).map(([name, charsetNumber]) => [
    charsetNumber,
    name.toLowerCase().split('_')[0],
  ])
);

const charsetNameOf = (charsetNumber) =>
  charsetNameOfCollation.get(charsetNumber);

const isSameCharset = (charsetNumber, otherCharsetNumber) =>
  charsetNameOf(charsetNumber) === charsetNameOf(otherCharsetNumber) &&
  CharsetToEncoding[charsetNumber] === CharsetToEncoding[otherCharsetNumber];

const clientCharsetNumberOf = (charsetName, currentCharsetNumber) => {
  const charsetNumber = charsetNumberOf(charsetName);
  return charsetNumber !== undefined &&
    isSameCharset(charsetNumber, currentCharsetNumber)
    ? currentCharsetNumber
    : charsetNumber;
};

const BACKSLASH_TAIL_ENCODINGS = new Set([
  'big5',
  'gbk',
  'gb18030',
  'sjis',
  'cp932',
]);

const serverMayHaveKeptItsDefaultCharset = (charsetNumber, serverEncoding) => {
  const clientEncoding = CharsetToEncoding[charsetNumber];
  return (
    clientEncoding !== serverEncoding &&
    (BACKSLASH_TAIL_ENCODINGS.has(clientEncoding) ||
      BACKSLASH_TAIL_ENCODINGS.has(serverEncoding))
  );
};

module.exports = {
  serverMayHaveKeptItsDefaultCharset,
  READ_CLIENT_CHARSET_SQL,
  mayChangeClientCharset,
  charsetNumberOf,
  charsetNameOf,
  clientCharsetNumberOf,
};
