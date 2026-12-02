import { Buffer } from 'node:buffer';
import EventEmitter from 'node:events';
import { Readable } from 'node:stream';
import { describe, it, strict } from 'poku';
import BaseConnection from '../../../lib/base/connection.js';
import Query from '../../../lib/commands/query.js';
import ConnectionConfig from '../../../lib/connection_config.js';

const factoriesWithoutStream = [
  ['returns nothing', () => undefined],
  ['is async', async () => Readable.from([])],
] as const;

function createQueueingConnection(written: Buffer[], sequenceId: number) {
  const config = new ConnectionConfig({
    host: 'localhost',
    user: 'test',
    password: 'test',
    database: 'test',
    connectTimeout: 0,
  });

  const mockStream = Object.assign(new EventEmitter(), {
    write: (buffer: Buffer) => {
      written.push(buffer);
      return false;
    },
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

  const connection = new BaseConnection({ config });
  connection.sequenceId = sequenceId;

  return connection;
}

const terminatorSequenceIds = (written: Buffer[][]) =>
  written.map((buffers) => buffers[buffers.length - 1][3]);

const socketListeners = (connection: BaseConnection) => ({
  close: connection.stream.listenerCount('close'),
  pause: connection.stream.listenerCount('pause'),
  drain: connection.stream.listenerCount('drain'),
});

await describe('LOCAL INFILE terminator packet', async () => {
  it('keeps each connection sequence id when no stream factory is set', () => {
    const written: Buffer[][] = [[], []];
    const first = createQueueingConnection(written[0], 7);
    const second = createQueueingConnection(written[1], 42);

    new Query({ sql: '' }, () => {})._streamLocalInfile(first, 'file');
    new Query({ sql: '' }, () => {})._streamLocalInfile(second, 'file');

    strict.deepEqual(terminatorSequenceIds(written), [7, 42]);
  });

  await it('keeps each connection sequence id when the local stream ends', async () => {
    const written: Buffer[][] = [[], []];
    const first = createQueueingConnection(written[0], 7);
    const second = createQueueingConnection(written[1], 42);
    const streams = [Readable.from([]), Readable.from([])];
    const ended = streams.map(
      (stream) => new Promise((resolve) => stream.once('end', resolve))
    );

    new Query(
      { sql: '', infileStreamFactory: () => streams[0] },
      () => {}
    )._streamLocalInfile(first, 'file');
    new Query(
      { sql: '', infileStreamFactory: () => streams[1] },
      () => {}
    )._streamLocalInfile(second, 'file');

    await Promise.all(ended);

    strict.deepEqual(terminatorSequenceIds(written), [7, 42]);
  });
});

describe('LOCAL INFILE stream factory without a stream', () => {
  for (const [behavior, infileStreamFactory] of factoriesWithoutStream) {
    it(`leaves nothing on the socket when the factory ${behavior}`, () => {
      const connection = createQueueingConnection([], 0);
      const listenersBeforeLoad = socketListeners(connection);
      const query = new Query({ sql: '', infileStreamFactory }, () => {});

      strict.throws(
        () => query._streamLocalInfile(connection, 'rows.csv'),
        TypeError
      );
      strict.deepEqual(socketListeners(connection), listenersBeforeLoad);
    });
  }
});

await describe('LOCAL INFILE connection error after the file is sent', async () => {
  await it('reaches the application instead of the load', async () => {
    const connection = createQueueingConnection([], 0);
    const stream = Readable.from([]);
    const sent = new Promise((resolve) => stream.once('end', resolve));

    new Query({
      sql: '',
      infileStreamFactory: () => stream,
    })._streamLocalInfile(connection, 'rows.csv');
    await sent;

    strict.throws(
      () => connection.emit('error', new Error('connection reset')),
      /connection reset/
    );
  });
});

await describe('LOCAL INFILE stream that fails after part of the file was sent', async () => {
  const written: Buffer[] = [];
  const connection = createQueueingConnection(written, 0);
  const connectionErrors: Error[] = [];
  const streamError = new Error('stream failed');
  const stream = new Readable({ read() {} });

  connection.on('error', (err: Error) => connectionErrors.push(err));
  new Query(
    { sql: '', infileStreamFactory: () => stream },
    () => {}
  )._streamLocalInfile(connection, 'rows.csv');

  stream.push(Buffer.from('1\n'));
  await new Promise((resolve) => stream.once('data', resolve));
  stream.destroy(streamError);
  await new Promise((resolve) => stream.once('close', resolve));

  it('sends no terminator after the data', () => {
    strict.deepEqual(
      written.map((packet) => packet.length),
      [6]
    );
  });

  it('closes the connection with a fatal error caused by the stream', () => {
    strict.equal(connection.stream.destroyed, true);
    strict.equal(connectionErrors.length, 1);
    strict.equal(connectionErrors[0].cause, streamError);
  });
});

await describe('LOCAL INFILE stream that fails partway with a query timeout', async () => {
  const connection = createQueueingConnection([], 0);
  const stream = new Readable({ read() {} });
  const query = new Query(
    { sql: '', timeout: 60000, infileStreamFactory: () => stream },
    () => {}
  );

  connection.on('error', () => {});
  query._setTimeout();
  query._streamLocalInfile(connection, 'rows.csv');

  stream.push(Buffer.from('1\n'));
  await new Promise((resolve) => stream.once('data', resolve));
  stream.destroy(new Error('stream failed'));
  await new Promise((resolve) => stream.once('close', resolve));

  it('clears the query timeout', () => {
    strict.equal(query.queryTimeout, null);
  });

  clearTimeout(query.queryTimeout ?? undefined);
});

await describe('LOCAL INFILE stream that fails partway after the connection failed', async () => {
  const connection = createQueueingConnection([], 0);
  const results: Error[] = [];
  const connectionLost = new Error('connection lost');
  const stream = new Readable({ read() {} });
  const query = new Query(
    { sql: '', infileStreamFactory: () => stream },
    (err: Error) => results.push(err)
  );

  connection._command = query;
  query._streamLocalInfile(connection, 'rows.csv');

  stream.push(Buffer.from('1\n'));
  await new Promise((resolve) => stream.once('data', resolve));
  connection._handleFatalError(connectionLost);
  stream.destroy(new Error('stream failed'));
  await new Promise((resolve) => stream.once('close', resolve));

  it('keeps the error the connection failed with', () => {
    strict.equal(connection.fatalError, connectionLost);
    strict.deepEqual(results, [connectionLost]);
  });
});
