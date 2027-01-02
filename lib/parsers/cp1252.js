'use strict';

// The server's latin1 is cp1252, except that the five bytes cp1252 leaves
// undefined (81, 8D, 8F, 90 and 9D) are the control characters of ISO 8859-1
const CHARACTERS_80_TO_9F =
  '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
const SUBSTITUTE = '?';

const HAS_BYTE_80_TO_9F = /[\u0080-\u009f]/;
const BYTES_80_TO_9F = /[\u0080-\u009f]/g;
const BEYOND_ONE_BYTE = /[\u0100-\u{10ffff}]/gu;

const byteOfCharacter = new Map(
  Array.from(CHARACTERS_80_TO_9F, (character, index) => [
    character,
    String.fromCharCode(0x80 + index),
  ])
);

const characterOfByte = (byte) =>
  CHARACTERS_80_TO_9F[byte.charCodeAt(0) - 0x80];

exports.fromLatin1 = (string) =>
  HAS_BYTE_80_TO_9F.test(string)
    ? string.replace(BYTES_80_TO_9F, characterOfByte)
    : string;

exports.toLatin1 = (string) =>
  string.replace(
    BEYOND_ONE_BYTE,
    (character) => byteOfCharacter.get(character) || SUBSTITUTE
  );
