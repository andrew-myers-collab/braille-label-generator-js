'use strict';
// Command line: translate, make, batch, presets, ranges, demo.
const fs = require('node:fs');
const path = require('node:path');
const dims = require('./dims');
const { dotsReport, toUnicode, translate } = require('./braille');
const { BrlError } = require('./errors');
const { buildLayout } = require('./layout');
const { writeStl } = require('./mesh');
const { readCsvRows } = require('./csv');
const { fmt1, fixed, floatRepr, strRepr } = require('./pyfmt');

const ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const SAMPLES_DIR = path.join(__dirname, '..', 'samples');

// Usage error: the caller prints the message and exits with 2.
class UsageError extends Error {}

const plural = (n, word) => (n === 1 ? `${n} ${word}` : `${n} ${word}s`);

function summaryLine(layout, stlPath) {
  return `${layout.text}  ${layout.braille}  ${plural(layout.cellsMax, 'cell')}, ` +
    `${plural(layout.lines.length, 'line')}, plate ${fmt1(layout.width)} x ` +
    `${fmt1(layout.height)} x ${fmt1(layout.thickness)} mm, ${layout.dots.length} dots -> ${stlPath}`;
}

// Join with a forward slash so output looks the same on every system.
const joinPath = (folder, name) => (folder ? `${folder.replace(/[/\\]+$/, '')}/${name}` : name);

// ---------- option parsing ----------

const FLOAT_RE = /^[+-]?(?:(?:\d+(?:_\d+)*)(?:\.(?:\d+(?:_\d+)*)?)?|\.\d+(?:_\d+)*)(?:[eE][+-]?\d+(?:_\d+)*)?$/;
function parseFloatOption(text) {
  const s = text.trim();
  if (/^[+-]?(inf|infinity)$/i.test(s)) return s.startsWith('-') ? -Infinity : Infinity;
  if (/^[+-]?nan$/i.test(s)) return NaN;
  if (!FLOAT_RE.test(s)) throw new UsageError(`invalid float value: ${strRepr(text)}`);
  return Number(s.replace(/_/g, ''));
}
function parseIntOption(text) {
  const s = text.trim();
  if (!/^[+-]?\d+(?:_\d+)*$/.test(s)) throw new UsageError(`invalid int value: ${strRepr(text)}`);
  return Number(s.replace(/_/g, ''));
}

const DIMENSION_OPTIONS = {
  '--preset': { key: 'preset' },
  '--dot-base': { key: 'base', type: 'float' },
  '--dot-height': { key: 'height', type: 'float' },
  '--dot-pitch': { key: 'dot_pitch', type: 'float' },
  '--cell-pitch': { key: 'cell_pitch', type: 'float' },
  '--line-pitch': { key: 'line_pitch', type: 'float' },
};
const PLATE_OPTIONS = {
  '--max-cells': { key: 'max_cells', type: 'int' },
  '--max-lines': { key: 'max_lines', type: 'int' },
  '--margin': { key: 'margin', type: 'float' },
  '--thickness': { key: 'thickness', type: 'float' },
};

// Command table: positional names, option table, and the handler.
const COMMANDS = {
  translate: { positional: ['text'], options: { '--dots': { key: 'dots', flag: true } }, run: cmdTranslate },
  make: {
    positional: ['text'],
    options: { '-o': { key: 'output', required: true }, '--output': { key: 'output', required: true }, ...DIMENSION_OPTIONS, ...PLATE_OPTIONS },
    run: cmdMake,
  },
  batch: {
    positional: ['file'],
    options: { '-o': { key: 'output', required: true }, '--output': { key: 'output', required: true }, ...DIMENSION_OPTIONS, ...PLATE_OPTIONS },
    run: cmdBatch,
  },
  presets: { positional: [], options: {}, run: cmdPresets },
  ranges: { positional: [], options: { ...DIMENSION_OPTIONS }, run: cmdRanges },
  demo: { positional: [], options: {}, run: cmdDemo },
};

const NEGATIVE_NUMBER = /^-\d+$|^-\d*\.\d+$/;
const looksLikeOption = (a) => a.startsWith('-') && a.length > 1 && !NEGATIVE_NUMBER.test(a);

