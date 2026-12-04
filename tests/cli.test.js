'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { main, parseArgs } = require('../src/cli');

const ROOT = path.join(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'cli.js');

function run(args, cwd) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brl-cli-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const exitOf = (args) => main(args, { out() {}, err() {} });

test('demo exits 0 and prints the summary line', (t) => {
  const dir = tmp(t);
  const r = run(['demo'], dir);
  assert.equal(r.code, 0);
  assert.match(r.out, /11 labels written \(8 rows with ada-2010, Room 101 with each of 3 presets\)\n$/);
  assert.ok(fs.existsSync(path.join(dir, 'demo-out', 'pantry.stl')));
});
test('missing input file gives exit 2', (t) => {
  assert.equal(run(['batch', 'nope.csv', '-o', 'o'], tmp(t)).code, 2);
});
test('empty CSV file gives BRL015 and exit 1', (t) => {
  const dir = tmp(t);
  fs.writeFileSync(path.join(dir, 'e.csv'), '');
  const r = run(['batch', 'e.csv', '-o', 'o'], dir);
  assert.equal(r.code, 1);
  assert.match(r.err, /BRL015/);
});
test('CSV header without id and text gives BRL015', (t) => {
  const dir = tmp(t);
  fs.writeFileSync(path.join(dir, 'h.csv'), 'name,text\nx,y\n');
  assert.match(run(['batch', 'h.csv', '-o', 'o'], dir).err, /BRL015/);
});
test('bad id in CSV gives BRL015, exit 1, and writes nothing', (t) => {
  const dir = tmp(t);
  fs.writeFileSync(path.join(dir, 'b.csv'), 'id,text\nbad id,Hello\n');
  const r = run(['batch', 'b.csv', '-o', 'o'], dir);
  assert.equal(r.code, 1);
  assert.match(r.err, /row 1 \(bad id\): BRL015/);
  assert.ok(!fs.existsSync(path.join(dir, 'o')));
});
test('invalid UTF-8 file gives exit 2', (t) => {
  const dir = tmp(t);
  fs.writeFileSync(path.join(dir, 'u.csv'), Buffer.from([0x69, 0x64, 0xff, 0xfe]));
  assert.equal(run(['batch', 'u.csv', '-o', 'o'], dir).code, 2);
});
test('a BOM at the start of a CSV file is ignored', (t) => {
  const dir = tmp(t);
  fs.writeFileSync(path.join(dir, 'm.csv'), '﻿id,text\na,Hi\n');
  assert.equal(run(['batch', 'm.csv', '-o', 'o'], dir).code, 0);
});
test('unwritable output folder gives exit 2', (t) => {
  assert.equal(run(['make', 'a', '-o', 'no-such-dir/a.stl'], tmp(t)).code, 2);
});
test('bad number value gives exit 2', () => {
  assert.equal(exitOf(['make', 'a', '-o', 'x.stl', '--dot-base', 'abc']), 2);
  assert.equal(exitOf(['make', 'a', '-o', 'x.stl', '--max-cells', '2.5']), 2);
});
test('wrong option, missing value, no command give exit 2', () => {
  assert.equal(exitOf(['make', 'a', '-o', 'x.stl', '--bogus']), 2);
  assert.equal(exitOf(['make', 'a', '-o']), 2);
  assert.equal(exitOf(['ranges', '--margin', '3']), 2);
  assert.equal(exitOf([]), 2);
  assert.equal(exitOf(['translate']), 2);
  assert.equal(exitOf(['translate', 'a', 'b']), 2);
});
test('rule errors give exit 1', () => {
  assert.equal(exitOf(['translate', '@']), 1);
  assert.equal(exitOf(['ranges', '--preset', 'zzz']), 1);
});
test('--help gives exit 0', () => {
  assert.equal(exitOf(['--help']), 0);
});
test('option parser accepts = form, -o glued form, and negative numbers', () => {
  assert.deepEqual(parseArgs('make', ['a', '-ox.stl', '--margin=5']), { text: 'a', output: 'x.stl', margin: 5 });
  assert.equal(parseArgs('make', ['a', '-o', 'x', '--margin', '-1']).margin, -1);
});
test('ranges with a negative number reports outside instead of failing', (t) => {
  const r = run(['ranges', '--dot-base', '-1'], tmp(t));
  assert.equal(r.code, 0);
  assert.match(r.out, /base\s+-1\.00\s+1\.5\.\.1\.6\s+outside/);
});
test('make prints the summary line and writes the STL', (t) => {
  const dir = tmp(t);
  const r = run(['make', 'Pantry', '-o', 'p.stl'], dir);
  assert.equal(r.code, 0);
  assert.match(r.out, /^Pantry {2}⠠⠏⠁⠝⠞⠗⠽ {2}7 cells, 1 line, plate 53\.1 x 14\.4 x 2\.0 mm, 23 dots -> p\.stl\n$/);
  assert.equal(fs.statSync(path.join(dir, 'p.stl')).size, 84 + 50 * (12 + 160 * 23));
});
