import { describe, it, strict } from 'poku';
import ClientConstants from '../../lib/constants/client.js';
import { negotiatedFlagsOf } from '../../lib/negotiated_flags.js';

const { CONNECT_ATTRS, PROTOCOL_41, SESSION_TRACK } = ClientConstants;

describe('Negotiated flags', () => {
  it('should keep only the flags both sides support', () => {
    const connection = {
      config: { clientFlags: PROTOCOL_41 | CONNECT_ATTRS },
      serverCapabilityFlags: PROTOCOL_41 | SESSION_TRACK,
    };

    strict.equal(negotiatedFlagsOf(connection), PROTOCOL_41);
  });

  it('should have no flags before the server advertises any', () => {
    strict.equal(
      negotiatedFlagsOf({
        config: { clientFlags: PROTOCOL_41 },
        serverCapabilityFlags: 0,
      }),
      0
    );
    strict.equal(
      negotiatedFlagsOf({ config: { clientFlags: PROTOCOL_41 } }),
      0
    );
  });
});
