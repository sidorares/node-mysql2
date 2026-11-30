import { describe, it, strict } from 'poku';
import ConnectionConfig from '../../../lib/connection_config.js';

const OFF_BY_DEFAULT = [
  'insecureAuth',
  'supportBigNumbers',
  'bigNumberStrings',
  'decimalNumbers',
  'dateStrings',
  'stringifyObjects',
  'noBackslashEscapes',
  'rowsAsArray',
  'namedPlaceholders',
  'compress',
  'jsonStrings',
  'gracefulEnd',
  'disableEval',
] as const;

const ON_BY_DEFAULT = ['trace', 'enableKeepAlive'] as const;

const fromUri = (option: string, value: string) =>
  new ConnectionConfig(
    ConnectionConfig.parseUrl(`mysql://u:p@localhost/db?${option}=${value}`)
  );

describe('Boolean option parsing', () => {
  for (const option of [...OFF_BY_DEFAULT, ...ON_BY_DEFAULT]) {
    it(`${option} should read the strings 'false' and '0' as off`, () => {
      for (const value of ['false', '0']) {
        strict.equal(
          Boolean(new ConnectionConfig({ [option]: value })[option]),
          false
        );
      }
    });

    it(`${option} should read the strings 'true' and '1' as on`, () => {
      for (const value of ['true', '1']) {
        strict.equal(
          Boolean(new ConnectionConfig({ [option]: value })[option]),
          true
        );
      }
    });

    it(`${option} should match between the URI and object forms`, () => {
      for (const value of ['true', 'false', '1', '0']) {
        strict.equal(
          Boolean(fromUri(option, value)[option]),
          Boolean(new ConnectionConfig({ [option]: value })[option])
        );
      }
    });
  }

  for (const option of OFF_BY_DEFAULT) {
    it(`${option} should be off by default`, () => {
      strict.equal(Boolean(new ConnectionConfig({})[option]), false);
    });
  }

  for (const option of ON_BY_DEFAULT) {
    it(`${option} should be on by default`, () => {
      strict.equal(new ConnectionConfig({})[option], true);
    });
  }

  it('should read the numbers 1 and 0 as on and off', () => {
    strict.equal(
      new ConnectionConfig({ supportBigNumbers: 1 }).supportBigNumbers,
      true
    );
    strict.equal(
      new ConnectionConfig({ supportBigNumbers: 0 }).supportBigNumbers,
      false
    );
    strict.equal(new ConnectionConfig({ trace: 0 }).trace, false);
    strict.equal(new ConnectionConfig({ trace: 1 }).trace, true);
  });

  it('should keep a dateStrings type list', () => {
    const dateStrings = ['DATE', 'DATETIME'];

    strict.deepEqual(
      new ConnectionConfig({ dateStrings }).dateStrings,
      dateStrings
    );
  });
});
