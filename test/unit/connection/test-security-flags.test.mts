import { describe, it, strict } from 'poku';
import ConnectionConfig from '../../../lib/connection_config.js';

const SECURITY_FLAGS = [
  'enableCleartextPlugin',
  'allowPublicKeyRetrieval',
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

  it('should keep a pinned serverPublicKey', () => {
    const serverPublicKey = '-----BEGIN PUBLIC KEY-----';

    strict.equal(
      new ConnectionConfig({ serverPublicKey }).serverPublicKey,
      serverPublicKey
    );
  });
});
