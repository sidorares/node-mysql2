import { Buffer } from 'node:buffer';
import { describe, it, strict } from 'poku';
import Packet from '../../../lib/packets/packet.js';

function packetFor(text: string) {
  const buf = Buffer.from(`\0\0\0\0${text}`, 'latin1');
  const packet = new Packet(0, buf, 0, buf.length);
  packet.offset = 4;
  return packet;
}

function digitsOfLength(length: number, seed: number) {
  let digits = '';
  for (let i = 0; i < length; i++) {
    digits += String((seed * (i + 7) + i * i) % 10);
  }
  return digits;
}

const signs = ['', '-', '+'];
const lengths = Array.from({ length: 25 }, (_, i) => i);

function expectedInteger(text: string) {
  const unsigned = Number(text.replace(/^[+-]/, ''));
  return text.startsWith('-') ? -unsigned : unsigned;
}

describe('Packet digit parsing', () => {
  it('parseIntNoBigCheck matches Number for every safe length and sign', () => {
    for (const sign of signs) {
      for (const length of lengths.filter((n) => n <= 15)) {
        for (let seed = 1; seed < 40; seed++) {
          const text = sign + digitsOfLength(length, seed);
          const packet = packetFor(text);
          strict.equal(
            packet.parseIntNoBigCheck(text.length),
            expectedInteger(text),
            text
          );
          strict.equal(packet.offset, 4 + text.length, text);
        }
      }
    }
  });

  it('parseInt keeps big numbers as exact strings with supportBigNumbers', () => {
    for (const sign of ['', '-']) {
      for (const length of lengths.filter((n) => n > 0)) {
        for (let seed = 1; seed < 40; seed++) {
          const digits = `9${digitsOfLength(length - 1, seed)}`;
          const text = sign + digits;
          const value = packetFor(text).parseInt(text.length, true);
          const exact = BigInt(text);
          if (Number.isSafeInteger(Number(exact))) {
            strict.equal(value, Number(exact), text);
          } else {
            strict.equal(value, exact.toString(), text);
          }
        }
      }
    }
  });

  it('parseInt without supportBigNumbers matches Number', () => {
    for (const sign of signs) {
      for (const length of lengths) {
        for (let seed = 1; seed < 40; seed++) {
          const text = sign + digitsOfLength(length, seed);
          strict.equal(
            packetFor(text).parseInt(text.length, false),
            expectedInteger(text),
            text
          );
        }
      }
    }
  });

  it('parseFloat matches Number.parseFloat for every dot position', () => {
    for (const sign of signs) {
      for (const length of lengths.filter((n) => n > 1 && n <= 17)) {
        for (let seed = 1; seed < 20; seed++) {
          const digits = digitsOfLength(length, seed);
          for (let dot = 1; dot < length; dot++) {
            const text = `${sign}${digits.slice(0, dot)}.${digits.slice(dot)}`;
            const packet = packetFor(text);
            strict.equal(
              Object.is(
                packet.parseFloat(text.length),
                Number.parseFloat(text)
              ),
              true,
              text
            );
            strict.equal(packet.offset, 4 + text.length, text);
          }
        }
      }
    }
  });

  it('parseFloat keeps negative zero and exponents', () => {
    strict.equal(Object.is(packetFor('-0.000').parseFloat(6), -0), true);
    strict.equal(packetFor('12e-04').parseFloat(6), 12e-4);
    strict.equal(packetFor('1234.5678e2').parseFloat(11), 123456.78);
  });
});
