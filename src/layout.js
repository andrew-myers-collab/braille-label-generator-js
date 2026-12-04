'use strict';
// Place dots on the plate. All sizes in mm; y is measured from the top edge.
const { translate, wrap, toUnicode } = require('./braille');

// Return one [x, yFromTop] pair per raised dot.
function dotPositions(lines, p) {
  const dots = [];
  lines.forEach((line, l) => {
    line.forEach((cell, c) => {
      for (let k = 1; k <= 6; k++) {
        if (!((cell >> (k - 1)) & 1)) continue;
        const col = k <= 3 ? 0 : 1;
        const row = (k - 1) % 3;
        dots.push([
          p.margin + p.base / 2 + c * p.cell_pitch + col * p.dot_pitch,
          p.margin + p.base / 2 + l * p.line_pitch + row * p.dot_pitch,
        ]);
      }
    });
  });
  return dots;
}

function plateSize(cellsMax, nLines, p) {
  return {
    width: 2 * p.margin + p.base + (cellsMax - 1) * p.cell_pitch + p.dot_pitch,
    height: 2 * p.margin + p.base + (nLines - 1) * p.line_pitch + 2 * p.dot_pitch,
  };
}

// Translate, wrap and place one label. Throw BrlError for bad input.
function buildLayout(text, p) {
  const cells = translate(text);
  const lines = wrap(cells, p.max_cells, p.max_lines);
  const cellsMax = Math.max(...lines.map((l) => l.length));
  const { width, height } = plateSize(cellsMax, lines.length, p);
  return { text, cells, lines, dots: dotPositions(lines, p), width, height, thickness: p.thickness, params: p, cellsMax, braille: toUnicode(cells) };
}

module.exports = { dotPositions, plateSize, buildLayout };
