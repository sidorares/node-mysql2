import { describe, it, strict } from 'poku';
import mysql from '../../../index.js';
import ClientConstants from '../../../lib/constants/client.js';
import PacketParser from '../../../lib/packet_parser.js';
import ColumnDefinition from '../../../lib/packets/column_definition.js';
import Packet from '../../../lib/packets/packet.js';
import ResultSetHeader from '../../../lib/packets/resultset_header.js';
import getBinaryParser from '../../../lib/parsers/binary_parser.js';
import getStaticBinaryParser from '../../../lib/parsers/static_binary_parser.js';
import getStaticTextParser from '../../../lib/parsers/static_text_parser.js';
import getTextParser from '../../../lib/parsers/text_parser.js';

const { Types } = mysql;

const overrun = { code: 'PROTOCOL_PACKET_OVERRUN' };
const neighbour = Buffer.from('NEXT_PACKET_SECRET_0123456789');

const packetBeforeNeighbour = (body: number[]) => {
  const buffer = Buffer.concat([Buffer.alloc(4), Buffer.from(body), neighbour]);

  return new Packet(0, buffer, 0, 4 + body.length);
};

const twoBytesDeclaringFive = [0x05, 0x41, 0x42];

describe('Packet: length-driven reads stop at the packet boundary', () => {
  const readers: [string, (packet: Packet) => unknown][] = [
    ['readLengthCodedBuffer', (p) => p.readLengthCodedBuffer()],
    ['readLengthCodedString', (p) => p.readLengthCodedString('utf8')],
    ['parseLengthCodedInt', (p) => p.parseLengthCodedInt(false)],
    ['parseLengthCodedInt (big)', (p) => p.parseLengthCodedInt(true)],
    ['parseLengthCodedIntNoBigCheck', (p) => p.parseLengthCodedIntNoBigCheck()],
    ['parseLengthCodedFloat', (p) => p.parseLengthCodedFloat()],
    ['parseDateTime', (p) => p.parseDateTime('local')],
    ['parseVector', (p) => p.parseVector()],
    ['readBuffer(len)', (p) => p.readBuffer(5)],
    ['readString(len)', (p) => p.readString(5, 'utf8')],
  ];

  for (const [name, read] of readers) {
    it(`${name} rejects a length past the end of the packet`, () => {
      strict.throws(
        () => read(packetBeforeNeighbour(twoBytesDeclaringFive)),
        overrun
      );
    });
  }

  it('parseDate rejects a 10-byte date with fewer bytes left', () => {
    strict.throws(
      () => packetBeforeNeighbour([0x0a, 0x32, 0x30]).parseDate('local'),
      overrun
    );
  });

  it('rejects a 0xFC two-byte length past the end of the packet', () => {
    strict.throws(
      () => packetBeforeNeighbour([0xfc, 20, 0]).readLengthCodedBuffer(),
      overrun
    );
  });

  it('reads a value that ends exactly at the end of the packet', () => {
    const packet = packetBeforeNeighbour([0x02, 0x41, 0x42]);

    strict.strictEqual(packet.readLengthCodedString('utf8'), 'AB');
    strict.strictEqual(packet.offset, packet.end);
  });

  it('reads the rest of the packet when no length is given', () => {
    strict.strictEqual(
      packetBeforeNeighbour([0x41, 0x42]).readString('utf8'),
      'AB'
    );
  });
});

describe('PacketParser: a value cannot reach into the next packet of the same chunk', () => {
  const lengthPrefix = Buffer.from([0xfc, 20, 0]);
  const chunk = Buffer.concat([
    Buffer.from([lengthPrefix.length, 0, 0, 0]),
    lengthPrefix,
    Buffer.from([neighbour.length, 0, 0, 1]),
    neighbour,
  ]);
  let thrown: unknown;

  new PacketParser((packet: Packet) => {
    if (packet.sequenceId === 0) {
      try {
        packet.readLengthCodedBuffer();
      } catch (err) {
        thrown = err;
      }
    }
  }).execute(chunk);

  it('rejects the oversized length instead of returning the next packet', () => {
    strict.strictEqual(
      (thrown as { code?: string } | undefined)?.code,
      overrun.code
    );
  });
});

type Field = {
  table: string;
  name: string;
  columnType: number;
  characterSet: number;
  encoding: string;
  flags: number;
  columnLength: number;
  decimals: number;
};

const field = (columnType: number): Field => ({
  table: 't',
  name: 'c',
  columnType,
  characterSet: 33,
  encoding: 'utf8',
  flags: 0,
  columnLength: 11,
  decimals: 0,
});