// Parse the arguments of one command. Throw UsageError for a bad command line.
function parseArgs(name, argv) {
  const spec = COMMANDS[name];
  const args = {};
  const positional = [];
  let onlyPositional = false;
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i];
    if (onlyPositional || !looksLikeOption(a)) {
      positional.push(a);
      continue;
    }
    if (a === '--') { onlyPositional = true; continue; }
    let inline;
    if (a.startsWith('--') && a.includes('=')) {
      inline = a.slice(a.indexOf('=') + 1);
      a = a.slice(0, a.indexOf('='));
    } else if (!a.startsWith('--') && a.length > 2) { // -ovalue
      inline = a.slice(2);
      a = a.slice(0, 2);
    }
    const opt = spec.options[a];
    if (!opt) throw new UsageError(`unrecognized arguments: ${argv[i]}`);
    if (opt.flag) {
      if (inline !== undefined) throw new UsageError(`argument ${a}: ignored explicit argument`);
      args[opt.key] = true;
      continue;
    }
    let value = inline;
    if (value === undefined) {
      if (i + 1 >= argv.length || (looksLikeOption(argv[i + 1]) && argv[i + 1] !== '--')) {
        throw new UsageError(`argument ${a}: expected one argument`);
      }
      value = argv[++i];
    }
    args[opt.key] = opt.type === 'float' ? parseFloatOption(value) : opt.type === 'int' ? parseIntOption(value) : value;
  }
  if (positional.length < spec.positional.length) {
    throw new UsageError(`the following arguments are required: ${spec.positional.slice(positional.length).join(', ')}`);
  }
  if (positional.length > spec.positional.length) {
    throw new UsageError(`unrecognized arguments: ${positional.slice(spec.positional.length).join(' ')}`);
  }
  spec.positional.forEach((n, i) => { args[n] = positional[i]; });
  for (const opt of Object.values(spec.options)) {
    if (opt.required && args[opt.key] === undefined) {
      throw new UsageError(`the following arguments are required: -o/--output`);
    }
  }
  return args;
}

function paramsFromArgs(args, check = true) {
  const custom = Object.fromEntries(dims.DIM_NAMES.map((k) => [k, args[k]]));
  const others = Object.fromEntries(dims.OTHER_NAMES.map((k) => [k, args[k]]));
  const hasCustom = Object.values(custom).some((v) => v !== undefined);
  const params = dims.resolve(args.preset, custom, others);
  if (check) dims.validate(params, hasCustom);
  return params;
}

// ---------- commands (each takes args and io, and returns the exit code) ----------

function cmdTranslate(args, io) {
  const cells = translate(args.text);
  io.out(toUnicode(cells));
  if (args.dots) io.out(dotsReport(cells));
  return 0;
}

function cmdMake(args, io) {
  const params = paramsFromArgs(args);
  const layout = buildLayout(args.text, params);
  writeStl(layout, args.output);
  io.out(summaryLine(layout, args.output));
  return 0;
}

function cmdBatch(args, io) {
  const params = paramsFromArgs(args);
  const rows = readCsvRows(args.file);
  const seen = new Set();
  const errors = [];
  const layouts = [];
  rows.forEach(([ident, text], index) => {
    try {
      if (!ID_PATTERN.test(ident)) throw new BrlError('BRL015', `id ${strRepr(ident)} must use only A-Z, a-z, 0-9, _ and -`);
      if (seen.has(ident)) throw new BrlError('BRL015', `duplicate id ${strRepr(ident)}`);
      seen.add(ident);
      layouts.push([ident, buildLayout(text, params)]);
    } catch (err) {
      if (!(err instanceof BrlError)) throw err;
      errors.push(`row ${index + 1} (${ident || 'no id'}): ${err.message}`);
    }
  });
  if (errors.length) {
    errors.forEach((line) => io.err(line));
    io.err(`${errors.length} of ${rows.length} rows have errors; nothing written`);
    return 1;
  }
  fs.mkdirSync(args.output, { recursive: true });
  for (const [ident, layout] of layouts) {
    const stlPath = joinPath(args.output, `${ident}.stl`);
    writeStl(layout, stlPath);
    io.out(summaryLine(layout, stlPath));
  }
  io.out(`${layouts.length} labels written`);
  return 0;
}

