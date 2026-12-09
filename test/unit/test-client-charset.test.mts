import { describe, it, strict } from 'poku';
import clientCharset from '../../lib/client_charset.js';
import CharsetToEncoding from '../../lib/constants/charset_encodings.js';
import Charsets from '../../lib/constants/charsets.js';
import EncodingToCharset from '../../lib/constants/encoding_charset.js';

const {
  mayChangeClientCharset,
  charsetNumberOf,
  clientCharsetNumberOf,
  serverMayHaveKeptItsDefaultCharset,
} = clientCharset;

describe('Statements that may change character_set_client', () => {
  it('should match every way SQL sets the client charset', () => {
    for (const sql of [
      'SET NAMES gbk',
      "set names 'gbk' COLLATE 'gbk_chinese_ci'",
      'SET NAMES DEFAULT',
      'SET\n\tNAMES gbk',
      'SET CHARACTER SET gbk',
      'SET CHARSET gbk',
      'SET character_set_client = gbk',
      "SET SESSION character_set_client='gbk'",
      'SET @@character_set_client := gbk',
      'SET @@session.character_set_client = gbk',
      'SELECT 1; SET NAMES gbk',
      'SET/**/NAMES gbk',
      'SET /* switch to gbk */ NAMES gbk',
      'SET -- switch\nNAMES gbk',
      'SET # switch\nNAMES gbk',
      'SET CHARACTER/**/SET gbk',
      'SET @@character_set_client/**/= gbk',
    ]) {
      strict.equal(mayChangeClientCharset(sql), true, sql);
    }
  });

  it('should leave statements that only mention the words', () => {
    for (const sql of [
      'SELECT 1',
      'SELECT names FROM users',
      'UPDATE users SET names = ?',
      'UPDATE users SET charset = ? WHERE id = 1',
      'SELECT @@character_set_client',
      'CREATE TABLE t (c VARCHAR(10) CHARACTER SET gbk)',
      'SET autocommit = 0',
      'UPDATE users SET/**/names = ?',
      'RESET NAMES',
    ]) {
      strict.equal(mayChangeClientCharset(sql), false, sql);
    }
  });

  it('should ignore values that are not SQL text', () => {
    for (const sql of [undefined, null, 1, {}]) {
      strict.equal(mayChangeClientCharset(sql), false);
    }
  });
});

describe('Mapping a reported charset name', () => {
  it('should map the names MySQL reports', () => {
    strict.equal(typeof charsetNumberOf('gbk'), 'number');
    strict.equal(typeof charsetNumberOf('utf8mb4'), 'number');
  });

  it('should map the charsets MySQL names differently from their encoding', () => {
    strict.equal(charsetNumberOf('ujis'), Charsets.UJIS_JAPANESE_CI);
    strict.equal(charsetNumberOf('macce'), Charsets.MACCE_GENERAL_CI);
  });

  it('should not map unknown names or inherited properties', () => {
    for (const name of ['no_such_charset', 'constructor', '__proto__']) {
      strict.equal(charsetNumberOf(name), undefined, name);
    }
  });
});

describe('Charsets the server may have ignored at the handshake', () => {
  it('should check a mismatch with a charset whose characters can end in 0x5C', () => {
    for (const [charsetNumber, serverEncoding] of [
      [Charsets.GB18030_CHINESE_CI, 'utf8'],
      [Charsets.GBK_CHINESE_CI, 'utf8'],
      [Charsets.BIG5_CHINESE_CI, 'latin1'],
      [Charsets.SJIS_JAPANESE_CI, 'eucjp'],
      [Charsets.UJIS_JAPANESE_CI, 'sjis'],
      [Charsets.UTF8MB4_UNICODE_CI, 'gbk'],
      [Charsets.CP932_JAPANESE_CI, undefined],
    ] as const) {
      strict.equal(
        serverMayHaveKeptItsDefaultCharset(charsetNumber, serverEncoding),
        true,
        `${charsetNumber} on ${serverEncoding}`
      );
    }
  });

  it('should skip charsets that match or cannot hide a backslash', () => {
    for (const [charsetNumber, serverEncoding] of [
      [Charsets.UTF8MB4_UNICODE_CI, 'utf8'],
      [Charsets.UTF8MB4_UNICODE_CI, 'latin1'],
      [Charsets.UTF8MB4_UNICODE_CI, undefined],
      [Charsets.GB18030_CHINESE_CI, 'gb18030'],
      [Charsets.LATIN1_SWEDISH_CI, 'utf8'],
    ] as const) {
      strict.equal(
        serverMayHaveKeptItsDefaultCharset(charsetNumber, serverEncoding),
        false,
        `${charsetNumber} on ${serverEncoding}`
      );
    }
  });
});

describe('The client charset number after the server reports a charset', () => {
  it('should keep the collation when the server reports its charset', () => {
    for (const [charsetName, charsetNumber] of [
      ['utf8mb4', Charsets.UTF8MB4_DE_PB_0900_AI_CI],
      ['utf8mb4', Charsets.UTF8MB4_UNICODE_CI],
      ['utf8mb3', Charsets.UTF8_GENERAL_CI],
      ['sjis', Charsets.SJIS_BIN],
      ['ujis', Charsets.UJIS_BIN],
      ['macce', Charsets.MACCE_BIN],
    ] as const) {
      strict.equal(
        clientCharsetNumberOf(charsetName, charsetNumber),
        charsetNumber,
        `${charsetName} with ${charsetNumber}`
      );
    }
  });

  it('should switch to the reported charset when it differs', () => {
    for (const [charsetName, charsetNumber] of [
      ['gbk', Charsets.UTF8MB4_DE_PB_0900_AI_CI],
      ['utf8mb4', Charsets.UTF8_GENERAL_CI],
      ['utf8', Charsets.UTF8_GENERAL_CI],
      ['utf8mb3', Charsets.UTF8MB4_UNICODE_CI],
      ['utf8mb3', Charsets.UTF8_GENERAL50_CI],
      ['utf8mb4', Charsets.UTF8_GENERAL50_CI],
    ] as const) {
      strict.equal(
        clientCharsetNumberOf(charsetName, charsetNumber),
        charsetNumberOf(charsetName),
        `${charsetName} with ${charsetNumber}`
      );
    }
  });

  it('should not map unknown names', () => {
    strict.equal(
      clientCharsetNumberOf('no_such_charset', Charsets.UTF8MB4_UNICODE_CI),
      undefined
    );
  });

  it('should encode exactly like the reported charset for every collation', () => {
    for (const charsetName of Object.keys(EncodingToCharset)) {
      for (const charsetNumber of new Set(Object.values(Charsets))) {
        strict.equal(
          CharsetToEncoding[
            clientCharsetNumberOf(charsetName, charsetNumber) as number
          ],
          CharsetToEncoding[charsetNumberOf(charsetName) as number],
          `${charsetName} with ${charsetNumber}`
        );
      }
    }
  });
});
