'use strict';

// V8 keeps one list of shapes for all objects that start as {}. When it is full,
// every new row builds its own shapes, so each parser gets a separate row type.
function createRowType() {
  function Row() {}
  Row.prototype = Object.prototype;
  return Row;
}

module.exports = createRowType;
