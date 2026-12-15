'use strict';

function isSecureChannel(connection) {
  return Boolean(connection.config.ssl || connection.config.socketPath);
}

function pinnedServerPublicKey(pluginOptions, connection) {
  return pluginOptions.serverPublicKey || connection.config.serverPublicKey;
}

function assertPublicKeyRetrievalAllowed(connection, pluginName) {
  if (
    isSecureChannel(connection) ||
    connection.config.allowPublicKeyRetrieval
  ) {
    return;
  }
  const err = new Error(
    `Server requested authentication using ${pluginName}, which needs the ` +
      "server's RSA public key. Retrieving that key over a connection without " +
      'TLS lets anyone on the network path substitute their own key and ' +
      'recover the password, so it is disabled by default. Connect over TLS ' +
      '(`ssl` option), provide the trusted key with the `serverPublicKey` ' +
      'option, or set `allowPublicKeyRetrieval` to `true` to accept this risk.'
  );
  err.code = 'PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED';
  err.fatal = true;
  throw err;
}

module.exports = {
  assertPublicKeyRetrievalAllowed,
  pinnedServerPublicKey,
};
