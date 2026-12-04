'use strict';
// Dot dimension presets, ranges, and the checks on them. All sizes in mm.
const { BrlError } = require('./errors');
const { floatRepr } = require('./pyfmt');

// 2010 ADA Standards, Table 703.3.1: [low, high] in mm.
const ADA_RANGES = {
  base: [1.5, 1.6],
  height: [0.6, 0.9],
  dot_pitch: [2.3, 2.5],
  cell_pitch: [6.1, 7.6],
  line_pitch: [10.0, 10.2],
};
// Allowed values for custom options.
const CUSTOM_RANGES = {
  base: [1.0, 2.0],
  height: [0.2, 1.2],
  dot_pitch: [2.0, 3.0],
  cell_pitch: [5.0, 8.0],
  line_pitch: [8.0, 15.0],
  max_cells: [1, 40],
  max_lines: [1, 10],
  margin: [2.0, 15.0],
  thickness: [1.2, 5.0],
};
const DIM_NAMES = ['base', 'height', 'dot_pitch', 'cell_pitch', 'line_pitch'];
const OTHER_NAMES = ['max_cells', 'max_lines', 'margin', 'thickness'];
const INT_NAMES = ['max_cells', 'max_lines'];

// Show a value like the original: whole numbers for counts, Python float text for sizes.
const show = (key, v) => (INT_NAMES.includes(key) ? String(v) : floatRepr(v));

const midpoint = (key) => {
  const [lo, hi] = ADA_RANGES[key];
  return Number(((lo + hi) / 2).toFixed(6));
};

const makeParams = (name, base, height, dotPitch, cellPitch, linePitch) => ({
  name, base, height, dot_pitch: dotPitch, cell_pitch: cellPitch, line_pitch: linePitch,
  max_cells: 20, max_lines: 4, margin: 4.0, thickness: 2.0,
});

const PRESETS = {
  'ada-2010': makeParams('ada-2010', ...DIM_NAMES.map(midpoint)),
  'ukaaf-b008': makeParams('ukaaf-b008', 1.5, 0.5, 2.5, 6.0, 10.0),
  'nls-800': makeParams('nls-800', 1.44, 0.48, 2.34, 6.22, 10.16),
};
const PRESET_SOURCES = {
  'ada-2010': 'Midpoints of 2010 ADA Standards Table 703.3.1',
  'ukaaf-b008': 'UKAAF B008, April 2017 (paper braille)',
  'nls-800': 'NLS Specification 800, Feb 2008, sect. 3.2 (paper)',
};
const DEFAULT_PRESET = 'ada-2010';

const defined = (obj) => Object.fromEntries(Object.entries(obj || {}).filter(([, v]) => v !== undefined && v !== null));

// Build params from a preset name or from custom dimension values. Raise BRL005 on a bad mix.
function resolve(preset, custom, others) {
  const cust = defined(custom);
  const oth = defined(others);
  let params;
  if (preset != null && Object.keys(cust).length) {
    throw new BrlError('BRL005', 'a preset cannot be mixed with custom dot options');
  }
  if (preset != null) {
    if (!Object.hasOwn(PRESETS, preset)) {
      throw new BrlError('BRL005', `unknown preset ${require('./pyfmt').strRepr(preset)}; use one of ${Object.keys(PRESETS).join(', ')}`);
    }
    params = PRESETS[preset];
  } else if (Object.keys(cust).length) {
    params = { ...PRESETS[DEFAULT_PRESET], name: 'custom', ...cust };
  } else {
    params = PRESETS[DEFAULT_PRESET];
  }
  return { ...params, ...oth };
}

// Raise BRL010 to BRL014 when the values break a rule. custom: true for custom dot options.
function validate(p, custom) {
  const keys = custom ? Object.keys(CUSTOM_RANGES) : OTHER_NAMES;
  for (const key of keys) {
    const [lo, hi] = CUSTOM_RANGES[key];
    const value = p[key];
    if (!(lo <= value && value <= hi)) {
      throw new BrlError('BRL010', `${key} ${show(key, value)} is outside ${show(key, lo)}..${show(key, hi)}`);
    }
  }
  if (p.dot_pitch < p.base + 0.4) throw new BrlError('BRL011', 'dot_pitch is less than base + 0.4 (dots touch)');
  if (p.cell_pitch - p.dot_pitch < p.base + 1.0) {
    throw new BrlError('BRL012', 'cell_pitch - dot_pitch is less than base + 1.0 (cells run together)');
  }
  if (p.line_pitch < 2 * p.dot_pitch + p.base + 1.0) {
    throw new BrlError('BRL013', 'line_pitch is less than 2 * dot_pitch + base + 1.0');
  }
  if (p.height > p.base / 2) throw new BrlError('BRL014', 'height is more than base / 2 (taller than a half sphere)');
}

// One row per dimension: key, value, low, high, and "inside" or "outside".
function adaReport(p) {
  return DIM_NAMES.map((key) => {
    const [lo, hi] = ADA_RANGES[key];
    const value = p[key];
    const state = lo - 1e-9 <= value && value <= hi + 1e-9 ? 'inside' : 'outside';
    return { key, value, lo, hi, state };
  });
}

module.exports = { ADA_RANGES, CUSTOM_RANGES, DIM_NAMES, OTHER_NAMES, PRESETS, PRESET_SOURCES, DEFAULT_PRESET, resolve, validate, adaReport };
