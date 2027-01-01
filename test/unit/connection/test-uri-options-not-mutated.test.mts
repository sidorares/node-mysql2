import { describe, it, strict } from 'poku';
import ConnectionConfig from '../../../lib/connection_config.js';
import PoolConfig from '../../../lib/pool_config.js';

describe('uri option: the options object of the caller is left alone', () => {
  it('should not add the uri values to the options object', () => {
    const options = { uri: 'mysql://user:pass@first:3307/db1' };

    new ConnectionConfig(options);

    strict.deepStrictEqual(options, {
      uri: 'mysql://user:pass@first:3307/db1',
    });
  });

  it('should use the new uri when the options object is reused', () => {
    const options = { uri: 'mysql://user1:pass1@first:3307/db1' };

    new ConnectionConfig(options);
    options.uri = 'mysql://user2:pass2@second:3308/db2';
    const config = new ConnectionConfig(options);

    strict.strictEqual(config.host, 'second');
    strict.strictEqual(config.port, 3308);
    strict.strictEqual(config.user, 'user2');
    strict.strictEqual(config.password, 'pass2');
    strict.strictEqual(config.database, 'db2');
  });

  it('should accept a frozen options object', () => {
    const options = Object.freeze({ uri: 'mysql://user:pass@first/db1' });

    strict.strictEqual(new ConnectionConfig(options).host, 'first');
  });

  it('should read the pool options from the uri without mutating', () => {
    const options = {
      uri: 'mysql://user:pass@first/db1?connectionLimit=3&queueLimit=7',
    };
    const config = new PoolConfig(options);

    strict.strictEqual(config.connectionLimit, 3);
    strict.strictEqual(config.queueLimit, 7);
    strict.deepStrictEqual(Object.keys(options), ['uri']);
  });
});
