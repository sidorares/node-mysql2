import { describe, it, strict } from 'poku';
import ConnectionConfig from '../../../lib/connection_config.js';
import ClientConstants from '../../../lib/constants/client.js';
import SSLProfiles from '../../../lib/constants/ssl_profiles.js';

describe('ConnectionConfig', () => {
  it('should throw on boolean ssl', () => {
    const expectedMessage =
      "SSL profile must be an object, instead it's a boolean";

    strict.throws(
      () =>
        new ConnectionConfig({
          ssl: true,
        }),
      (err: unknown) =>
        err instanceof TypeError && err.message === expectedMessage,
      'Error, the constructor accepts a boolean without throwing the right exception'
    );
  });

  it('should accept object ssl', () => {
    strict.doesNotThrow(
      () =>
        new ConnectionConfig({
          ssl: {},
        }),
      'Error, the constructor accepts an object but throws an exception'
    );
  });

  it('should accept string ssl profile', () => {
    strict.doesNotThrow(() => {
      const sslProfile = Object.keys(SSLProfiles)[0];
      new ConnectionConfig({
        ssl: sslProfile,
      });
    }, 'Error, the constructor accepts a string but throws an exception');
  });

  it('should accept UTC as the Z timezone without a warning', () => {
    const warnings: unknown[] = [];
    const consoleError = console.error;
    console.error = (warning: unknown) => warnings.push(warning);
    const { timezone } = new ConnectionConfig({ timezone: 'UTC' });
    console.error = consoleError;

    strict.equal(timezone, 'Z');
    strict.deepEqual(warnings, []);
  });

  it('should accept flags string', () => {
    strict.doesNotThrow(() => {
      new ConnectionConfig({
        flags: '-FOUND_ROWS',
      });
    }, 'Error, the constructor threw an exception due to a flags string');
  });

  it('should accept flags array', () => {
    strict.doesNotThrow(() => {
      new ConnectionConfig({
        flags: ['-FOUND_ROWS'],
      });
    }, 'Error, the constructor threw an exception due to a flags array');
  });

  it('should parse password from URL', () => {
    strict.strictEqual(
      ConnectionConfig.parseUrl(
        String.raw`fml://test:pass!%40%24%25%5E%26*()word%3A@www.example.com/database`
      ).password,
      'pass!@$%^&*()word:'
    );
  });

  it('should parse user from URL', () => {
    strict.strictEqual(
      ConnectionConfig.parseUrl(
        String.raw`fml://user%40test.com:pass!%40%24%25%5E%26*()word%3A@www.example.com/database`
      ).user,
      'user@test.com'
    );
  });

  it('should parse IPv6 host from URL', () => {
    strict.strictEqual(
      ConnectionConfig.parseUrl(
        String.raw`fml://test:pass@wordA@fe80%3A3438%3A7667%3A5c77%3Ace27%2518/database`
      ).host,
      'fe80:3438:7667:5c77:ce27%18'
    );
  });

  it('should parse bracketed IPv6 host from URL', () => {
    strict.strictEqual(
      ConnectionConfig.parseUrl('mysql://test:pass@[::1]:3306/database').host,
      '::1'
    );
  });

  it('should parse host from URL', () => {
    strict.strictEqual(
      ConnectionConfig.parseUrl(
        String.raw`fml://test:pass@wordA@www.example.com/database`
      ).host,
      'www.example.com'
    );
  });

  it('should parse database from URL', () => {
    strict.strictEqual(
      ConnectionConfig.parseUrl(
        String.raw`fml://test:pass@wordA@www.example.com/database%24`
      ).database,
      'database$'
    );
  });
});

describe('ConnectionConfig: flags string', () => {
  const { FOUND_ROWS, MULTI_STATEMENTS } = ClientConstants;
  const defaults = new ConnectionConfig({}).clientFlags;
  const flagsFrom = (flags: string) =>
    new ConnectionConfig({ flags }).clientFlags;

  it('removes a default flag and adds a new one', () => {
    strict.equal(
      flagsFrom('-FOUND_ROWS,MULTI_STATEMENTS'),
      (defaults & ~FOUND_ROWS) | MULTI_STATEMENTS
    );
  });

  it('ignores case, spaces and repeated commas between flags', () => {
    strict.equal(
      flagsFrom(' -found_rows , ,,\tmulti_statements, '),
      (defaults & ~FOUND_ROWS) | MULTI_STATEMENTS
    );
  });

  it('ignores unknown flags', () => {
    strict.equal(flagsFrom('NO_SUCH_FLAG,'), defaults);
  });

  it('parses a long run of whitespace without backtracking', () => {
    strict.equal(
      flagsFrom(`${' '.repeat(200_000)}-FOUND_ROWS`),
      defaults & ~FOUND_ROWS
    );
  });
});

describe('ConnectionConfig: maxPreparedStatements', () => {
  const isLimitError = (err: unknown) =>
    err instanceof TypeError &&
    err.message === 'maxPreparedStatements must be a positive integer';

  it('should default to 16000', () => {
    strict.equal(new ConnectionConfig({}).maxPreparedStatements, 16000);
  });

  it('should accept a positive integer', () => {
    strict.equal(
      new ConnectionConfig({ maxPreparedStatements: 1 }).maxPreparedStatements,
      1
    );
    strict.equal(
      new ConnectionConfig(
        'mysql://test:pass@localhost/db?maxPreparedStatements=64'
      ).maxPreparedStatements,
      64
    );
  });

  for (const maxPreparedStatements of [
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    '100',
    null,
  ]) {
    it(`should reject ${String(maxPreparedStatements)} instead of falling back to the default`, () => {
      strict.throws(
        () => new ConnectionConfig({ maxPreparedStatements }),
        isLimitError
      );
    });
  }

  it('should reject 0 from a URL', () => {
    strict.throws(
      () =>
        new ConnectionConfig(
          'mysql://test:pass@localhost/db?maxPreparedStatements=0'
        ),
      isLimitError
    );
  });
});

describe('ConnectionConfig: explicit options vs uri', () => {
  const uri =
    'mysql://user:pass@localhost:3306/app?multipleStatements=true&supportBigNumbers=true&connectTimeout=5000';

  it('keeps an explicit false instead of the uri value', () => {
    const config = new ConnectionConfig({
      uri,
      multipleStatements: false,
      supportBigNumbers: false,
    });

    strict.strictEqual(config.multipleStatements, false);
    strict.strictEqual(config.supportBigNumbers, false);
    strict.strictEqual(
      config.clientFlags & ClientConstants.MULTI_STATEMENTS,
      0
    );
  });

  it('keeps an explicit 0 instead of the uri value', () => {
    const config = new ConnectionConfig({ uri, connectTimeout: 0 });

    strict.strictEqual(config.connectTimeout, 0);
  });

  it('keeps an explicit empty string instead of the uri value', () => {
    const config = new ConnectionConfig({ uri, database: '' });

    strict.strictEqual(config.database, '');
  });

  it('fills absent and explicitly undefined options from the uri', () => {
    const absent = new ConnectionConfig({ uri });
    const explicitUndefined = new ConnectionConfig({
      uri,
      multipleStatements: undefined,
      connectTimeout: undefined,
    });

    strict.strictEqual(absent.multipleStatements, true);
    strict.strictEqual(absent.connectTimeout, 5000);
    strict.strictEqual(explicitUndefined.multipleStatements, true);
    strict.strictEqual(explicitUndefined.connectTimeout, 5000);
  });
});
