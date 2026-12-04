'use strict';
// Text to uncontracted (grade 1) Unified English Braille cells, and line wrap.
// A cell is an int from 0 to 63. Bit k-1 is dot k. Unicode braille is U+2800 + cell.
const { BrlError } = require('./errors');
const { strRepr } = require('./pyfmt');

const CAPITAL = 0x20; // dot 6
const NUMERIC = 0x3c; // dots 3456
const GRADE1 = 0x30; // dots 56
const SPACE = 0;

// Turn a string of dot numbers such as "245" into a cell value.
function bits(dots) {
  let value = 0;
  for (const d of dots) value |= 1 << (Number(d) - 1);
  return value;
}

function buildLetters() {
  const firstTen = ['1', '12', '14', '145', '15', '124', '1245', '125', '24', '245'];
  const table = {};
  [...firstTen].forEach((dots, i) => {
    table['abcdefghij'[i]] = bits(dots);
    table['klmnopqrst'[i]] = bits(dots) | bits('3'); // k-t: add dot 3
  });
  [...'uvxyz'].forEach((letter, i) => {
    table[letter] = table['abcde'[i]] | bits('36'); // u v x y z: add dots 3 and 6
  });
  table.w = bits('2456');
  return table;
}

const LETTERS = buildLetters();
// Digits 1-9 and 0 use the cells of a-i and j.
const DIGITS = Object.fromEntries([...'1234567890'].map((d) => [d, LETTERS['abcdefghij'[(Number(d) - 1 + 10) % 10]]]));
const PUNCTUATION = {
  ',': bits('2'), '.': bits('256'), '?': bits('236'), '!': bits('235'),
  '-': bits('36'), "'": bits('3'), ':': bits('25'), ';': bits('23'),
};

const isAllowed = (ch) =>
  /^[A-Za-z]$/.test(ch) || ch in DIGITS || ch in PUNCTUATION || ch === ' ';

// Raise BRL001 for the first character that rule 1 does not list.
function checkCharacters(text) {
  let pos = 0;
  for (const ch of text) {
    pos += 1;
    if (!isAllowed(ch)) throw new BrlError('BRL001', `unsupported character ${strRepr(ch)} at position ${pos}`);
  }
}

// Return start indexes and member indexes of all-capital letter runs (2+ letters).
function capitalWords(text) {
  const starts = new Set();
  const members = new Set();
  for (const m of text.matchAll(/[A-Za-z]+/g)) {
    if (m[0].length >= 2 && m[0] === m[0].toUpperCase()) {
      starts.add(m.index);
      for (let k = 0; k < m[0].length; k++) members.add(m.index + k);
    }
  }
  return { starts, members };
}

// Return the list of cells for text. Raise BRL001 or BRL002.
function translate(text) {
  checkCharacters(text);
  if (text.replace(/ /g, '') === '') throw new BrlError('BRL002', 'text is empty or has only spaces');
  const { starts, members } = capitalWords(text);
  const cells = [];
  let numeric = false;
  [...text].forEach((ch, i, chars) => {
    if (ch in DIGITS) {
      if (!numeric) {
        cells.push(NUMERIC);
        numeric = true;
      }
      cells.push(DIGITS[ch]);
      return;
    }
    if ((ch === ',' || ch === '.') && numeric && i + 1 < chars.length && chars[i + 1] in DIGITS) {
      cells.push(PUNCTUATION[ch]); // stays in numeric mode
      return;
    }
    const afterNumber = numeric;
    numeric = false;
    if (/[A-Za-z]/.test(ch)) {
      if (afterNumber && 'abcdefghij'.includes(ch)) cells.push(GRADE1);
      if (starts.has(i)) cells.push(CAPITAL, CAPITAL);
      else if (/[A-Z]/.test(ch) && !members.has(i)) cells.push(CAPITAL);
      cells.push(LETTERS[ch.toLowerCase()]);
    } else if (ch === ' ') {
      cells.push(SPACE);
    } else {
      cells.push(PUNCTUATION[ch]);
    }
  });
  return cells;
}

const toUnicode = (cells) => cells.map((c) => String.fromCharCode(0x2800 + c)).join('');

// Return the dot numbers of a cell, such as "1235". A blank cell gives "-".
function dotNumbers(cell) {
  let text = '';
  for (let k = 1; k <= 6; k++) if ((cell >> (k - 1)) & 1) text += k;
  return text || '-';
}

// Format cells as a list of cell and dot numbers, one pair per cell.
const dotsReport = (cells) => cells.map((c) => `${toUnicode([c])} ${dotNumbers(c)}`).join(' | ');

// Greedy wrap at space cells. Raise BRL003 or BRL004.
function wrap(cells, maxCells, maxLines) {
  const words = [];
  let current = [];
  for (const c of cells) {
    if (c === SPACE) {
      if (current.length) words.push(current);
      current = [];
    } else {
      current.push(c);
    }
  }
  if (current.length) words.push(current);
  for (const w of words) {
    if (w.length > maxCells) {
      throw new BrlError('BRL003', `a word of ${w.length} cells is longer than max_cells ${maxCells}`);
    }
  }
  const lines = [];
  let line = [];
  for (const w of words) {
    if (!line.length) line = [...w];
    else if (line.length + 1 + w.length <= maxCells) line = [...line, SPACE, ...w];
    else {
      lines.push(line);
      line = [...w];
    }
  }
  lines.push(line);
  if (lines.length > maxLines) throw new BrlError('BRL004', `text needs ${lines.length} lines; max_lines is ${maxLines}`);
  return lines;
}

module.exports = { CAPITAL, NUMERIC, GRADE1, SPACE, LETTERS, DIGITS, PUNCTUATION, bits, checkCharacters, translate, toUnicode, dotNumbers, dotsReport, wrap };
