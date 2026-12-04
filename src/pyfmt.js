'use strict';
// Number and string formatting that matches the output of the original (Python).

// Format a float like Python repr(): 1 gives "1.0", 1e-7 gives "1e-07".
function floatRepr(x) {
  if (Number.isNaN(x)) return 'nan';
  if (x === Infinity) return 'inf';
  if (x === -Infinity) return '-inf';
  if (Object.is(x, -0)) return '-0.0';
  const abs = Math.abs(x);
  if (abs !== 0 && (abs >= 1e16 || abs < 1e-4)) {
    return x.toExponential().replace(/e([+-])(\d)$/, 'e$10$2');
  }
  return Number.isInteger(x) ? x.toFixed(1) : String(x);
}

// Format with fixed decimals like Python's format(x, ".Nf"): ties go to the even digit.
function fixed(x, digits) {
  if (!Number.isFinite(x)) return Number.isNaN(x) ? 'nan' : x > 0 ? 'inf' : '-inf';
  const exact = Math.abs(x).toFixed(100);
  const dot = exact.indexOf('.');
  const tail = exact.slice(dot + 1 + digits);
  const isTie = /^50*$/.test(tail);
  let out = x.toFixed(digits);
  if (isTie) {
    const head = exact.slice(0, dot + 1 + digits).replace(/\.$/, '');
    const last = Number(head[head.length - 1]);
    if (last % 2 === 0) out = (x < 0 ? '-' : '') + head;
  }
  return out;
}

// Python repr() of a string.
function strRepr(s) {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (ch === quote || ch === '\\') out += '\\' + ch;
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (cp < 0x20 || cp === 0x7f) out += '\\x' + cp.toString(16).padStart(2, '0');
    else out += ch;
  }
  return out + quote;
}

// Round to 6 places, then to 1 place with ties going up (14.35 gives 14.4).
function fmt1(value) {
  const r = Number(value.toFixed(6));
  const text = floatRepr(r);
  const neg = text.startsWith('-');
  const [intPart, frac = ''] = text.replace('-', '').split('.');
  const padded = (frac + '00').slice(0, 2 + Math.max(frac.length - 2, 0));
  let digits = BigInt(intPart + padded.slice(0, 1));
  if (Number(padded[1]) >= 5) digits += 1n;
  const s = digits.toString().padStart(2, '0');
  return (neg ? '-' : '') + s.slice(0, -1) + '.' + s.slice(-1);
}

module.exports = { floatRepr, fixed, strRepr, fmt1 };
