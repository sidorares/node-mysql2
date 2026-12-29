import { once } from 'node:events';
import { describe, it, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

await describe('Result set indexes', async () => {
  const connection = createConnection({ multipleStatements: true });

  await it('indexes empty results, OK packets and rows on the query and stream', async () => {
    const query = connection.query(
      'SELECT 1 FROM DUAL WHERE 0; DO 1; SELECT 2'
    );
    const stream = query.stream();
    const queryIndexes: number[] = [];
    const streamIndexes: number[] = [];

    for (const event of ['fields', 'result']) {
      query.on(event, (_value, index: number) => queryIndexes.push(index));
      stream.on(event, (_value, index: number) => streamIndexes.push(index));
    }

    stream.resume();
    await once(stream, 'end');

    strict.deepEqual(queryIndexes, [0, 1, 1, 2, 2]);
    strict.deepEqual(streamIndexes, queryIndexes);
  });

  await connection.promise().end();
});
