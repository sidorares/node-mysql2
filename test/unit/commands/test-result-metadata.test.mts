import { inspect } from 'node:util';
import { describe, it, strict } from 'poku';
import ResultMetadata from '../../../lib/commands/result_metadata.js';
import ColumnDefinition from '../../../lib/packets/column_definition.js';
import Packet from '../../../lib/packets/packet.js';

const columnBytes = (name: string, sequenceId: number): Buffer => {
  const packet = ColumnDefinition.toPacket(
    {
      catalog: 'def',
      schema: 'some_db',
      name,
      orgName: name,
      table: 'some_tbl',
      orgTable: 'some_tbl',
      characterSet: 0x21,
      columnLength: 500,
      flags: 32896,
      columnType: 0x8,
      decimals: 1,
    },
    sequenceId
  );
  packet.writeHeader(sequenceId);
  return packet.buffer;
};

const packetAt = (buffer: Buffer, start: number, end: number) =>
  new Packet(0, buffer, start, end);

const parse = (bytes: Buffer) =>
  new ColumnDefinition(packetAt(bytes, 0, bytes.length), 'utf8', false);

const publicState = (field: object) =>
  JSON.stringify(Object.entries(field).filter(([key]) => !key.startsWith('_')));

const lazyNames = (field: object) =>
  ['catalog', 'schema', 'table', 'orgTable', 'orgName', 'db'].map((key) =>
    Reflect.get(field, key)
  );

describe('ResultMetadata: definitions parsed from the kept bytes', () => {
  const parts = [columnBytes('a', 2), columnBytes('bb', 3)];
  const metadata = ResultMetadata.fromPackets(parts, 'utf8', false);

  it('should equal definitions parsed from the packets themselves', () => {
    for (let i = 0; i < parts.length; ++i) {
      const fresh = parse(parts[i]);
      const kept = metadata.fields[i];
      strict.deepEqual(Object.keys(kept), Object.keys(fresh));
      strict.equal(publicState(kept), publicState(fresh));
      strict.deepEqual(lazyNames(kept), lazyNames(fresh));
      strict.equal(inspect(kept), inspect(fresh));
    }
  });

  it('should keep its own copy of the bytes', () => {
    parts[0].fill(0);
    strict.equal(metadata.fields[0].name, 'a');
    strict.equal(metadata.fields[0].table, 'some_tbl');
  });
});

describe('ResultMetadata: block comparison', () => {
  const parts = [columnBytes('a', 2), columnBytes('bb', 3)];
  const metadata = ResultMetadata.fromPackets(parts, 'utf8', false);
  const block = Buffer.concat(parts);
  const prefix = Buffer.from([1, 2, 3]);
  const chunk = Buffer.concat([prefix, block, Buffer.from([9, 9])]);

  it('should match the same bytes inside a larger buffer', () => {
    strict.equal(metadata.matchesBlock(chunk, prefix.length), true);
  });

  it('should not read past the end of a buffer that holds only part of the block', () => {
    const cut = chunk.subarray(0, prefix.length + block.length - 1);
    strict.equal(metadata.matchesBlock(cut, prefix.length), false);
  });

  it('should not match when one byte differs', () => {
    const changed = Buffer.from(chunk);
    changed[prefix.length + block.length - 2] ^= 1;
    strict.equal(metadata.matchesBlock(changed, prefix.length), false);
  });

  it('should not match when a sequence id differs', () => {
    const changed = Buffer.from(chunk);
    changed[prefix.length + 3] = 7;
    strict.equal(metadata.matchesBlock(changed, prefix.length), false);
  });
});

describe('ResultMetadata: packet comparison', () => {
  const parts = [columnBytes('a', 2), columnBytes('bb', 3)];
  const metadata = ResultMetadata.fromPackets(parts, 'utf8', false);

  it('should match the payload whatever the header sequence id', () => {
    const renumbered = columnBytes('bb', 9);
    strict.equal(
      metadata.matchesPayload(1, packetAt(renumbered, 0, renumbered.length)),
      true
    );
  });

  it('should not match a payload of another length', () => {
    const other = columnBytes('bbb', 3);
    strict.equal(
      metadata.matchesPayload(1, packetAt(other, 0, other.length)),
      false
    );
  });

  it('should not match a payload of the same length with other bytes', () => {
    const other = columnBytes('cc', 3);
    strict.equal(
      metadata.matchesPayload(1, packetAt(other, 0, other.length)),
      false
    );
  });

  it('should return the kept packets before an index', () => {
    const prefix = metadata.prefix(1);
    strict.equal(prefix.length, 1);
    strict.equal(Buffer.compare(prefix[0], parts[0]), 0);
  });
});

describe('ResultMetadata: connection state', () => {
  const metadata = ResultMetadata.fromPackets(
    [columnBytes('a', 2)],
    'utf8',
    false
  );

  it('should fit a connection with the same encoding and metadata mode', () => {
    strict.equal(
      metadata.fits(1, {
        clientEncoding: 'utf8',
        _mariadbExtendedMetadata: false,
      }),
      true
    );
  });

  it('should not fit another column count, encoding or metadata mode', () => {
    strict.equal(
      metadata.fits(2, {
        clientEncoding: 'utf8',
        _mariadbExtendedMetadata: false,
      }),
      false
    );
    strict.equal(
      metadata.fits(1, {
        clientEncoding: 'cp1251',
        _mariadbExtendedMetadata: false,
      }),
      false
    );
    strict.equal(
      metadata.fits(1, {
        clientEncoding: 'utf8',
        _mariadbExtendedMetadata: true,
      }),
      false
    );
  });
});

describe('ColumnDefinition: copy', () => {
  const bytes = columnBytes('name', 2);

  it('should be indistinguishable from a definition parsed from the same bytes', () => {
    const fresh = parse(bytes);
    const copy = parse(bytes).copy();
    strict.ok(copy instanceof ColumnDefinition);
    strict.equal(copy.constructor, ColumnDefinition);
    strict.deepEqual(Object.keys(copy), Object.keys(fresh));
    strict.equal(JSON.stringify(copy), JSON.stringify(fresh));
    strict.deepEqual(lazyNames(copy), lazyNames(fresh));
    strict.equal(inspect(copy), inspect(fresh));
  });

  it('should not share changes with its source', () => {
    const source = parse(bytes);
    const copy = source.copy();
    copy.name = 'changed';
    copy.flags = 0;
    strict.equal(source.name, 'name');
    strict.equal(source.flags, 32896);
    strict.equal(source.copy().name, 'name');
  });

  it('should carry extended metadata only when the source has it', () => {
    const plain = parse(bytes).copy();
    strict.equal(Object.hasOwn(plain, 'extendedTypeName'), false);
    strict.equal(Object.hasOwn(plain, 'extendedFormat'), false);

    const tagged = parse(bytes);
    tagged.extendedTypeName = 'uuid';
    const copy = tagged.copy();
    strict.equal(copy.extendedTypeName, 'uuid');
    strict.equal(Object.hasOwn(copy, 'extendedFormat'), false);
  });
});
