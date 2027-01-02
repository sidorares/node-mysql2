import { Buffer } from 'node:buffer';
import { describe, it, strict } from 'poku';
import ConnectionConfig from '../../../lib/connection_config.js';
import clientConstants from '../../../lib/constants/client.js';
import Packet from '../../../lib/packets/packet.js';
import ResultSetHeader from '../../../lib/packets/resultset_header.js';

const connectionWith = (
  options: { flags?: string[] },
  capabilityFlags = clientConstants.PROTOCOL_41 | clientConstants.SESSION_TRACK
) => ({
  config: new ConnectionConfig(options),
  serverEncoding: 'utf8',
  _handshakePacket: { capabilityFlags },
});

const mockConnection = connectionWith({});

const mkpacket = (str: string) => {
  const buf = Buffer.from(str.split(/[ \n]+/).join(''), 'hex');
  return new Packet(0, buf, 0, buf.length);
};

// regression examples from https://github.com/sidorares/node-mysql2/issues/989

describe('OK packet with session track', () => {
  it('should parse session track packet (regression #989, case 1)', () => {
    strict.doesNotThrow(() => {
      const packet = mkpacket(
        `1b 00 00 01
           00
           01 fe 65 96 fc 02 00 00 00 00 03 40 00 00 00 0a 14 08 fe 60 63 9b 05 00 00 00
          `
      );
      new ResultSetHeader(packet, mockConnection);
    });
  });

  it('should parse session track packet (regression #989, case 2)', () => {
    strict.doesNotThrow(() => {
      const packet = mkpacket(
        `13 00 00 01 00 01 00 02 40 00 00 00 0a 14 08 fe 18 25 e7 06 00 00 00`
      );
      new ResultSetHeader(packet, mockConnection);
    });
  });

  // captured from MySQL 8.4 on a connection without SESSION_TRACK
  const updated = `30 00 00 01 00 02 00 22 00 00 00
    28 52 6f 77 73 20 6d 61 74 63 68 65 64 3a 20 32
    20 20 43 68 61 6e 67 65 64 3a 20 31
    20 20 57 61 72 6e 69 6e 67 73 3a 20 30`;
  const withoutSessionTrack = {
    'the client turned it off': connectionWith({ flags: ['-SESSION_TRACK'] }),
    'the server does not support it': connectionWith(
      {},
      clientConstants.PROTOCOL_41
    ),
  };

  for (const [reason, connection] of Object.entries(withoutSessionTrack)) {
    it(`should read the info without its length when ${reason}`, () => {
      const header = new ResultSetHeader(mkpacket(updated), connection);

      strict.equal(header.info, 'Rows matched: 2  Changed: 1  Warnings: 0');
      strict.equal(header.changedRows, 1);
    });

    it(`should read a packet without info when ${reason}`, () => {
      const packet = mkpacket('07 00 00 01 00 01 00 02 00 00 00');

      strict.equal(new ResultSetHeader(packet, connection).info, '');
    });
  }
});
