import type { Connection, Query, QueryError } from '../../../index.js';
import { describe, it, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

type Callback = (err: QueryError | null, rows?: unknown) => void;
type Send = (connection: Connection, value: number, cb?: Callback) => Query;

const sql = 'SELECT (SELECT 1 UNION SELECT ?) AS n';
const validValue = 1;
const failingValue = 2;
const timeout = 60000;

const commands: [name: string, send: Send][] = [
  [
    'query()',
    (connection, value, cb) =>
      connection.query({ sql, values: [value], timeout }, cb),
  ],
  [
    'execute()',
    (connection, value, cb) =>
      connection.execute({ sql, values: [value], timeout }, cb),
  ],
];

for (const [name, send] of commands) {
  await describe(`a server error for a timed out ${name}`, async () => {
    const connection = createConnection();
    const callbackErrors: (string | undefined)[] = [];
    const emittedErrors: (string | undefined)[] = [];

    const readValid = () =>
      new Promise<unknown>((resolve, reject) => {
        send(connection, validValue, (err, rows) =>
          err ? reject(err) : resolve(rows)
        );
      });

    await readValid();

    const withCallback = send(connection, failingValue, (err) => {
      callbackErrors.push(err?.code);
    });
    // @ts-expect-error: internal access
    withCallback._handleTimeoutError();

    await connection.promise().ping();

    const withEvents = send(connection, failingValue);
    withEvents.on('error', (err: QueryError) => {
      emittedErrors.push(err.code);
    });
    // @ts-expect-error: internal access
    withEvents._handleTimeoutError();

    const rows = await readValid();

    it('should call the callback only with the timeout', () => {
      strict.deepEqual(callbackErrors, ['PROTOCOL_SEQUENCE_TIMEOUT']);
    });

    it('should emit only the timeout', () => {
      strict.deepEqual(emittedErrors, ['PROTOCOL_SEQUENCE_TIMEOUT']);
    });

    it('should keep the connection usable', () => {
      strict.deepEqual(rows, [{ n: 1 }]);
    });

    await connection.promise().end();
  });
}
