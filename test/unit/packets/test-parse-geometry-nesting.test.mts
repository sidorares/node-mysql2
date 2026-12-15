import { describe, it, strict } from 'poku';
import Packet from '../../../lib/packets/packet.js';

const WKB_POINT = 1;
const WKB_MULTI_POINT = 4;
const WKB_GEOMETRY_COLLECTION = 7;

const lengthCoded = (length: number): Buffer => {
  if (length < 0xfb) return Buffer.from([length]);

  const encoded = Buffer.alloc(4);
  encoded[0] = 0xfd;
  encoded.writeUIntLE(length, 1, 3);
  return encoded;
};

const parseGeometry = (wkb: Buffer): unknown => {
  const srid = Buffer.alloc(4, 0);
  const value = Buffer.concat([srid, wkb]);
  const buffer = Buffer.concat([
    Buffer.alloc(4, 0),
    lengthCoded(value.length),
    value,
  ]);

  return new Packet(0, buffer, 0, buffer.length).parseGeometryValue();
};

const header = (wkbType: number, count: number): Buffer => {
  const encoded = Buffer.alloc(9);
  encoded[0] = 1;
  encoded.writeUInt32LE(wkbType, 1);
  encoded.writeUInt32LE(count, 5);
  return encoded;
};

const point = (x: number, y: number): Buffer => {
  const encoded = Buffer.alloc(21);
  encoded[0] = 1;
  encoded.writeUInt32LE(WKB_POINT, 1);
  encoded.writeDoubleLE(x, 5);
  encoded.writeDoubleLE(y, 13);
  return encoded;
};

const nestedCollections = (depth: number): Buffer =>
  Buffer.concat([
    ...Array.from({ length: depth }, () => header(WKB_GEOMETRY_COLLECTION, 1)),
    point(1, 2),
  ]);

const depthOf = (geometry: unknown): number => {
  let depth = 0;
  let current = geometry;
  while (Array.isArray(current)) {
    depth++;
    current = current[0];
  }
  return depth;
};

describe('parseGeometryValue: nested collections', () => {
  it('should keep the order and shape of mixed collections', () => {
    const wkb = Buffer.concat([
      header(WKB_GEOMETRY_COLLECTION, 4),
      point(1, 2),
      header(WKB_MULTI_POINT, 2),
      point(3, 4),
      point(5, 6),
      header(WKB_GEOMETRY_COLLECTION, 0),
      header(WKB_GEOMETRY_COLLECTION, 1),
      header(WKB_GEOMETRY_COLLECTION, 1),
      point(7, 8),
    ]);

    strict.deepStrictEqual(parseGeometry(wkb), [
      { x: 1, y: 2 },
      [
        { x: 3, y: 4 },
        { x: 5, y: 6 },
      ],
      [],
      [[{ x: 7, y: 8 }]],
    ]);
  });

  it('should parse collections nested deeper than the call stack allows', () => {
    const depth = 100_000;
    const geometry = parseGeometry(nestedCollections(depth));

    strict.strictEqual(depthOf(geometry), depth);
  });

  it('should return null when a nested collection runs past the value', () => {
    const wkb = Buffer.concat([
      header(WKB_GEOMETRY_COLLECTION, 1),
      header(WKB_GEOMETRY_COLLECTION, 2),
      point(1, 2),
    ]);

    strict.strictEqual(parseGeometry(wkb), null);
  });

  it('should return null instead of padding every level that runs past the value', () => {
    const depth = 3000;
    const levels: Buffer[] = [];
    let remaining = depth * 9;
    for (let level = 0; level < depth; level++) {
      remaining -= 9;
      levels.push(
        header(WKB_GEOMETRY_COLLECTION, Math.max(1, Math.floor(remaining / 9)))
      );
    }

    strict.strictEqual(parseGeometry(Buffer.concat(levels)), null);
  });
});
