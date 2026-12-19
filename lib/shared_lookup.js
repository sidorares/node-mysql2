'use strict';

const dns = require('dns');

const inFlight = new Map();

function copyError(err) {
  const copy = Object.create(
    Object.getPrototypeOf(err),
    Object.getOwnPropertyDescriptors(err)
  );
  Object.defineProperty(copy, 'stack', {
    value: err.stack,
    writable: true,
    configurable: true,
  });
  return copy;
}

function copyAddress(address) {
  if (!Array.isArray(address)) {
    return address;
  }
  return address.map((entry) => ({ ...entry }));
}

function sharedLookup(hostname, options, callback) {
  const key = `${hostname}\0${options.family}\0${options.hints}\0${options.all}\0${options.verbatim}\0${options.order}`;
  const waiting = inFlight.get(key);
  if (waiting !== undefined) {
    waiting.push(callback);
    return;
  }
  const callbacks = [callback];
  inFlight.set(key, callbacks);
  try {
    dns.lookup(hostname, options, (err, address, family) => {
      inFlight.delete(key);
      callbacks[0](err, address, family);
      for (let i = 1; i < callbacks.length; i++) {
        if (err) {
          callbacks[i](copyError(err));
        } else {
          callbacks[i](null, copyAddress(address), family);
        }
      }
    });
  } catch (err) {
    inFlight.delete(key);
    throw err;
  }
}

module.exports = sharedLookup;
