import EventEmitter from 'node:events';
import { describe, it, strict } from 'poku';
import BaseConnection from '../../../lib/base/connection.js';
import ConnectionConfig from '../../../lib/connection_config.js';

function createMockConnection(
  namedPlaceholders?: boolean,
  noBackslashEscapes?: boolean
) {
  const config = new ConnectionConfig({
    host: 'localhost',
    user: 'test',
    password: 'test',
    database: 'test',
    connectTimeout: 0,
    namedPlaceholders,
    noBackslashEscapes,
  });

  const mockStream = Object.assign(new EventEmitter(), {
    write: () => true,
    end: () => {},
    destroy() {
      this.destroyed = true;
    },
    destroyed: false,
    setKeepAlive: () => {},
    setNoDelay: () => {},
  });

  config.stream = mockStream;
  config.isServer = true;

  return new BaseConnection({ config });
}

describe('_resolveNamedPlaceholders query-level override', () => {
  it('config true + options false does not convert', () => {
    const conn = createMockConnection(true);
    const options = {
      sql: 'SELECT :name AS result',
      values: { name: 1 },
      namedPlaceholders: false,
    };

    conn._resolveNamedPlaceholders(options);

    strict.equal(options.sql, 'SELECT :name AS result');
    strict.deepEqual(options.values, { name: 1 });
  });

  it('config false + options true converts named placeholders', () => {
    const conn = createMockConnection(false);
    const options = {
      sql: 'SELECT :name AS result',
      values: { name: 1 },
      namedPlaceholders: true,
    };

    conn._resolveNamedPlaceholders(options);

    strict.equal(options.sql, 'SELECT ? AS result');
    strict.deepEqual(options.values, [1]);
  });

  it('options undefined uses connection config', () => {
    const enabled = createMockConnection(true);
    const enabledOpts = {
      sql: 'SELECT :name AS result',
      values: { name: 1 },
    };
    enabled._resolveNamedPlaceholders(enabledOpts);
    strict.equal(enabledOpts.sql, 'SELECT ? AS result');
    strict.deepEqual(enabledOpts.values, [1]);

    const disabled = createMockConnection(false);
    const disabledOpts = {
      sql: 'SELECT :name AS result',
      values: { name: 1 },
    };
    disabled._resolveNamedPlaceholders(disabledOpts);
    strict.equal(disabledOpts.sql, 'SELECT :name AS result');
    strict.deepEqual(disabledOpts.values, { name: 1 });
  });

  it('format honors query-level namedPlaceholders false with config true', () => {
    const conn = createMockConnection(true);
    const sql = conn.format('SELECT :name AS result', { name: 1 }, false);
    strict.ok(sql.includes(':name'), 'format should leave :name when disabled');
  });

  it('format converts when namedPlaceholders true overrides config false', () => {
    const conn = createMockConnection(false);
    const sql = conn.format('SELECT :name AS result', { name: 1 }, true);
    strict.equal(sql, 'SELECT 1 AS result');
  });
});

describe('_resolveNamedPlaceholders scanning', () => {
  it('should leave a name inside a comment or an identifier without a value', () => {
    const conn = createMockConnection(true);
    const options = {
      sql: 'SELECT `:a` AS name, :b /* :a */, :c -- :a\n',
      values: { a: 'unused', b: 2, c: 3 },
    };

    conn._resolveNamedPlaceholders(options);

    strict.equal(options.sql, 'SELECT `:a` AS name, ? /* :a */, ? -- :a\n');
    strict.deepEqual(options.values, [2, 3]);
  });

  it('should keep a name inside a string with an escaped quote without noBackslashEscapes', () => {
    const conn = createMockConnection(true);
    const options = {
      sql: "SELECT 'it\\'s :a', :b",
      values: { a: 1, b: 2 },
    };

    conn._resolveNamedPlaceholders(options);

    strict.equal(options.sql, "SELECT 'it\\'s :a', ?");
    strict.deepEqual(options.values, [2]);
  });

  it('should reject a quote after a backslash followed by a name with noBackslashEscapes', () => {
    const conn = createMockConnection(true, true);
    const options = {
      sql: "SELECT 'it\\'s :a', :b",
      values: { a: 1, b: 2 },
    };

    strict.throws(() => conn._resolveNamedPlaceholders(options), TypeError);
  });
});
