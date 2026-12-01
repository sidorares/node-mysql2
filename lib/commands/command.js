'use strict';

const EventEmitter = require('events').EventEmitter;
const process = require('process');
const Timers = require('timers');
const { createAbortError, listenForAbort } = require('../abort_signal.js');

const skipUnsent = () => null;

class Command extends EventEmitter {
  constructor() {
    super();
    this.next = null;
    this._signal = undefined;
    this._unwatchSignal = null;
    this._abandoned = false;
  }

  // slow. debug only
  stateName() {
    const state = this.next;
    for (const i in this) {
      if (this[i] === state && i !== 'next') {
        return i;
      }
    }
    return 'unknown name';
  }

  execute(packet, connection) {
    if (!this.next) {
      this.next = this._abandoned ? skipUnsent : this.start;
      connection._resetSequenceId();
    }
    if (packet && packet.isError()) {
      const err = packet.asError(connection.clientEncoding);
      err.sql = this.sql || this.query;
      if (this.queryTimeout) {
        Timers.clearTimeout(this.queryTimeout);
        this.queryTimeout = null;
      }
      if (!this._abandoned) {
        if (this.onResult) {
          this.onResult(err);
        } else {
          this.emit('error', err);
        }
      }
      this.emit('end');
      return true;
    }
    // TODO: don't return anything from execute, it's ugly and error-prone. Listen for 'end' event in connection
    this.next = this.next(packet, connection);
    if (this.next) {
      return false;
    }
    this.emit('end');
    return true;
  }

  /**
   * Hands the caller `error` as the command's only outcome. The connection
   * still reads the server's reply to its end, so the command keeps its place
   * until then and emits 'end' as usual.
   */
  _abandon(error) {
    this._abandoned = true;
    this._stopWatchingSignal();
    if (this.queryTimeout) {
      Timers.clearTimeout(this.queryTimeout);
      this.queryTimeout = null;
    }
    if (this.onResult) {
      this.onResult(error);
    } else {
      this.emit('error', error);
    }
  }

  // false when the signal is already aborted: the command must not be queued
  _watchSignal() {
    const signal = this._signal;
    if (signal.aborted) {
      const error = createAbortError(signal, false);
      process.nextTick(() => {
        this._abandon(error);
        this.emit('end');
      });
      return false;
    }
    this._unwatchSignal = listenForAbort(signal, () => this._handleAbort());
    this.once('end', () => this._stopWatchingSignal());
    return true;
  }

  _handleAbort() {
    if (this._abandoned) {
      return;
    }
    this._abandon(createAbortError(this._signal, this.next !== null));
  }

  _stopWatchingSignal() {
    const unwatch = this._unwatchSignal;
    if (unwatch !== null) {
      this._unwatchSignal = null;
      unwatch();
    }
  }
}

module.exports = Command;
