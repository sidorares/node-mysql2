import { mysql } from '../../../index.test.js';
import { access, uriAccess } from '../../baseConnection.test.js';

const poolCluster = mysql.createPoolCluster();

poolCluster.add('cluster1', uriAccess);
poolCluster.add('cluster2', access);

const conn = poolCluster.of('cluster1');

/** @ts-expect-error: PoolNamespace can't be a `PoolConnection` */
conn.release();

const pattern = /^cluster[12]$/;
poolCluster.of(pattern, 'ORDER');
poolCluster.getConnection(pattern, (_err, connection) => connection.release());
poolCluster.getConnection(pattern, 'ORDER', (_err, connection) =>
  connection.release()
);
