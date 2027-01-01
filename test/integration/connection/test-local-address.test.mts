import type { LookupAddress, LookupOptions } from 'node:dns';
import type { Connection } from '../../../index.js';
import dns from 'node:dns';
import process from 'node:process';
import { describe, it, skip, strict } from 'poku';
import mysql from '../../../index.js';
import { createServer } from '../../common.test.mjs';

if (typeof Deno !== 'undefined') skip('Deno: process is not terminated');

const hasLoopbackAlias = process.platform !== 'darwin';
const UNASSIGNED_ADDRESS = '192.0.2.1';
const sourceAddresses: (string | undefined)[] = [];

const server = await new Promise<ReturnType<typeof createServer>>((resolve) => {
  const listening = createServer(
    () => resolve(listening),
    (conn: Connection) => {
      // @ts-expect-error: internal access
      sourceAddresses.push(conn.stream.remoteAddress);
    }
  );
});

const connectFrom = async (localAddress: string, host = '127.0.0.1') => {
  const connection = mysql.createConnection({
    host,
    // @ts-expect-error: internal access
    port: server._port,
    localAddress,
  });
  const error = await new Promise<NodeJS.ErrnoException | null>((resolve) => {
    connection.connect((err) => resolve(err));
  });
  connection.destroy();
  return error;
};

await describe('localAddress is the source address of the TCP connection', async () => {
  if (hasLoopbackAlias) {
    await it('should connect from the given address', async () => {
      strict.equal(await connectFrom('127.0.0.2'), null);
      strict.match(String(sourceAddresses.pop()), /(^|:)127\.0\.0\.2$/);
    });
  }

  await it('should use the address of the host that has the same family', async () => {
    const originalLookup = dns.lookup;
    const lookupByFamily = (
      _host: string,
      options: LookupOptions,
      callback: (
        error: NodeJS.ErrnoException | null,
        address: string | LookupAddress[],
        family: number
      ) => void
    ) =>
      originalLookup(
        options.family === 4 ? '127.0.0.1' : '::1',
        options,
        callback
      );
    Object.assign(dns, { lookup: lookupByFamily });

    const error = await connectFrom('127.0.0.1', 'dual-stack.test');
    dns.lookup = originalLookup;

    strict.equal(error, null);
  });

  await it('should fail when the machine does not have the address', async () => {
    const error = await connectFrom(UNASSIGNED_ADDRESS);
    strict.equal(error?.code, 'EADDRNOTAVAIL');
  });
});

// @ts-expect-error: TODO: implement typings
server.close();
