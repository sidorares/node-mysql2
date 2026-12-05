import { Buffer } from 'node:buffer';
import zlib from 'node:zlib';
import { describe, it, strict } from 'poku';
import compressedProtocol from '../../lib/compressed_protocol.js';
import PacketParser from '../../lib/packet_parser.js';
import Packet from '../../lib/packets/packet.js';

const { enableCompression } = compressedProtocol;

type PacketInstance = InstanceType<typeof Packet>;

type ParserOptions = {
  maxAllowedPacket?: number;
  onError: (err: NodeJS.ErrnoException) => void;
};

type MockConnection = {
  write: () => void;
  handlePacket: (packet: PacketInstance) => void;
  _handleNetworkError: (err: NodeJS.ErrnoException) => void;
  _bumpCompressedSequenceId: (numPackets: number) => void;
  _packetParserOptions: () => ParserOptions;
  packetParser?: { execute: (chunk: Buffer) => void };
};

const MAX_PACKET_LENGTH = 0xffffff;
const MAX_COMPRESSED_LENGTH = 16777210;

const fragment = (headerLength: number, length: number, sequenceId: number) => {
  const packet = Buffer.alloc(headerLength + length);
  packet.writeUIntLE(length, 0, 3);
  packet[3] = sequenceId;
  return packet;
};

const parse = (
  chunks: Buffer[],
  headerLength: number,
  maxAllowedPacket?: number
) => {
  const packets: number[] = [];
  const errors: NodeJS.ErrnoException[] = [];
  const parser = new PacketParser(
    (packet: PacketInstance) => {
      packets.push(packet.numPackets);
    },
    headerLength,
    {
      maxAllowedPacket,
      onError: (err: NodeJS.ErrnoException) => errors.push(err),
    }
  );
  for (const chunk of chunks) {
    parser.execute(chunk);
  }
  return { packets, errors, parser };
};

const splitInHalves = (buffer: Buffer): Buffer[] => {
  const middle = Math.floor(buffer.length / 2);
  return [buffer.subarray(0, middle), buffer.subarray(middle)];
};

const assertPacketTooLarge = (errors: NodeJS.ErrnoException[]) => {
  strict.equal(errors.length, 1);
  strict.equal(errors[0].code, 'ER_NET_PACKET_TOO_LARGE');
  strict.equal(errors[0].errno, 1153);
  strict.equal(Reflect.get(errors[0], 'fatal'), true);
};

