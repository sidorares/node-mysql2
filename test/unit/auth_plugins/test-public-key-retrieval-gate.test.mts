import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';
import { describe, it, strict } from 'poku';
import { xorRotating } from '../../../lib/auth_41.js';
import cachingSha2Password from '../../../lib/auth_plugins/caching_sha2_password.js';
import sha256Password from '../../../lib/auth_plugins/sha256_password.js';

const PASSWORD = 'S3cr3t-p@ssw0rd!';
const PERFORM_FULL_AUTHENTICATION = Buffer.from([4]);

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
});

const scramble = crypto.randomBytes(20);

const connectionWith = (config: Record<string, unknown>) => ({
  config: { password: PASSWORD, ...config },
  stream: {},
});

const recoverPassword = (encrypted: Buffer) =>
  xorRotating(
    crypto.privateDecrypt(
      {
        key: privateKey,
        oaepHash: 'sha1',
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      },
      encrypted
    ),
    scramble
  )
    .toString('utf8')
    .replace(/\0$/, '');

const cachingSha2FullAuth = (config: Record<string, unknown>) => {
  const handler = cachingSha2Password({})({
    connection: connectionWith(config),
  });
  handler(scramble);
  return () => handler(PERFORM_FULL_AUTHENTICATION);
};

const sha256Initial = (config: Record<string, unknown>) => {
  const handler = sha256Password({})({ connection: connectionWith(config) });
  return () => handler(scramble);
};

const assertRetrievalRefused = (step: () => unknown) => {
  strict.throws(step, (err: Error & { code?: string; fatal?: boolean }) => {
    strict.equal(err.code, 'PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED');
    strict.equal(err.fatal, true);
    strict.ok(err.message.includes('allowPublicKeyRetrieval'));
    strict.ok(!err.message.includes(PASSWORD));
    return true;
  });
};

describe('caching_sha2_password public key retrieval gate', () => {
  it('should refuse to request the server key without TLS by default', () => {
    assertRetrievalRefused(cachingSha2FullAuth({ ssl: false }));
  });

  it('should request the server key with allowPublicKeyRetrieval', () => {
    const response = cachingSha2FullAuth({ allowPublicKeyRetrieval: true })();

    strict.deepEqual(response, Buffer.from([2]));
  });

  it('should send the password without a key request over TLS', () => {
    const response = cachingSha2FullAuth({ ssl: {} })();

    strict.deepEqual(response, Buffer.from(`${PASSWORD}\0`, 'utf8'));
  });

  it('should encrypt with the pinned serverPublicKey without a key request', () => {
    const response = cachingSha2FullAuth({ serverPublicKey: publicKey })();

    strict.ok(Buffer.isBuffer(response));
    strict.equal(recoverPassword(response as Buffer), PASSWORD);
  });
});

describe('sha256_password public key retrieval gate', () => {
  it('should refuse to request the server key without TLS by default', () => {
    assertRetrievalRefused(sha256Initial({ ssl: false }));
  });

  it('should request the server key with allowPublicKeyRetrieval', () => {
    const response = sha256Initial({ allowPublicKeyRetrieval: true })();

    strict.deepEqual(response, Buffer.from([1]));
  });

  it('should request the server key over a Unix socket', () => {
    const response = sha256Initial({ socketPath: '/tmp/mysql.sock' })();

    strict.deepEqual(response, Buffer.from([1]));
  });

  it('should request the server key when TLS is configured', () => {
    const response = sha256Initial({ ssl: {} })();

    strict.deepEqual(response, Buffer.from([1]));
  });

  it('should encrypt with the pinned serverPublicKey without a key request', () => {
    const response = sha256Initial({ serverPublicKey: publicKey })();

    strict.ok(Buffer.isBuffer(response));
    strict.equal(recoverPassword(response as Buffer), PASSWORD);
  });

  it('should prefer the plugin serverPublicKey over the connection option', () => {
    const handler = sha256Password({ serverPublicKey: publicKey })({
      connection: connectionWith({ serverPublicKey: 'not a key' }),
    });

    strict.equal(recoverPassword(handler(scramble) as Buffer), PASSWORD);
  });
});
