import type { ResultSetHeader } from '../../../promise.js';
import process from 'node:process';
import { describe, it, skip, strict } from 'poku';
import { createConnection } from '../../common.test.mjs';

if (`${process.env.MYSQL_CONNECTION_URL}`.includes('pscale_pw_')) {
  skip('Skipping test for PlanetScale');
}

await describe('Regression #4771: session state change tracking', async () => {
  const connection = createConnection().promise();

  await it('should report the change when a statement changes a tracked session state', async () => {
    await connection.query('SET SESSION session_track_state_change = ON');

    const [result] =
      await connection.query<ResultSetHeader>('SET @tracked = 1');

    // @ts-expect-error: TODO: implement typings
    strict.equal(result.stateChanges.trackStateChange, '1');
  });

  await connection.end();
});
