import { describe, it, strict } from 'poku';
import ConnectionConfig from '../../../lib/connection_config.js';
import ClientConstants from '../../../lib/constants/client.js';

const SECURITY_FLAGS = [
  'enableCleartextPlugin',
  'allowPublicKeyRetrieval',
  'multipleStatements',
] as const;

describe('Security flag parsing', () => {
  for (const flag of SECURITY_FLAGS) {
    it(`${flag} should be off by default`, () => {
      strict.equal(new ConnectionConfig({})[flag], false);
    });

    it(`${flag} should not be enabled by the string 'false'`, () => {
      strict.equal(new ConnectionConfig({ [flag]: 'false' })[flag], false);
    });

    it(`${flag} should accept booleans and the string 'true'`, () => {
      strict.equal(new ConnectionConfig({ [flag]: true })[flag], true);
      strict.equal(new ConnectionConfig({ [flag]: false })[flag], false);
      strict.equal(new ConnectionConfig({ [flag]: 'true' })[flag], true);
    });

    it(`${flag} should reject any other value`, () => {
      for (const value of [1, 0, '', 'yes', 'TRUE', {}]) {
        strict.throws(
          () => new ConnectionConfig({ [flag]: value }),
          (err: unknown) =>
            err instanceof TypeError && err.message.includes(flag)
        );
      }
    });

    it(`${flag} should match between the URI and object forms`, () => {
      for (const value of ['true', 'false']) {
        const fromUri = new ConnectionConfig(
          ConnectionConfig.parseUrl(`mysql://u:p@localhost/db?${flag}=${value}`)
        );
        const fromObject = new ConnectionConfig({ [flag]: value });

        strict.equal(fromUri[flag], fromObject[flag]);
      }
    });
  }

  it('should request MULTI_STATEMENTS only when multipleStatements is on', () => {
    const requestsMultiStatements = (multipleStatements: unknown) =>
      (new ConnectionConfig({ multipleStatements }).clientFlags &
        ClientConstants.MULTI_STATEMENTS) !==
      0;

    strict.equal(requestsMultiStatements(undefined), false);
    strict.equal(requestsMultiStatements(false), false);
    strict.equal(requestsMultiStatements('false'), false);
    strict.equal(requestsMultiStatements(true), true);
    strict.equal(requestsMultiStatements('true'), true);
  });

  it('getDefaultFlags should parse multipleStatements strictly', () => {
    strict.equal(
      ConnectionConfig.getDefaultFlags({
        multipleStatements: 'false',
      }).includes('MULTI_STATEMENTS'),
      false
    );
    strict.throws(
      () => ConnectionConfig.getDefaultFlags({ multipleStatements: 'yes' }),
      TypeError
    );
  });

  it('should keep a pinned serverPublicKey', () => {
    const serverPublicKey = '-----BEGIN PUBLIC KEY-----';

    strict.equal(
      new ConnectionConfig({ serverPublicKey }).serverPublicKey,
      serverPublicKey
    );
  });
});
