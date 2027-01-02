import { describe, it, strict } from 'poku';
import ClientConstants from '../../../lib/constants/client.js';
import Packet from '../../../lib/packets/packet.js';
import ResultSetHeader from '../../../lib/packets/resultset_header.js';

const overrun = { code: 'PROTOCOL_PACKET_OVERRUN' };
const neighbour = Buffer.from('NEXT_PACKET_SECRET_0123456789');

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

const lengthCoded = (text: string) => [text.length, ...Buffer.from(text)];

const entry = (type: number, data: number[]) => [type, data.length, ...data];

const okWithSessionState = (sessionState: number[]) => {
  const body = [...okFields, sessionState.length, ...sessionState];
  const buffer = Buffer.concat([Buffer.alloc(4), Buffer.from(body), neighbour]);

  return new Packet(0, buffer, 0, 4 + body.length);
};

const parse = (sessionState: number[]) =>
  new ResultSetHeader(okWithSessionState(sessionState), connection);

const SYSTEM_VARIABLES = 0;
const SCHEMA = 1;
const GTIDS = 3;
const TRANSACTION_STATE = 5;

const autocommit = [...lengthCoded('autocommit'), ...lengthCoded('ON')];
const schemaTest = entry(SCHEMA, lengthCoded('test'));

describe('ResultSetHeader: session state entries are parsed to their declared end', () => {
  it('parses a system variable entry', () => {
    const header = parse(entry(SYSTEM_VARIABLES, autocommit));

    strict.deepStrictEqual(header.stateChanges?.systemVariables, {
      autocommit: 'ON',
    });
  });

  it('rejects an entry whose fields stop short of its declared length', () => {
    strict.throws(
      () => parse(entry(SYSTEM_VARIABLES, [...autocommit, 0x00])),
      overrun
    );
  });

  it('rejects an entry whose fields run past its declared length', () => {
    strict.throws(
      () => parse([SYSTEM_VARIABLES, autocommit.length - 1, ...autocommit]),
      overrun
    );
  });

  it('rejects an entry declared past the end of the session state', () => {
    const packet = okWithSessionState(schemaTest);
    packet.buffer[packet.start + 4 + okFields.length] = schemaTest.length - 1;

    strict.throws(() => new ResultSetHeader(packet, connection), overrun);
  });

  it('rejects session state declared past the end of the packet', () => {
    const packet = okWithSessionState(schemaTest);
    packet.buffer[packet.start + 4 + okFields.length] = schemaTest.length + 1;

    strict.throws(() => new ResultSetHeader(packet, connection), overrun);
  });

  it('skips an unsupported entry and parses the one after it', () => {
    const header = parse([
      ...entry(TRANSACTION_STATE, lengthCoded('T_______')),
      ...schemaTest,
    ]);

    strict.strictEqual(header.stateChanges?.schema, 'test');
  });

  it('reads the GTID encoding specification as a single byte', () => {
    for (const encodingSpecification of [0x00, 0x01]) {
      const header = parse(
        entry(GTIDS, [encodingSpecification, ...lengthCoded('a:1,b:2')])
      );

      strict.deepStrictEqual(header.stateChanges?.gtids, ['a:1', 'b:2']);
    }
  });
});
