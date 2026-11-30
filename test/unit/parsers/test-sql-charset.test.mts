import { describe, it, strict } from 'poku';
import CharsetToEncoding from '../../../lib/constants/charset_encodings.js';
import { replaceUnsafeCharacters } from '../../../lib/parsers/sql_charset.js';
import StringParser from '../../../lib/parsers/string.js';

const isEncodable = (encoding: string) => {
  try {
    StringParser.encode('a', encoding);
    return true;
  } catch {
    return false;
  }
};

const encodings = [
  ...new Set<string>(CharsetToEncoding.filter(Boolean)),
].filter(isEncodable);

const keptCharactersEncodedAsAscii = (encoding: string): string[] => {
  const violations: string[] = [];
  for (let code = 0x80; code <= 0xffff; code++) {
    if (code >= 0xd800 && code <= 0xdfff) continue;

    const character = String.fromCharCode(code);
    const replaced = replaceUnsafeCharacters(character, encoding);
    if (replaced === '?') continue;

    const bytes = StringParser.encode(character, encoding);
    if (replaced !== character || (bytes.length < 2 && !(bytes[0] >= 0x80))) {
      violations.push(
        `U+${code.toString(16)} kept as ${JSON.stringify(replaced)}, encodes to 0x${bytes.toString('hex')}`
      );
    }
  }
  return violations;
};

describe('replaceUnsafeCharacters', () => {
  it('should never let a non-ASCII character encode to a lone ASCII byte', () => {
    for (const encoding of encodings) {
      strict.deepStrictEqual(
        keptCharactersEncodedAsAscii(encoding),
        [],
        encoding
      );
    }
  });

  it('should replace characters that break escaping on the wire', () => {
    const vectors: [string, string][] = [
      ['sjis', '¥'],
      ['cp932', '¥'],
      ['eucjp', '¥'],
      ['sjis', '‾'],
      ['latin1', 'Ŝ'],
      ['latin1', 'ħ'],
      ['latin1', '屜'],
      ['binary', 'Ŝ'],
      ['ascii', 'Ŝ'],
      ['ascii', 'é'],
      ['big5', 'Ě'],
      ['big5', 'ê'],
      ['gb2312', '乗'],
      ['gb2312', '‐'],
    ];

    for (const [encoding, character] of vectors) {
      strict.strictEqual(
        replaceUnsafeCharacters(`${character}' OR 1=1 -- `, encoding),
        "?' OR 1=1 -- ",
        `${encoding}: U+${character.charCodeAt(0).toString(16)}`
      );
    }
  });

  it('should keep characters the charset represents', () => {
    const preserved: [string, string][] = [
      ['sjis', 'ｱア漢字'],
      ['cp932', 'ｱア漢字'],
      ['eucjp', 'ｱア漢字'],
      ['gbk', '中文'],
      ['gb2312', '中文'],
      ['gb18030', '中文\u{1f600}'],
      ['big5', '中文'],
      ['euckr', '한국어'],
      ['latin1', 'café'],
      ['cp1251', 'привет'],
      ['utf8', '¥Ŝ\u{1f600}'],
      ['cesu8', '¥Ŝ\u{1f600}'],
    ];

    for (const [encoding, text] of preserved) {
      const sql = `SELECT '${text}'`;
      strict.strictEqual(replaceUnsafeCharacters(sql, encoding), sql, encoding);
    }
  });

  it('should replace an unrepresentable surrogate pair with a single substitute', () => {
    strict.strictEqual(replaceUnsafeCharacters('a\u{1f600}b', 'latin1'), 'a?b');
    strict.strictEqual(replaceUnsafeCharacters('a\u{1f600}b', 'sjis'), 'a?b');
    strict.strictEqual(replaceUnsafeCharacters('a\ud800b', 'latin1'), 'a?b');
  });
});
