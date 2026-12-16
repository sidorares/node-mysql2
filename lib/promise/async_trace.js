'use strict';

// With native promises, the stack of a failed call is captured only when it
// fails: inside an async function resumed by the rejection, V8 still knows the
// chain of awaiting callers.
async function awaitWithCallerStack(promise) {
  try {
    return await promise;
  } catch (err) {
    if (err instanceof Error) {
      const holder = {};
      Error.captureStackTrace(holder, awaitWithCallerStack);
      const lines = holder.stack.split('\n');
      lines[0] = `${err.name}: ${err.message}`;
      err.stack = lines.join('\n');
    }
    throw err;
  }
}

module.exports = { awaitWithCallerStack };