describe('PacketParser: maxAllowedPacket', () => {
  for (const headerLength of [4, 7]) {
    const full = fragment(headerLength, MAX_PACKET_LENGTH, 0);
    const second = fragment(headerLength, MAX_PACKET_LENGTH, 1);
    const last = fragment(headerLength, 10, 2);

    it(`header ${headerLength}: reassembles a packet within the limit`, () => {
      const { packets, errors } = parse(
        [full, second, last],
        headerLength,
        2 * MAX_PACKET_LENGTH + 10
      );

      strict.equal(errors.length, 0);
      strict.equal(packets.length, 1);
      strict.deepEqual(packets, [3]);
    });

    it(`header ${headerLength}: rejects fragments past the limit in one chunk`, () => {
      const { packets, errors, parser } = parse(
        [Buffer.concat([full, second, last])],
        headerLength,
        MAX_PACKET_LENGTH
      );

      assertPacketTooLarge(errors);
      strict.equal(packets.length, 0);
      strict.equal(parser.largePacketParts.length, 0);
    });

    it(`header ${headerLength}: rejects fragments past the limit across chunks`, () => {
      const { packets, errors } = parse(
        [...splitInHalves(full), ...splitInHalves(second)],
        headerLength,
        MAX_PACKET_LENGTH
      );

      assertPacketTooLarge(errors);
      strict.equal(packets.length, 0);
    });

    it(`header ${headerLength}: ignores every chunk after the limit is passed`, () => {
      const { packets, errors, parser } = parse(
        [full, second, fragment(headerLength, 1, 0)],
        headerLength,
        MAX_PACKET_LENGTH
      );
      parser.execute(fragment(headerLength, 1, 0));

      assertPacketTooLarge(errors);
      strict.equal(packets.length, 0);
    });
  }

  it('header 4: accepts a single packet at the limit', () => {
    const { packets, errors } = parse([fragment(4, 1024, 0)], 4, 1024);

    strict.equal(errors.length, 0);
    strict.deepEqual(packets, [1]);
  });

  it('header 4: rejects a single packet past the limit before its payload arrives', () => {
    const header = fragment(4, 1025, 0).subarray(0, 4);
    const { packets, errors, parser } = parse([header], 4, 1024);

    assertPacketTooLarge(errors);
    strict.equal(packets.length, 0);
    strict.equal(parser.bufferLength, 0);
  });

  for (const split of [1, 2]) {
    it(`header 4: rejects a packet past the limit when its length arrives split after ${split} byte(s)`, () => {
      const packet = fragment(4, 0x020000, 0);
      const { packets, errors } = parse(
        [packet.subarray(0, split), packet.subarray(split)],
        4,
        0x010000
      );

      assertPacketTooLarge(errors);
      strict.equal(packets.length, 0);
    });
  }

  it('header 7: accepts a frame past the limit that is not a fragment', () => {
    const { packets, errors } = parse([fragment(7, 4096, 0)], 7, 1024);

    strict.equal(errors.length, 0);
    strict.deepEqual(packets, [1]);
  });

  it('defaults to the 1 GiB MySQL max_allowed_packet ceiling', () => {
    const parser = new PacketParser(() => {});

    strict.equal(parser.maxAllowedPacket, 1073741824);
  });
});

const compressedFrames = (inner: Buffer): Buffer[] => {
  const frames: Buffer[] = [];
  for (let start = 0; start < inner.length; start += MAX_COMPRESSED_LENGTH) {
    const payload = inner.subarray(start, start + MAX_COMPRESSED_LENGTH);
    const body = zlib.deflateSync(payload);
    const header = Buffer.alloc(7);
    header.writeUIntLE(body.length, 0, 3);
    header[3] = frames.length;
    header.writeUIntLE(payload.length, 4, 3);
    frames.push(header, body);
  }
  return frames;
};

const feedCompressed = (
  frames: Buffer[],
  maxAllowedPacket?: number
): Promise<{ error?: NodeJS.ErrnoException; numPackets?: number }> =>
  new Promise((resolve) => {
    const conn: MockConnection = {
      write() {},
      handlePacket(packet) {
        resolve({ numPackets: packet.numPackets });
      },
      _handleNetworkError(error) {
        resolve({ error });
      },
      _bumpCompressedSequenceId() {},
      _packetParserOptions: () => ({
        maxAllowedPacket,
        onError: (error) => resolve({ error }),
      }),
    };
    enableCompression(conn);
    const { packetParser } = conn;
    if (!packetParser) throw new Error('packetParser was not installed');
    for (const frame of frames) {
      packetParser.execute(frame);
    }
  });

await describe('compressed protocol: maxAllowedPacket on inflated packets', async () => {
  const inner = Buffer.concat([
    fragment(4, MAX_PACKET_LENGTH, 0),
    fragment(4, MAX_PACKET_LENGTH, 1),
    fragment(4, 10, 2),
  ]);
  const frames = compressedFrames(inner);

  await it('rejects inflated fragments past the limit', async () => {
    const { error, numPackets } = await feedCompressed(
      frames,
      MAX_PACKET_LENGTH
    );

    strict.equal(numPackets, undefined);
    assertPacketTooLarge(error ? [error] : []);
  });

  await it('delivers inflated fragments within the limit', async () => {
    const { error, numPackets } = await feedCompressed(frames);

    strict.equal(error, undefined);
    strict.equal(numPackets, 3);
  });
});
