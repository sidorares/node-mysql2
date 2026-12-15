'use strict';

const NO_BACKSLASH_ESCAPES = Object.freeze({ noBackslashEscapes: true });
const BACKSLASH_ESCAPES = Object.freeze({ noBackslashEscapes: false });

const configuredSqlMode = (config) =>
  config.noBackslashEscapes ? NO_BACKSLASH_ESCAPES : BACKSLASH_ESCAPES;

module.exports = {
  NO_BACKSLASH_ESCAPES,
  BACKSLASH_ESCAPES,
  configuredSqlMode,
};
