'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const GOLDEN = path.join(ROOT, 'golden');
const CLI = path.join(ROOT, 'bin', 'cli.js');

function listFiles(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(p, base) : [path.relative(base, p).split(path.sep).join('/')];
  });
}

for (const file of fs.readdirSync(GOLDEN).filter((f) => f.endsWith('.json')).sort()) {
  const name = file.replace(/\.json$/, '');
  test(`golden case ${name}`, () => {
    const gold = JSON.parse(fs.readFileSync(path.join(GOLDEN, file), 'utf8'));
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'brl-'));
    try {
      const args = gold.args.map((a) => (a.startsWith('samples/') ? path.join(ROOT, a) : a));
      const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });
      assert.equal(r.status, gold.exit, 'exit code');
      assert.equal(r.stdout, gold.stdout, 'stdout');
      if (gold.stderr !== null) assert.equal(r.stderr, gold.stderr, 'stderr');
      const written = {};
      for (const rel of listFiles(cwd)) {
        written[rel] = crypto.createHash('sha256').update(fs.readFileSync(path.join(cwd, rel))).digest('hex');
      }
      assert.deepEqual(written, gold.files, 'written files');
      for (const [rel, copy] of Object.entries(gold.stl_files)) {
        assert.ok(fs.readFileSync(path.join(cwd, rel)).equals(fs.readFileSync(path.join(GOLDEN, copy))), `bytes of ${rel}`);
      }
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });
}
