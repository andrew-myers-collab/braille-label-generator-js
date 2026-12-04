'use strict';
// One error type for every input rule. The code is the BRLnnn id.
class BrlError extends Error {
  constructor(code, message) {
    super(`${code}: ${message}`);
    this.code = code;
    this.detail = message;
  }
}

module.exports = { BrlError };
