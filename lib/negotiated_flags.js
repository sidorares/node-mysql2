'use strict';

const negotiatedFlagsOf = (connection) =>
  connection.config.clientFlags & connection.serverCapabilityFlags;

module.exports = { negotiatedFlagsOf };
