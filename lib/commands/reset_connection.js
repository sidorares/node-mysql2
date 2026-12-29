'use strict';

const Command = require('./command');
const Packets = require('../packets/index.js');

class ResetConnection extends Command {
  constructor(callback) {
    super();
    this.onResult = callback;
  }

  start(packet, connection) {
    const req = new Packets.ResetConnection();
    connection.writePacket(req.toPacket());
    return ResetConnection.prototype.resetConnectionResponse;
  }

  resetConnectionResponse(packet, connection) {
    const statusFlags = packet.okStatusFlags();
    if (statusFlags !== undefined) {
      connection.serverStatus = statusFlags;
    }
    if (connection._statements) {
      connection._statements.clear();
    }
    connection._clientCharsetUnknown = true;
    if (this.onResult) {
      process.nextTick(this.onResult.bind(this, null));
    }
    return null;
  }
}

module.exports = ResetConnection;
