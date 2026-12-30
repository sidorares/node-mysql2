import type { RowDataPacket } from '../../../promise.js';
import { describe, it, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

type ValueRow = RowDataPacket & { value: number };

await describe('unprepare() with named placeholders', async () => {
  const base = createConnection({ namedPlaceholders: true });
  const connection = base.promise();

  await it('should close the statement cached by execute()', async () => {
    const sql = 'SELECT :a + :b AS value';

    await connection.execute(sql, { a: 1, b: 2 });

    strict.ok(base.unprepare(sql));
    strict.equal(base.unprepare(sql), undefined);
  });

  await it('should let execute() prepare the same SQL again', async () => {
    const sql = 'SELECT :a AS value';

    await connection.execute(sql, { a: 1 });
    base.unprepare(sql);
    const [rows] = await connection.execute<ValueRow[]>(sql, { a: 2 });

    strict.deepEqual(rows, [{ value: 2 }]);
  });

  await it('should close a statement executed with an array of values', async () => {
    const sql = 'SELECT ? AS value';

    await connection.execute(sql, [1]);

    strict.ok(base.unprepare(sql));
  });

  await it('should ignore SQL that was never executed', () => {
    strict.equal(base.unprepare('SELECT :never AS value'), undefined);
  });

  await connection.end();
});

await describe('unprepare() without named placeholders', async () => {
  const base = createConnection();
  const connection = base.promise();

  await it('should not treat a colon as a placeholder', async () => {
    const sql = 'SELECT ? AS value';

    await connection.execute(sql, [1]);

    strict.equal(base.unprepare('SELECT :a AS value'), undefined);
    strict.ok(base.unprepare(sql));
  });

  await connection.end();
});
