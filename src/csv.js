'use strict';
// Small CSV reader: quoted fields, doubled quotes, CRLF, LF or CR line ends.
const fs = require('node:fs');
const { BrlError } = require('./errors');

// Split text into records. A blank line gives an empty record.
function parseRecords(text) {
  const records = [];
  let rec = [];
  let field = '';
  let quoted = false; // inside quotes
  let started = false; // the current record has content
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') {
      quoted = true;
      started = true;
    } else if (ch === ',') {
      rec.push(field);
      field = '';
      started = true;
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      if (started || field !== '') rec.push(field);
      records.push(rec);
      rec = [];
      field = '';
      started = false;
    } else {
      field += ch;
      started = true;
    }
  }
  if (started || field !== '') {
    rec.push(field);
    records.push(rec);
  }
  return records;
}

// Return [id, text] rows. Throw BRL015 for a bad header. File errors pass through.
function readCsvRows(path) {
  const bytes = fs.readFileSync(path);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); // strips a BOM
  const records = parseRecords(text);
  const names = records.length ? records[0] : [];
  if (!names.includes('id') || !names.includes('text')) {
    throw new BrlError('BRL015', 'CSV needs the header columns id and text');
  }
  const idCol = names.lastIndexOf('id');
  const textCol = names.lastIndexOf('text');
  return records.slice(1).filter((r) => r.length > 0).map((r) => [r[idCol] || '', r[textCol] || '']);
}

module.exports = { parseRecords, readCsvRows };
