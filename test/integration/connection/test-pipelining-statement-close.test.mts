import type { RowDataPacket } from '../../../index.js';
import { describe, it, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

type ValueRow = RowDataPacket & { v: number };
type StatusRow = RowDataPacket & { Variable_name: string; Value: string };

const nextMacrotask = () => new Promise((resolve) => setImmediate(resolve));

const sessionCounters = async (
  db: ReturnType<ReturnType<typeof createConnection>['promise']>
) => {
  const [rows] = await db.query<StatusRow[]>(
    "SHOW SESSION STATUS WHERE Variable_name IN ('Com_stmt_prepare', 'Com_stmt_close')"
  );
  const counters: Record<string, number> = {};
  for (const row of rows) {
    counters[row.Variable_name] = Number(row.Value);
  }
  return counters;
};

await describe('Pipelining: a statement close goes out behind the commands in flight', async () => {
  const connection = createConnection({ pipelining: 32 });
  const db = connection.promise();

  await it('sends the close while an earlier query is still running', async () => {
    const statement = await db.prepare('SELECT ? AS v');
    const running = db.query('SELECT SLEEP(1)');
    await statement.close();
    await nextMacrotask();
    // @ts-expect-error: internal access
    const queued: number = connection._commands.length;
    strict.equal(queued, 0);
    await running;
  });

  await db.end();
});

await describe('Pipelining: statements evicted from the cache close in order', async () => {
  const connection = createConnection({
    pipelining: 32,
    maxPreparedStatements: 2,
  });
  const db = connection.promise();

  await it('keeps every result and closes each evicted statement once', async () => {
    const before = await sessionCounters(db);
    const values = await Promise.all(
      Array.from({ length: 200 }, (_, i) =>
        db
          .execute<ValueRow[]>(`SELECT ? + ${i % 20} AS v`, [i])
          .then(([rows]) => Number(rows[0].v))
      )
    );
    const after = await sessionCounters(db);

    strict.deepEqual(
      values,
      Array.from({ length: 200 }, (_, i) => i + (i % 20))
    );
    const prepared = after.Com_stmt_prepare - before.Com_stmt_prepare;
    const closed = after.Com_stmt_close - before.Com_stmt_close;
    strict.ok(prepared > 2);
    strict.ok(prepared - closed <= 2, `${prepared} prepared, ${closed} closed`);
  });

  await db.end();
});
