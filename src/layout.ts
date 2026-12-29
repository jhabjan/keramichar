// Sve mjere su u metrima. Isti raspored koriste igra i izračun svjetla (tools/bake.ts).
export type V3 = [number, number, number];

export const ROOM = { w: 2.4, d: 2.2, h: 2.5 };
/** Prozor je u lijevom zidu (x = 0). */
export const WINDOW = { z0: 0.5, z1: 1.36, y0: 0.8, y1: 2.1, depth: 0.25, frameX: -0.14, mullion: 0.05 };

const norm = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
/** Smjer u kojem putuje sunčeva svjetlost. */
export const SUN_DIR = norm([1, -1.3, -0.3]);
export const SUN_E: V3 = [10.5, 8.9, 6.7];
export const SKY_L: V3 = [4.3, 5.2, 6.3];
export const GROUND_L: V3 = [3.4, 3.0, 2.4];

export const TILE = { size: 0.4, thick: 0.009, joint: 0.003, bed: 0.004 };
const pitch = TILE.size + TILE.joint;
export const tileCenter = (col: number, row: number): [number, number] =>
  [0.008 + TILE.size / 2 + col * pitch, 0.008 + TILE.size / 2 + row * pitch];
/** Pločice koje su već postavljene, [stupac, red]. */
export const LAID: [number, number][] = [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [0, 1], [1, 1]];
export const TARGET = tileCenter(2, 1);
/** Indeks postavljene pločice na točki (x, z) ili -1. */
export const laidAt = (x: number, z: number): number => {
  const c = Math.floor((x - 0.008) / pitch), r = Math.floor((z - 0.008) / pitch);
  if (c < 0 || r < 0 || r > 1 || c > (r ? 1 : 4) || x - 0.008 - c * pitch > TILE.size || z - 0.008 - r * pitch > TILE.size) return -1;
  return r * 5 + c;
};

export const PROPS = {
  bucket: { x: 1.62, z: 0.66, r: 0.15, h: 0.27 },
  water: { x: 1.74, z: 1.3, r: 0.145, h: 0.25 },
  /** Zdjela s fugir masom; pojavi se tek kad počne fugiranje. */
  pot: { x: 1.36, z: 0.99, r: 0.155, h: 0.105 },
  bag: { x: 2.2, z: 0.98, w: 0.2, h: 0.5, d: 0.4 },
  stack: { x: 0.3, z: 1.12, w: 0.4, h: 0.095, d: 0.4 },
  radio: { x: 1.8, z: 0.2, w: 0.27, h: 0.16, d: 0.09 },
  bottle: { x: 0.2, z: 1.06, r: 0.04, h: 0.29 },
};

export interface Box { min: V3; max: V3; albedo: V3 }
const stand = (p: { x: number; z: number; w: number; h: number; d: number }, albedo: V3): Box =>
  ({ min: [p.x - p.w / 2, 0, p.z - p.d / 2], max: [p.x + p.w / 2, p.h, p.z + p.d / 2], albedo });
/** Nepomično; kante se miču pa im se sjena računa uživo (`bucketAO`). */
export const OCCLUDERS: Box[] = [
  stand(PROPS.bag, [0.6, 0.55, 0.45]),
  stand(PROPS.stack, [0.55, 0.52, 0.47]),
  stand(PROPS.radio, [0.35, 0.05, 0.04]),
];

/** Točka na površini = o + u*U + v*V, za u, v u [0, 1]. */
export interface Surface { name: string; o: V3; U: V3; V: V3; n: V3; w: number; h: number; albedo: V3 }
const { w, d, h } = ROOM;
export const SURFACES: Surface[] = [
  { name: 'floor', o: [0, 0, 0], U: [w, 0, 0], V: [0, 0, d], n: [0, 1, 0], w: 192, h: 176, albedo: [0.46, 0.44, 0.4] },
  { name: 'ceiling', o: [0, h, 0], U: [w, 0, 0], V: [0, 0, d], n: [0, -1, 0], w: 48, h: 44, albedo: [0.78, 0.77, 0.74] },
  { name: 'back', o: [0, 0, 0], U: [w, 0, 0], V: [0, h, 0], n: [0, 0, 1], w: 120, h: 120, albedo: [0.62, 0.6, 0.57] },
  { name: 'front', o: [0, 0, d], U: [w, 0, 0], V: [0, h, 0], n: [0, 0, -1], w: 64, h: 64, albedo: [0.68, 0.66, 0.62] },
  { name: 'left', o: [0, 0, 0], U: [0, 0, d], V: [0, h, 0], n: [1, 0, 0], w: 110, h: 120, albedo: [0.68, 0.66, 0.62] },
  { name: 'right', o: [w, 0, 0], U: [0, 0, d], V: [0, h, 0], n: [-1, 0, 0], w: 110, h: 120, albedo: [0.68, 0.66, 0.62] },
];
