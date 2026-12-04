'use strict';
// Binary STL writer. One closed shell for the plate and one per dot.
// A dot is a spherical cap on a short skirt. Each shell is convex, so each triangle is
// turned to face away from the shell centroid. That gives outward normals.
const fs = require('node:fs');

const SEGMENTS = 16; // vertices around each ring
const RINGS = 4; // rings from the apex down to the plate top
const SKIRT = 0.05; // mm of cylinder below the plate top

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function normal(tri) {
  const n = cross(sub(tri[1], tri[0]), sub(tri[2], tri[0]));
  const len = Math.sqrt(dot(n, n));
  return len === 0 ? [0, 0, 0] : [n[0] / len, n[1] / len, n[2] / len];
}

const mean = (verts, i) => verts.reduce((s, v) => s + v[i], 0) / verts.length;

// Turn index faces into coordinate triangles that face away from the centroid.
function outward(verts, faces) {
  const c = [0, 1, 2].map((i) => mean(verts, i));
  return faces.map(([a, b, d]) => {
    const tri = [verts[a], verts[b], verts[d]];
    const mid = [0, 1, 2].map((i) => (tri[0][i] + tri[1][i] + tri[2][i]) / 3 - c[i]);
    return dot(normal(tri), mid) < 0 ? [tri[0], tri[2], tri[1]] : tri;
  });
}

// The 12 triangles of the plate box.
function plateShell(width, height, thickness) {
  const verts = [];
  for (const z of [0, thickness]) for (const y of [0, height]) for (const x of [0, width]) verts.push([x, y, z]);
  const quads = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]];
  const faces = quads.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]]);
  return outward(verts, faces);
}

// Radius of the sphere that has a cap of this base diameter and height.
function capRadius(base, height) {
  const r = base / 2;
  return (r * r + height * height) / (2 * height);
}

// The triangles of one dot. top is the z of the plate top.
function dotShell(cx, cy, base, height, top) {
  const r = base / 2;
  const bigR = capRadius(base, height);
  const zc = top + height - bigR; // sphere center
  const thetaMax = Math.asin(Math.min(1.0, r / bigR));
  const verts = [[cx, cy, top + height]]; // apex = index 0
  for (let i = 1; i <= RINGS; i++) {
    const theta = (thetaMax * i) / RINGS;
    let radius = bigR * Math.sin(theta);
    let z = zc + bigR * Math.cos(theta);
    if (i === RINGS) { // last ring sits exactly on the plate top
      radius = r;
      z = top;
    }
    for (let j = 0; j < SEGMENTS; j++) {
      const a = (2 * Math.PI * j) / SEGMENTS;
      verts.push([cx + radius * Math.cos(a), cy + radius * Math.sin(a), z]);
    }
  }
  const skirtStart = verts.length;
  for (let j = 0; j < SEGMENTS; j++) {
    const a = (2 * Math.PI * j) / SEGMENTS;
    verts.push([cx + r * Math.cos(a), cy + r * Math.sin(a), top - SKIRT]);
  }
  const center = verts.length;
  verts.push([cx, cy, top - SKIRT]);

  // Vertex indexes of ring i (1..RINGS); RINGS + 1 is the skirt.
  const ring = (i) => {
    const start = i <= RINGS ? 1 + (i - 1) * SEGMENTS : skirtStart;
    return Array.from({ length: SEGMENTS }, (_, j) => start + j);
  };

  const faces = [];
  const first = ring(1);
  for (let j = 0; j < SEGMENTS; j++) faces.push([0, first[j], first[(j + 1) % SEGMENTS]]);
  for (let i = 1; i <= RINGS; i++) {
    const upper = ring(i);
    const lower = ring(i + 1);
    for (let j = 0; j < SEGMENTS; j++) {
      const k = (j + 1) % SEGMENTS;
      faces.push([upper[j], lower[j], lower[k]], [upper[j], lower[k], upper[k]]);
    }
  }
  const bottom = ring(RINGS + 1);
  for (let j = 0; j < SEGMENTS; j++) faces.push([center, bottom[j], bottom[(j + 1) % SEGMENTS]]);
  return outward(verts, faces);
}

const trianglesPerDot = () => SEGMENTS + 2 * SEGMENTS * RINGS + SEGMENTS;

function buildTriangles(layout) {
  const p = layout.params;
  const tris = plateShell(layout.width, layout.height, layout.thickness);
  for (const [x, yTop] of layout.dots) {
    tris.push(...dotShell(x, layout.height - yTop, p.base, p.height, layout.thickness));
  }
  return tris;
}

// Binary STL bytes: 80-byte header, triangle count, then 50 bytes per triangle.
function stlBytes(tris) {
  const buf = Buffer.alloc(84 + 50 * tris.length);
  buf.write('braillelabel', 0, 'latin1');
  buf.writeUInt32LE(tris.length, 80);
  let off = 84;
  for (const tri of tris) {
    for (const v of [normal(tri), ...tri]) {
      for (const x of v) {
        buf.writeFloatLE(x, off);
        off += 4;
      }
    }
    off += 2; // attribute bytes stay zero
  }
  return buf;
}

const writeStl = (layout, path) => fs.writeFileSync(path, stlBytes(buildTriangles(layout)));

module.exports = { SEGMENTS, RINGS, plateShell, dotShell, capRadius, trianglesPerDot, buildTriangles, stlBytes, writeStl };