const padEnd = (s, n) => String(s).padEnd(n);
const padStart = (s, n) => String(s).padStart(n);

function cmdPresets(args, io) {
  io.out(`${padEnd('preset', 12)}${padStart('base', 6)}${padStart('height', 8)}${padStart('dot pitch', 11)}` +
    `${padStart('cell pitch', 12)}${padStart('line pitch', 12)}  source`);
  for (const [name, p] of Object.entries(dims.PRESETS)) {
    const tag = name + (name === dims.DEFAULT_PRESET ? ' *' : '');
    io.out(`${padEnd(tag, 12)}${padStart(fixed(p.base, 2), 6)}${padStart(fixed(p.height, 2), 8)}` +
      `${padStart(fixed(p.dot_pitch, 2), 11)}${padStart(fixed(p.cell_pitch, 2), 12)}` +
      `${padStart(fixed(p.line_pitch, 2), 12)}  ${dims.PRESET_SOURCES[name]}`);
  }
  io.out('* default. All sizes in mm.');
  return 0;
}

function cmdRanges(args, io) {
  const params = paramsFromArgs(args, false);
  io.out(`Dimensions of ${params.name} against 2010 ADA Standards Table 703.3.1 (mm)`);
  for (const { key, value, lo, hi, state } of dims.adaReport(params)) {
    io.out(`${padEnd(key, 11)}${padStart(fixed(value, 2), 7)}   ${floatRepr(lo)}..${floatRepr(hi)}   ${state}`);
  }
  return 0;
}

function cmdDemo(args, io, outdir = 'demo-out') {
  const ada = dims.PRESETS[dims.DEFAULT_PRESET];
  const rows = readCsvRows(path.join(SAMPLES_DIR, 'labels.csv'));
  const jobs = rows.map(([ident, text]) => [ident, text, ada]);
  for (const [name, p] of Object.entries(dims.PRESETS)) jobs.push([`room-101-${name}`, 'Room 101', p]);
  fs.mkdirSync(outdir, { recursive: true });
  for (const [ident, text, params] of jobs) {
    const layout = buildLayout(text, params);
    const stlPath = joinPath(outdir, `${ident}.stl`);
    writeStl(layout, stlPath);
    io.out(summaryLine(layout, stlPath));
  }
  io.out(`${jobs.length} labels written (${rows.length} rows with ada-2010, ` +
    `Room 101 with each of ${Object.keys(dims.PRESETS).length} presets)`);
  return 0;
}

// ---------- entry point ----------

const USAGE = `usage: braillelabel {${Object.keys(COMMANDS).join(',')}} ...`;

// Run the CLI. io has out(line) and err(line). Returns the exit code.
function main(argv, io = { out: (l) => process.stdout.write(l + '\n'), err: (l) => process.stderr.write(l + '\n') }) {
  const [name, ...rest] = argv;
  if (name === '-h' || name === '--help') {
    io.out(USAGE);
    return 0;
  }
  if (!name || !Object.hasOwn(COMMANDS, name)) {
    io.err(USAGE);
    io.err(`braillelabel: error: ${name ? `invalid choice: ${strRepr(name)}` : 'the following arguments are required: command'}`);
    return 2;
  }
  if (rest.includes('-h') || rest.includes('--help')) {
    io.out(`usage: braillelabel ${name} [options]`);
    return 0;
  }
  let args;
  try {
    args = parseArgs(name, rest);
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    io.err(`usage: braillelabel ${name} [options]`);
    io.err(`braillelabel ${name}: error: ${err.message}`);
    return 2;
  }
  try {
    return COMMANDS[name].run(args, io);
  } catch (err) {
    if (err instanceof BrlError) {
      io.err(err.message);
      return 1;
    }
    if (err && (err.code === 'ERR_ENCODING_INVALID_ENCODED_DATA' || typeof err.errno === 'number' || err.syscall)) {
      io.err(`file error: ${err.message}`);
      return 2;
    }
    throw err;
  }
}

module.exports = { main, parseArgs, summaryLine, joinPath, UsageError, parseFloatOption, parseIntOption, cmdDemo };