const parseRow = (
  build: typeof getTextParser,
  columnType: number,
  body: number[]
) => {
  const fields = [field(columnType)];
  const options = { rowsAsArray: false, typeCast: true };
  const config = { typeCast: true, timezone: 'local' };
  const Parser = build(fields, options, config);
  const parser =
    typeof Parser === 'function' ? new Parser(fields, options, config) : Parser;

  return parser.next(packetBeforeNeighbour(body), fields, options);
};

const textParsers = [
  { label: 'text', build: getTextParser },
  { label: 'static text', build: getStaticTextParser },
];

const binaryParsers = [
  { label: 'binary', build: getBinaryParser },
  { label: 'static binary', build: getStaticBinaryParser },
];

for (const { label, build } of textParsers) {
  describe(`${label} parser: row values stay inside the row packet`, () => {
    it('rejects a string length past the end of the row', () => {
      strict.throws(
        () => parseRow(build, Types.VAR_STRING, twoBytesDeclaringFive),
        overrun
      );
    });

    it('rejects an integer length past the end of the row', () => {
      strict.throws(
        () => parseRow(build, Types.LONG, [0x05, 0x31, 0x32]),
        overrun
      );
    });

    it('parses a row that fills its packet exactly', () => {
      strict.deepStrictEqual(
        parseRow(build, Types.VAR_STRING, [0x02, 0x41, 0x42]),
        { c: 'AB' }
      );
    });
  });
}

for (const { label, build } of binaryParsers) {
  describe(`${label} parser: row values stay inside the row packet`, () => {
    it('rejects a fixed-width value cut short by the end of the row', () => {
      strict.throws(
        () => parseRow(build, Types.LONG, [0x00, 0x00, 0x01, 0x00]),
        overrun
      );
    });

    it('rejects a string length past the end of the row', () => {
      strict.throws(
        () =>
          parseRow(build, Types.VAR_STRING, [
            0x00,
            0x00,
            ...twoBytesDeclaringFive,
          ]),
        overrun
      );
    });

    it('parses a row that fills its packet exactly', () => {
      strict.deepStrictEqual(
        parseRow(build, Types.LONG, [0x00, 0x00, 0x07, 0x00, 0x00, 0x00]),
        { c: 7 }
      );
    });
  });
}

describe('ColumnDefinition: names and fixed fields stay inside the packet', () => {
  const definition = ColumnDefinition.toPacket(
    {
      catalog: 'def',
      schema: 'db',
      name: 'col',
      orgName: 'col',
      table: 'tbl',
      orgTable: 'tbl',
      characterSet: 0x21,
      columnLength: 11,
      flags: 0,
      columnType: Types.LONG,
      decimals: 0,
    },
    1
  );
  const bytes: Buffer = definition.buffer;
  const truncatedAt = (end: number) =>
    new Packet(0, Buffer.concat([bytes.subarray(0, end), neighbour]), 0, end);

  it('parses a complete definition', () => {
    strict.strictEqual(
      new ColumnDefinition(truncatedAt(bytes.length), 'utf8').name,
      'col'
    );
  });

  it('rejects fixed fields cut short by the end of the packet', () => {
    strict.throws(
      () => new ColumnDefinition(truncatedAt(bytes.length - 3), 'utf8'),
      overrun
    );
  });

  it('rejects a name length past the end of the packet', () => {
    const nameEnd = bytes.indexOf('col') + 2;

    strict.throws(
      () => new ColumnDefinition(truncatedAt(nameEnd), 'utf8'),
      overrun
    );
  });
});

describe('ResultSetHeader: session state changes stay inside the packet', () => {
  const connection = {
    config: {
      clientFlags: ClientConstants.PROTOCOL_41 | ClientConstants.SESSION_TRACK,
    },
    serverEncoding: 'utf8',
    _handshakePacket: {
      capabilityFlags:
        ClientConstants.PROTOCOL_41 | ClientConstants.SESSION_TRACK,
    },
  };
  const okFields = [0x00, 0x00, 0x00, 0x02, 0x40, 0x00, 0x00, 0x00];
  const okReportingStateChange = (flagLength: number) =>
    packetBeforeNeighbour([...okFields, 0x03, 0x02, flagLength, 0x31]);

  it('parses a state change flag that fills its packet exactly', () => {
    const header = new ResultSetHeader(okReportingStateChange(1), connection);

    strict.strictEqual(header.stateChanges?.trackStateChange, '1');
  });

  it('rejects a state change flag length past the end of the packet', () => {
    strict.throws(
      () => new ResultSetHeader(okReportingStateChange(5), connection),
      overrun
    );
  });
});
