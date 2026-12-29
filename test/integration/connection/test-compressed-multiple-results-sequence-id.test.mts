import type { RowDataPacket } from '../../../promise.js';
import { describe, it, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

/**
 * With compression, the server flushes at the end of every result set and
 * renumbers the packets inside the next compressed packet after the
 * compressed ones, so a CALL or a multi-statement query used to print
 * "got packets out of order" for the packets that followed.
 *
 * @see https://github.com/sidorares/node-mysql2/issues/778
 */

const procedure = 'compressed_sequence_id_two_result_sets';
const twoResultSets = 'SELECT 1 AS n UNION ALL SELECT 2; SELECT 3 AS n';

const valuesOf = (resultSets: RowDataPacket[][]) =>
  resultSets.slice(0, 2).map((rows) => rows.map((row) => Number(row.n)));

await describe('Compressed protocol: replies with several result sets', async () => {
  const connection = createConnection({
    compress: true,
    multipleStatements: true,
  });
  const warnings: string[] = [];
  connection.on('warn', (warning: Error) => warnings.push(warning.message));
  const conn = connection.promise();

  await conn.query(`DROP PROCEDURE IF EXISTS ${procedure}`);
  await conn.query(
    `CREATE PROCEDURE ${procedure}() BEGIN ${twoResultSets}; END`
  );

  await it('CALL of a procedure returning two result sets', async () => {
    const earlierWarnings = warnings.length;
    const [resultSets] = await conn.query<RowDataPacket[][]>(
      `CALL ${procedure}()`
    );

    strict.deepEqual(valuesOf(resultSets), [[1, 2], [3]]);
    strict.deepEqual(warnings.slice(earlierWarnings), []);
  });

  await it('multi-statement query returning two result sets', async () => {
    const earlierWarnings = warnings.length;
    const [resultSets] = await conn.query<RowDataPacket[][]>(twoResultSets);

    strict.deepEqual(valuesOf(resultSets), [[1, 2], [3]]);
    strict.deepEqual(warnings.slice(earlierWarnings), []);
  });

  await conn.query(`DROP PROCEDURE IF EXISTS ${procedure}`);
  await conn.end();
});
