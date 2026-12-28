import type { RowDataPacket, TypeCastField } from '../../../index.js';
import { describe, it, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

await describe('typeCast accessors on fixed-width columns', async () => {
  const connection = createConnection().promise();
  const string = (field: TypeCastField) => field.string();
  const buffer = (field: TypeCastField) => field.buffer();

  await connection.query(
    `CREATE TEMPORARY TABLE fixed_width (
      a_tinyint TINYINT, a_smallint SMALLINT, a_mediumint MEDIUMINT, an_int INT,
      a_bigint BIGINT, a_year YEAR, a_float FLOAT, a_double DOUBLE,
      a_varchar VARCHAR(10)
    )`
  );
  await connection.query(
    `INSERT INTO fixed_width VALUES
      (-128, -300, -8388608, 1, 9007199254740993, 2026, 1.5, -0.1, 'after'),
      (127, 251, 255, -1, -1, 0, -2.25, 12345.678, 'after'),
      (NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'after')`
  );

  await it('field.string() returns the same text as query()', async () => {
    const sql = 'SELECT a_float, a_double, a_year, a_varchar FROM fixed_width';
    const [queried] = await connection.query<RowDataPacket[]>({
      sql,
      typeCast: string,
    });
    const [executed] = await connection.execute<RowDataPacket[]>({
      sql,
      typeCast: string,
    });

    strict.deepEqual(executed, queried);
  });

  await it('field.buffer() returns the same bytes as typeCast: false', async () => {
    const sql = 'SELECT * FROM fixed_width';
    const [raw] = await connection.execute<RowDataPacket[]>({
      sql,
      typeCast: false,
    });
    const [executed] = await connection.execute<RowDataPacket[]>({
      sql,
      typeCast: buffer,
    });

    strict.deepEqual(executed, raw);
  });

  await connection.end();
});
