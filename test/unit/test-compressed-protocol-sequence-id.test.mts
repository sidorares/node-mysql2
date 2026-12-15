import zlib from 'node:zlib';
import { describe, it, strict } from 'poku';
import compressedProtocol from '../../lib/compressed_protocol.js';

const { enableCompression } = compressedProtocol;

type Packet = { buffer: Buffer; offset: number };

type MockConnection = {
  _command?: object;
  compressedSequenceId: number;
  write: () => void;
  handlePacket: (packet: Packet) => void;
  _handleNetworkError: (err: NodeJS.ErrnoException) => void;
  _bumpCompressedSequenceId: (numPackets: number) => void;
  _packetParserOptions: () => object;
  _warnPacketsOutOfOrder: (expected: number, received: number) => void;
  packetParser?: { execute: (chunk: Buffer) => void };
};

type Warning = { expected: number; received: number };

const buildCompressedFrame = (
  body: Buffer,
  declaredUncompressedLength: number,
  sequenceId: number
): Buffer => {
  const header = Buffer.alloc(7);

  header.writeUIntLE(body.length, 0, 3);
  header.writeUInt8(sequenceId, 3);
  header.writeUIntLE(declaredUncompressedLength, 4, 3);

  return Buffer.concat([header, body]);
};

// one MySQL packet whose single payload byte identifies it; the inner
// sequence id is deliberately unrelated to the compressed one
const innerPacket = (marker: number): Buffer =>
  Buffer.from([1, 0, 0, 42, marker]);

// a MySQL packet larger than the inline inflate limit
const largeInnerPacket = (marker: number): Buffer => {
  const packet = Buffer.alloc(20000, marker);
  packet.writeUIntLE(packet.length - 4, 0, 3);
  packet[3] = 42;
  return packet;
};

const connect = (
  delivered: number[],
  warnings: Warning[],
  onError: (err: NodeJS.ErrnoException) => void
): MockConnection => {
  const conn: MockConnection = {
    _command: {},
    compressedSequenceId: 0,
    write() {},
    _packetParserOptions: () => ({}),
    handlePacket(packet) {
      delivered.push(packet.buffer[packet.offset]);
    },
    _handleNetworkError: onError,
    _bumpCompressedSequenceId(numPackets) {
      conn.compressedSequenceId =
        (conn.compressedSequenceId + numPackets) % 256;
    },
    _warnPacketsOutOfOrder(expected, received) {
      warnings.push({ expected, received });
    },
  };
  enableCompression(conn);
  return conn;
};

const waitFor = (condition: () => boolean): Promise<void> =>
  new Promise((resolve) => {
    const check = (): void => {
      if (condition()) {
        resolve();
      } else {
        setImmediate(check);
      }
    };
    check();
  });

await describe('compressed protocol: packet order is checked on compressed packets', async () => {
  await it('accepts compressed packets in order, whatever the inner ids', () => {
    const delivered: number[] = [];
    const warnings: Warning[] = [];
    const conn = connect(delivered, warnings, (err) => {
      throw err;
    });
    conn.packetParser?.execute(
      Buffer.concat([
        buildCompressedFrame(innerPacket(1), 0, 0),
        buildCompressedFrame(zlib.deflateSync(innerPacket(2)), 5, 1),
        buildCompressedFrame(innerPacket(3), 0, 2),
      ])
    );

    strict.deepEqual(delivered, [1, 2, 3]);
    strict.deepEqual(warnings, []);
    strict.equal(conn.compressedSequenceId, 3);
  });

  await it('warns once on a compressed packet out of order, then follows the server', () => {
    const delivered: number[] = [];
    const warnings: Warning[] = [];
    const conn = connect(delivered, warnings, (err) => {
      throw err;
    });
    conn.packetParser?.execute(
      Buffer.concat([
        buildCompressedFrame(innerPacket(1), 0, 0),
        buildCompressedFrame(innerPacket(2), 0, 5),
        buildCompressedFrame(innerPacket(3), 0, 6),
      ])
    );

    strict.deepEqual(delivered, [1, 2, 3]);
    strict.deepEqual(warnings, [{ expected: 1, received: 5 }]);
    strict.equal(conn.compressedSequenceId, 7);
  });

  await it('leaves a packet that arrives with no command waiting to handlePacket', () => {
    const delivered: number[] = [];
    const warnings: Warning[] = [];
    const conn = connect(delivered, warnings, (err) => {
      throw err;
    });
    conn.compressedSequenceId = 2;
    conn._command = undefined;
    conn.packetParser?.execute(buildCompressedFrame(innerPacket(1), 0, 0));

    strict.deepEqual(delivered, [1]);
    strict.deepEqual(warnings, []);
  });

  await it('checks packets queued behind an asynchronous inflate in arrival order', async () => {
    const delivered: number[] = [];
    const warnings: Warning[] = [];
    let failure: NodeJS.ErrnoException | null = null;
    const conn = connect(delivered, warnings, (err) => {
      failure = err;
    });
    const large = largeInnerPacket(0x41);
    conn.packetParser?.execute(
      Buffer.concat([
        buildCompressedFrame(zlib.deflateSync(large), large.length, 0),
        buildCompressedFrame(innerPacket(2), 0, 1),
      ])
    );
    await waitFor(() => delivered.length === 2 || failure !== null);

    strict.equal(failure, null);
    strict.deepEqual(delivered, [0x41, 2]);
    strict.deepEqual(warnings, []);
    strict.equal(conn.compressedSequenceId, 2);
  });
});
