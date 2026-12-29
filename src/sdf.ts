import * as THREE from 'three';

export type Sdf = (x: number, y: number, z: number) => number;
export const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const capsule = (a: number[], b: number[], ra: number, rb = ra): Sdf => {
  const [ax, ay, az] = a, bx = b[0] - ax, by = b[1] - ay, bz = b[2] - az, l2 = bx * bx + by * by + bz * bz || 1e-9;
  return (x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az;
    const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / l2));
    return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
  };
};

/** Surface nets: pretvara SDF u glatku organsku mrežu (rukavice, grude ljepila, silikon). */
export function meshSdf(f: Sdf, min: number[], max: number[], cell: number): THREE.BufferGeometry {
  const n = [0, 1, 2].map(i => Math.ceil((max[i] - min[i]) / cell) + 1);
  const [nx, ny, nz] = n;
  const v = new Float32Array(nx * ny * nz);
  const id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
    v[id(i, j, k)] = f(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
  const vert = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const e = cell * 0.5;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0;
    const edge = (i0: number, j0: number, k0: number, i1: number, j1: number, k1: number) => {
      const a = v[id(i + i0, j + j0, k + k0)], b = v[id(i + i1, j + j1, k + k1)];
      if (a < 0 === b < 0) return;
      const t = a / (a - b); sx += i0 + (i1 - i0) * t; sy += j0 + (j1 - j0) * t; sz += k0 + (k1 - k0) * t; c++;
    };
    for (let q = 0; q < 4; q++) { const a = q & 1, b = q >> 1; edge(0, a, b, 1, a, b); edge(a, 0, b, a, 1, b); edge(a, b, 0, a, b, 1); }
    if (!c) continue;
    const x = min[0] + (i + sx / c) * cell, y = min[1] + (j + sy / c) * cell, z = min[2] + (k + sz / c) * cell;
    const g = new THREE.Vector3(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).normalize();
    vert[id(i, j, k)] = pos.length / 3; pos.push(x, y, z); nor.push(g.x, g.y, g.z);
    // projekcija po dominantnoj osi
    const ax = Math.abs(g.x), ay = Math.abs(g.y), az = Math.abs(g.z);
    if (ay >= ax && ay >= az) uv.push(x, z); else if (ax >= az) uv.push(z, y); else uv.push(x, y);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = v[id(i, j, k)] < 0;
    if (s !== v[id(i + 1, j, k)] < 0) quad(vert[id(i, j - 1, k - 1)], vert[id(i, j, k - 1)], vert[id(i, j, k)], vert[id(i, j - 1, k)], !s);
    if (s !== v[id(i, j + 1, k)] < 0) quad(vert[id(i - 1, j, k - 1)], vert[id(i - 1, j, k)], vert[id(i, j, k)], vert[id(i, j, k - 1)], !s);
    if (s !== v[id(i, j, k + 1)] < 0) quad(vert[id(i - 1, j - 1, k)], vert[id(i, j - 1, k)], vert[id(i, j, k)], vert[id(i - 1, j, k)], !s);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/** Jeftin 3D šum za neravnine. */
export const lump = (x: number, y: number, z: number, f: number) =>
  Math.sin(x * f + 1.3 * Math.sin(y * f * 0.7 + 2)) * Math.sin(y * f * 1.1 + 1.1 * Math.sin(z * f * 0.9)) * Math.sin(z * f * 0.95 + 1.2 * Math.sin(x * f * 0.8 + 1));
