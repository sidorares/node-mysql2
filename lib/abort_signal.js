'use strict';

function validateAbortSignal(signal) {
  if (signal === undefined) {
    return undefined;
  }
  if (
    signal === null ||
    typeof signal !== 'object' ||
    typeof signal.aborted !== 'boolean' ||
    typeof signal.addEventListener !== 'function' ||
    typeof signal.removeEventListener !== 'function'
  ) {
    throw new TypeError('The "signal" option must be an AbortSignal');
  }
  return signal;
}

/**
 * `sent` tells the caller whether the statement reached the server: when
 * false nothing ran, when true it may have run, partly or fully.
 */
function createAbortError(signal, sent) {
  const error = new Error('The operation was aborted');
  error.name = 'AbortError';
  error.code = 'ABORT_ERR';
  error.sent = sent;
  if (signal.reason !== undefined) {
    error.cause = signal.reason;
  }
  return error;
}

function listenForAbort(signal, onAbort) {
  signal.addEventListener('abort', onAbort, { once: true });
  return () => signal.removeEventListener('abort', onAbort);
}

module.exports = {
  validateAbortSignal,
  createAbortError,
  listenForAbort,
};
