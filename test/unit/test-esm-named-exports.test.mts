import { describe, it, strict } from 'poku';
import {
  Charsets,
  CharsetToEncoding,
  TypedParameter,
  Types,
} from '../../index.js';
import {
  Charsets as PromiseCharsets,
  CharsetToEncoding as PromiseCharsetToEncoding,
  TypedParameter as PromiseTypedParameter,
  Types as PromiseTypes,
} from '../../promise.js';

await describe('ESM named exports of constants', async () => {
  await it('should expose constants from the callback API', () => {
    strict.strictEqual(Types.VAR_STRING, 253);
    strict.strictEqual(Charsets.UTF8MB4_GENERAL_CI, 45);
    strict.strictEqual(CharsetToEncoding[Charsets.UTF8MB4_GENERAL_CI], 'utf8');
    strict.strictEqual(typeof TypedParameter.LONG, 'function');
  });

  await it('should expose constants from the promise API', () => {
    strict.strictEqual(PromiseTypes, Types);
    strict.strictEqual(PromiseCharsets, Charsets);
    strict.strictEqual(PromiseCharsetToEncoding, CharsetToEncoding);
    strict.strictEqual(PromiseTypedParameter, TypedParameter);
  });
});
