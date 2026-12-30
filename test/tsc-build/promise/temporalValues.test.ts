import type { TemporalValue } from 'sql-escaper';
import { mysql, mysqlp } from '../index.test.js';
import { access } from './baseConnection.test.js';

// Temporal values are accepted by `execute()` as they are by `query()`
{
  const temporal: TemporalValue = {
    [Symbol.toStringTag]: 'Temporal.Instant',
    epochMilliseconds: 0,
    toString: () => '1970-01-01T00:00:00Z',
  };

  const conn = mysql.createConnection(access);
  conn.query('SELECT ?', [temporal]);
  conn.execute('SELECT ?', [temporal]);

  (async () => {
    const connp = await mysqlp.createConnection(access);
    await connp.query('SELECT ?', [temporal]);
    await connp.execute('SELECT ?', [temporal]);
  })();
}
