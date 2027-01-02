import { describe, it, strict } from 'poku';
import Packet from '../../../lib/packets/packet.js';

const VECTOR_NULL = Buffer.from([0xfb]);
const EMPTY_VECTOR = Buffer.from([0]);

const packetOf = (value: Buffer): InstanceType<typeof Packet> => {
  const buffer = Buffer.concat([Buffer.alloc(4), value]);

  return new Packet(0, buffer, 0, buffer.length);
};

const vectorOf = (values: number[]): Buffer => {
  const floats = Buffer.alloc(values.length * 4);
  values.forEach((value, i) => floats.writeFloatLE(value, i * 4));

  return Buffer.concat([Buffer.from([floats.length]), floats]);
};

describe('Packet: parseVector', () => {
  it('should return null for a NULL value of the text protocol', () => {
    const packet = packetOf(Buffer.concat([VECTOR_NULL, vectorOf([1.5])]));

    strict.equal(packet.parseVector(), null);
    strict.deepEqual(packet.parseVector(), [1.5]);
  });

  it('should return the floats of a vector', () => {
    strict.deepEqual(
      packetOf(vectorOf([1.5, -2, 0])).parseVector(),
      [1.5, -2, 0]
    );
  });

  it('should return an empty array for a zero-length value', () => {
    strict.deepEqual(packetOf(EMPTY_VECTOR).parseVector(), []);
  });
});
