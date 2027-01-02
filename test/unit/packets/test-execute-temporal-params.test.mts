import { describe, it, strict } from 'poku';
import mysql from '../../../index.js';
import Execute from '../../../lib/packets/execute.js';
import Packet from '../../../lib/packets/packet.js';

const { Types } = mysql;

const temporal = (
  tag: string,
  text: string,
  extra: Record<string, unknown> = {}
) =>
  Object.assign(
    {
      [Symbol.toStringTag]: `Temporal.${tag}`,
      toString: () => text,
      toJSON: () => text,
    },
    extra
  );

const reparse = (value: unknown, timezone = 'local') => {
  const execute = new Execute(1, [value], 224, timezone);
  const buffer = execute.toPacket().buffer;
  const packet = new Packet(0, buffer, 0, buffer.length);
  packet.readInt8();
  return Execute.fromPacket(packet, 'utf8').values[0];
};

const { toParameter } =
  await import('../../../lib/packets/encode_parameter.js');

describe('Execute Temporal parameters', () => {
  it('sends PlainDate as its plain text', () => {
    const date = temporal('PlainDate', '2027-03-29');
    strict.equal(reparse(date), '2027-03-29');
    const parameter = toParameter(date, 'utf8', 'local', false);
    strict.equal(parameter.type, Types.VAR_STRING);
  });

  it('sends PlainTime as its plain text', () => {
    const time = temporal('PlainTime', '08:40:31.293023');
    strict.equal(reparse(time), '08:40:31.293023');
    const parameter = toParameter(time, 'utf8', 'local', false);
    strict.equal(parameter.type, Types.VAR_STRING);
  });

  it('sends PlainDateTime with a space separator, like query()', () => {
    strict.equal(
      reparse(temporal('PlainDateTime', '2027-03-29T08:40:31.293')),
      '2027-03-29 08:40:31.293'
    );
  });

  it('sends Instant as a datetime like query()', () => {
    const instant = temporal('Instant', '2027-03-29T08:40:31.293Z', {
      epochMilliseconds: Date.UTC(2027, 2, 29, 8, 40, 31, 293),
    });
    const parameter = reparse(instant) as Date;
    strict.equal(parameter instanceof Date, true);
    strict.equal(parameter.getTime(), instant.epochMilliseconds);
  });

  it('sends ZonedDateTime as a datetime like query()', () => {
    const zoned = temporal(
      'ZonedDateTime',
      '2027-03-29T08:40:31.293+00:00[UTC]',
      {
        epochMilliseconds: Date.UTC(2027, 2, 29, 8, 40, 31, 293),
      }
    );
    const parameter = reparse(zoned) as Date;
    strict.equal(parameter instanceof Date, true);
    strict.equal(parameter.getTime(), zoned.epochMilliseconds);
  });
});
