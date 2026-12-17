import type { FieldPacket, RowDataPacket } from '../../../promise.js';
import { inspect } from 'node:util';
import { describe, it, strict } from 'poku';
import driver from '../../../index.js';
import { createConnection } from '../../common.test.mjs';

const table = 'execute_metadata_reuse';
const sql = `SELECT * FROM ${table} WHERE id = ?`;

const describeField = (field: FieldPacket) => ({
  keys: Object.keys(field).filter((key) => !key.startsWith('_')),
  public: JSON.stringify(
    Object.entries(field).filter(([key]) => !key.startsWith('_'))
  ),
  inspect: inspect(field),
  names: [
    field.catalog,
    field.schema,
    field.table,
    field.orgTable,
    field.name,
    field.orgName,
    field.db,
  ],
});

await describe('Execute: column definitions reused across results', async () => {
  const connection = createConnection().promise();

  await connection.query(`DROP TABLE IF EXISTS ${table}`);
  await connection.query(
    `CREATE TABLE ${table} (id INT PRIMARY KEY, label VARCHAR(20), created DATETIME)`
  );
  await connection.query(
    `INSERT INTO ${table} VALUES (1, 'one', '2026-01-02 03:04:05'), (2, 'two', '2026-02-03 04:05:06')`
  );

  const statement = await connection.prepare(sql);
  const [firstRows, firstFields] = await statement.execute([1]);
  const [secondRows, secondFields] = await statement.execute([2]);
  const [thirdRows, thirdFields] = await statement.execute([1]);
  const described = [firstFields, secondFields, thirdFields].map((fields) =>
    fields.map(describeField)
  );

  await it('should keep the metadata once the statement runs again', () => {
    // @ts-expect-error: internal access
    const kept = statement.statement._resultMetadata;
    strict.ok(kept);
    strict.equal(kept.fields.length, 3);
    for (let i = 0; i < thirdFields.length; ++i) {
      strict.equal(thirdFields[i], kept.fields[i]);
      strict.ok(Object.isFrozen(thirdFields[i]));
    }
  });

  await it('should hand out definitions equal to freshly parsed ones', () => {
    strict.deepEqual(described[1], described[0]);
    strict.deepEqual(described[2], described[0]);
  });

  await it('should parse rows the same way', () => {
    strict.deepEqual(thirdRows, firstRows);
    const [row] = secondRows as RowDataPacket[];
    strict.equal(row.id, 2);
    strict.equal(row.label, 'two');
    strict.ok(row.created instanceof Date);
  });

  await it('should share frozen definitions between reused results', async () => {
    const [, laterFields] = await statement.execute([1]);
    strict.notEqual(laterFields, thirdFields);
    for (let i = 0; i < laterFields.length; ++i) {
      strict.equal(laterFields[i], thirdFields[i]);
    }
    strict.equal(Reflect.set(laterFields[1], 'encoding', 'latin1'), false);
    strict.equal(laterFields[1].encoding, firstFields[1].encoding);
  });

  await it('should not let a change to an unshared definition reach later results', async () => {
    strict.equal(Reflect.set(secondFields[1], 'name', 'changed'), true);
    const [, laterFields] = await statement.execute([1]);
    strict.equal(laterFields[1].name, 'label');
    strict.equal(thirdFields[1].name, 'label');
  });

  await it('should follow options that change the row parser', async () => {
    const [asArray] = await connection.execute({ sql, rowsAsArray: true }, [1]);
    strict.deepEqual((asArray as unknown[][])[0].slice(0, 2), [1, 'one']);

    const [asStrings] = await connection.execute(
      { sql, dateStrings: true },
      [1]
    );
    strict.equal(
      (asStrings as RowDataPacket[])[0].created,
      '2026-01-02 03:04:05'
    );

    const seen: string[] = [];
    const [cast] = await connection.execute(
      {
        sql,
        typeCast: (field, next) => {
          seen.push(field.name);
          return next();
        },
      },
      [1]
    );
    strict.deepEqual(seen, ['id', 'label', 'created']);
    strict.equal((cast as RowDataPacket[])[0].label, 'one');

    const [plain] = await connection.execute(sql, [1]);
    strict.deepEqual(plain, firstRows);
  });

  await it('should still parse after the parser cache is cleared', async () => {
    driver.clearParserCache();
    const [rows] = await statement.execute([2]);
    strict.deepEqual(rows, secondRows);
  });

  await it('should pick up a column the table gains', async () => {
    await connection.query(
      `ALTER TABLE ${table} ADD COLUMN note VARCHAR(10) DEFAULT 'n'`
    );
    const [rows, fields] = await statement.execute([1]);
    strict.deepEqual(
      fields.map((field) => field.name),
      ['id', 'label', 'created', 'note']
    );
    strict.equal((rows as RowDataPacket[])[0].note, 'n');

    const [again, againFields] = await statement.execute([2]);
    strict.equal(againFields.length, 4);
    strict.equal((again as RowDataPacket[])[0].note, 'n');
  });

  await it('should pick up a renamed column with the same byte length', async () => {
    await connection.query(
      `ALTER TABLE ${table} CHANGE COLUMN note mark VARCHAR(10) DEFAULT 'n'`
    );
    const [rows, fields] = await statement.execute([1]);
    strict.equal(fields[3].name, 'mark');
    strict.equal((rows as RowDataPacket[])[0].mark, 'n');
    strict.equal('note' in (rows as RowDataPacket[])[0], false);
  });

  await statement.close();
  await connection.query(`DROP TABLE IF EXISTS ${table}`);
  await connection.end();
});
