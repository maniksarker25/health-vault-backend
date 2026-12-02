'use strict';
var crypto = require('crypto');
var Buffer = require('buffer').Buffer;

function bufferEq(a, b) {
  if (!Buffer.isBuffer(a) || !Buffer.isBuffer(b)) return false;
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// kept for API compatibility; never monkey-patches Buffer
bufferEq.install = function () {};
bufferEq.restore = function () {};

module.exports = bufferEq;
