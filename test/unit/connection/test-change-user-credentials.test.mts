import type { ConnectionOptions } from '../../../index.js';
import { Buffer } from 'node:buffer';
import EventEmitter from 'node:events';
import { describe, it, strict } from 'poku';
import BaseConnection from '../../../lib/base/connection.js';
import ConnectionConfig from '../../../lib/connection_config.js';

type ChangeUserCommand = {
  password?: string;
  password2?: string;
  password3?: string;
  passwordSha1?: Buffer;
};

const previousSha1 = Buffer.from(
  'f961d39c82138dcec42b8d0dcb3e40a14fb7e8cd',
  'hex'
);

const changeUser = (options: ConnectionOptions): ChangeUserCommand => {
  const config = new ConnectionConfig({
    user: 'previous',
    password: 'previous',
    password2: 'previous2',
    password3: 'previous3',
    passwordSha1: previousSha1,
    connectTimeout: 0,
  });

  config.stream = Object.assign(new EventEmitter(), {
    write: () => true,
    setKeepAlive: () => {},
    setNoDelay: () => {},
  });
  config.isServer = true;

  const connection = new BaseConnection({ config });
  connection.addCommand = (command: ChangeUserCommand) => command;

  return connection.changeUser(options);
};

describe('changeUser: credentials', () => {
  it('should send explicit empty passwords', () => {
    const command = changeUser({ password: '', password2: '', password3: '' });

    strict.equal(command.password, '');
    strict.equal(command.password2, '');
    strict.equal(command.password3, '');
    strict.equal(command.passwordSha1, undefined);
  });

  it('should send an explicit empty password1', () => {
    strict.equal(changeUser({ password1: '' }).password, '');
  });

  it('should not pair a new password with the previous passwordSha1', () => {
    const command = changeUser({ user: 'next', password: 'next' });

    strict.equal(command.password, 'next');
    strict.equal(command.passwordSha1, undefined);
  });

  it('should keep the previous credentials when none are given', () => {
    const command = changeUser({ user: 'next' });

    strict.equal(command.password, 'previous');
    strict.equal(command.password2, 'previous2');
    strict.equal(command.password3, 'previous3');
    strict.equal(command.passwordSha1, previousSha1);
  });

  it('should keep the previous credentials when the passwords are null', () => {
    const command = changeUser({
      user: 'next',
      // @ts-expect-error: testing runtime behavior when the password is null
      password: null,
      // @ts-expect-error: testing runtime behavior when the password is null
      password1: null,
    });

    strict.equal(command.password, 'previous');
    strict.equal(command.passwordSha1, previousSha1);
  });

  it('should send a password and a passwordSha1 given together', () => {
    const passwordSha1 = Buffer.alloc(20);
    // @ts-expect-error: TODO: implement typings
    const command = changeUser({ password: 'next', passwordSha1 });

    strict.equal(command.password, 'next');
    strict.equal(command.passwordSha1, passwordSha1);
  });
});
