'use strict';

const dns = require('dns');

const inFlight = new Map();

function sharedLookup(hostname, options, callback) {
  const key = `${hostname}\0${options.family}\0${options.hints}\0${options.all}\0${options.verbatim}\0${options.order}`;
  const waiting = inFlight.get(key);
  if (waiting !== undefined) {
    waiting.push(callback);
    return;
  }
  const callbacks = [callback];
  inFlight.set(key, callbacks);
  dns.lookup(hostname, options, (...result) => {
    inFlight.delete(key);
    for (const waiter of callbacks) {
      waiter(...result);
    }
  });
}

module.exports = sharedLookup;
