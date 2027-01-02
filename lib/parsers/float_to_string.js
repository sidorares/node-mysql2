'use strict';

// What the server sends as the number of decimals for FLOAT and DOUBLE without (M,D)
const NOT_FIXED_DECIMALS = 31;

function floatToString(value, decimals) {
  const text = String(value);
  if (decimals >= NOT_FIXED_DECIMALS) {
    return text;
  }

  const [integer, fraction = ''] = text.split('.');
  if (text.includes('e') || fraction.length > decimals) {
    return value.toFixed(decimals);
  }

  // toFixed(18) writes 0.1 as 0.100000000000000006, while the server pads it with zeros
  return decimals === 0 ? text : `${integer}.${fraction.padEnd(decimals, '0')}`;
}

module.exports = { floatToString };
