import { describe, it, strict } from 'poku';
import { srcEscape } from '../../lib/helpers.js';

describe('srcEscape', () => {
  it('quotes a name as a string literal that evaluates to the same name', () => {
    const names = [
      '',
      'id',
      '10',
      "it's",
      'a"b',
      'a\\b',
      'a\\"];process.exit(1);//',
      '${id}`',
      '\0\b\t\n\f\r',
      '\u2028\u2029',
      'é😀\ud800',
      '__proto__',
    ];

    for (const name of names) {
      strict.strictEqual(new Function(`return ${srcEscape(name)}`)(), name);
    }
  });
});
