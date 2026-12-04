'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const braille = require('../src/braille');
const dims = require('../src/dims');
const { buildLayout } = require('../src/layout');
const { fmt1, fixed, floatRepr, strRepr } = require('../src/pyfmt');
const mesh = require('../src/mesh');
const { parseRecords } = require('../src/csv');

const ADA = dims.PRESETS['ada-2010'];
const code = (fn) => {
  try { fn(); } catch (e) { return e.code; }
  return null;
};
const uni = (t) => braille.toUnicode(braille.translate(t));

test('BRL001 fires for an unsupported character and names its position', () => {
  assert.throws(() => braille.translate('ab@'), { code: 'BRL001', message: "BRL001: unsupported character '@' at position 3" });
});
test('BRL001 does not fire for the allowed set', () => {
  assert.equal(code(() => braille.translate("aZ09 ,.?!-':;")), null);
});
test('BRL001 quotes an apostrophe like the original', () => {
  assert.equal(strRepr("'"), `"'"`);
  assert.equal(strRepr('é\n'), "'é\\n'");
});
test('BRL002 fires for empty or space-only text', () => {
  assert.equal(code(() => braille.translate('')), 'BRL002');
  assert.equal(code(() => braille.translate('   ')), 'BRL002');
  assert.equal(code(() => braille.translate(' a ')), null);
});
test('capital rules: one capital, capitals word, mixed case', () => {
  assert.equal(uni('Ab'), '⠠⠁⠃');
  assert.equal(uni('AB'), '⠠⠠⠁⠃');
  assert.equal(uni('aB'), '⠁⠠⠃');
  assert.equal(uni('A'), '⠠⠁');
});
test('number rules: indicator once, comma and period stay numeric', () => {
  assert.equal(uni('101'), '⠼⠁⠚⠁');
  assert.equal(uni('1,5'), '⠼⠁⠂⠑');
  assert.equal(uni('1.5'), '⠼⠁⠲⠑');
  assert.deepEqual(braille.translate('1, 5').slice(0, 3), [braille.NUMERIC, 1, 2]);
});
test('grade 1 indicator only before a-j after a digit', () => {
  assert.deepEqual(braille.translate('3a'), [braille.NUMERIC, braille.DIGITS['3'], braille.GRADE1, braille.LETTERS.a]);
  assert.ok(!braille.translate('3k').includes(braille.GRADE1));
});
test('dot numbers of cells', () => {
  assert.equal(braille.dotNumbers(0), '-');
  assert.equal(braille.dotNumbers(braille.LETTERS.r), '1235');
  assert.equal(braille.dotsReport([0, 1]), '⠀ - | ⠁ 1');
});
test('all 26 letters have distinct cells', () => {
  assert.equal(new Set(Object.values(braille.LETTERS)).size, 26);
});
test('BRL003 fires for a word longer than max_cells', () => {
  assert.equal(code(() => braille.wrap(braille.translate('abcdef'), 5, 4)), 'BRL003');
  assert.equal(code(() => braille.wrap(braille.translate('abcde'), 5, 4)), null);
});
test('BRL004 fires for too many lines; wrap is greedy', () => {
  assert.equal(braille.wrap(braille.translate('ab cd ef'), 5, 4).length, 2);
  assert.equal(braille.wrap(braille.translate('ab cd'), 5, 4).length, 1);
  assert.equal(code(() => braille.wrap(braille.translate('a b c'), 1, 2)), 'BRL004');
});
test('BRL005 fires for an unknown preset and for a preset mixed with custom values', () => {
  assert.equal(code(() => dims.resolve('x', {}, {})), 'BRL005');
  assert.equal(code(() => dims.resolve('nls-800', { base: 1.5 }, {})), 'BRL005');
  assert.equal(code(() => dims.resolve('nls-800', {}, {})), null);
  assert.equal(dims.resolve(undefined, { base: 1.5 }, {}).name, 'custom');
});
test('BRL010 fires outside the custom range, with the original message', () => {
  const p = dims.resolve(undefined, { base: 3 }, {});
  assert.throws(() => dims.validate(p, true), { message: 'BRL010: base 3.0 is outside 1.0..2.0' });
  assert.throws(() => dims.validate(dims.resolve(undefined, {}, { max_cells: 41 }), false), { message: 'BRL010: max_cells 41 is outside 1..40' });
  assert.equal(code(() => dims.validate(ADA, false)), null);
});
test('BRL011 to BRL014 fire and each has a passing case', () => {
  const v = (c) => code(() => dims.validate(dims.resolve(undefined, c, {}), true));
  assert.equal(v({ base: 1.8, dot_pitch: 2.0 }), 'BRL011');
  assert.equal(v({ dot_pitch: 2.9, cell_pitch: 5.0 }), 'BRL012');
  assert.equal(v({ dot_pitch: 3.0, line_pitch: 8.0 }), 'BRL013');
  assert.equal(v({ height: 1.0, base: 1.5 }), 'BRL014');
  assert.equal(v({ base: 1.6 }), null);
});
test('presets match the documented values', () => {
  assert.deepEqual([ADA.base, ADA.height, ADA.dot_pitch, ADA.cell_pitch, ADA.line_pitch], [1.55, 0.75, 2.4, 6.85, 10.1]);
  assert.equal(dims.PRESETS['nls-800'].line_pitch, 10.16);
});
test('ranges report: ADA preset is all inside, wide base is outside', () => {
  assert.ok(dims.adaReport(ADA).every((r) => r.state === 'inside'));
  assert.equal(dims.adaReport({ ...ADA, base: 1.8 })[0].state, 'outside');
});
test('layout: Room 101 has 23 dots and the documented plate size', () => {
  const l = buildLayout('Room 101', ADA);
  assert.equal(l.dots.length, 23);
  assert.equal(fmt1(l.width), '73.6');
  assert.equal(fmt1(l.height), '14.4');
});
test('layout: two lines put the second row of dots one line pitch lower', () => {
  const l = buildLayout('a b', { ...ADA, max_cells: 1 });
  assert.equal(l.lines.length, 2);
  assert.ok(Math.abs(l.dots[1][1] - l.dots[0][1] - ADA.line_pitch) < 1e-9);
});
test('formatting helpers match Python', () => {
  assert.equal(fmt1(14.35), '14.4');
  assert.equal(fmt1(2), '2.0');
  assert.equal(fixed(0.125, 2), '0.12');
  assert.equal(fixed(1.55, 2), '1.55');
  assert.equal(floatRepr(10), '10.0');
  assert.equal(floatRepr(1e-7), '1e-07');
});
test('STL size and triangle count', () => {
  const l = buildLayout('Pantry', ADA);
  const bytes = mesh.stlBytes(mesh.buildTriangles(l));
  assert.equal(bytes.length, 84 + 50 * (12 + mesh.trianglesPerDot() * 23));
  assert.equal(bytes.readUInt32LE(80), 12 + 160 * 23);
});
test('STL shells are closed: every edge is shared by two triangles', () => {
  const tris = mesh.dotShell(0, 0, 1.55, 0.75, 2);
  const edges = new Map();
  const key = (v) => v.map((x) => x.toFixed(9)).join(',');
  for (const t of tris) {
    for (let i = 0; i < 3; i++) {
      const [a, b] = [key(t[i]), key(t[(i + 1) % 3])].sort();
      edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) || 0) + 1);
    }
  }
  assert.ok([...edges.values()].every((n) => n === 2));
});
test('CSV reader handles quotes, CRLF and blank lines', () => {
  assert.deepEqual(parseRecords('id,text\r\na,"x, ""y"""\r\n\r\nb,z'), [['id', 'text'], ['a', 'x, "y"'], [], ['b', 'z']]);
});
