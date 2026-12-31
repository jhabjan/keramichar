// Sve mjere su u metrima. Isti raspored koriste igra i izračun svjetla (tools/bake.ts).
export type V3 = [number, number, number];

export const ROOM = { w: 2.4, d: 2.2, h: 2.5 };
/** Prozor je u lijevom zidu (x = 0). */
export const WINDOW = { z0: 0.36, z1: 1.6, y0: 0.7, y1: 2.16, depth: 0.25, frameX: -0.14, mullion: 0.05 };

const norm = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
/** Smjer u kojem putuje sunčeva svjetlost. */
export const SUN_DIR = norm([1, -1.3, -0.3]);
export const SUN_E: V3 = [10.5, 8.9, 6.7];
export const SKY_L: V3 = [4.3, 5.2, 6.3];
export const GROUND_L: V3 = [3.4, 3.0, 2.4];

export const TILE = { size: 0.4, thick: 0.009, joint: 0.003, bed: 0.004 };
const pitch = TILE.size + TILE.joint;
/** Mreža poda: zadnji stupac i zadnji red su odrezani po mjeri do zida, odnosno do praga. */
export const COLS = 6, ROWS = 6, CELLS = COLS * ROWS, EDGE_GAP = 0.008;
const CUT_W = ROOM.w - 2 * EDGE_GAP - 5 * pitch, CUT_D = ROOM.d - 2 * EDGE_GAP - 5 * pitch;
export const cellW = (c: number) => c < COLS - 1 ? TILE.size : CUT_W, cellD = (r: number) => r < ROWS - 1 ? TILE.size : CUT_D;
export const colOf = (i: number) => i % COLS, rowOf = (i: number) => Math.floor(i / COLS);
export const tileCenter = (col: number, row: number): [number, number] =>
  [EDGE_GAP + cellW(col) / 2 + col * pitch, EDGE_GAP + cellD(row) / 2 + row * pitch];
/** Pločice koje na početku već leže (gornji red i prve dvije u drugom), pa redom sve do praga. */
export const START = 8;
/** Broj pločica koje igrač slaže. */
export const TO_LAY = CELLS - START;
/** Koje su pločice položene; mijenja se kako posao napreduje. */
export const LAID = new Uint8Array(CELLS);
/** Mjesto na koje ide pločica koja je na redu, i polovice njezinih stranica. */
export const TARGET: [number, number] = [0, 0], PIECE = { i: START, c: 2, r: 1, hx: TILE.size / 2, hz: TILE.size / 2 };
/** `n` pločica leži, a sljedeća je na redu. Kad su sve položene, na redu ostaje zadnja. */
export const setFloor = (n: number) => {
  for (let i = 0; i < CELLS; i++) LAID[i] = i < n ? 1 : 0; const i = Math.min(n, CELLS - 1), c = colOf(i), r = rowOf(i);
  Object.assign(PIECE, { i, c, r, hx: cellW(c) / 2, hz: cellD(r) / 2 }); [TARGET[0], TARGET[1]] = tileCenter(c, r);
};
setFloor(START);
export const laidCount = () => { let n = 0; for (const v of LAID) n += v; return n; };
/** Indeks postavljene pločice na točki (x, z) ili -1. */
export const laidAt = (x: number, z: number): number => {
  const c = Math.floor((x - EDGE_GAP) / pitch), r = Math.floor((z - EDGE_GAP) / pitch);
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return -1; const i = r * COLS + c;
  return !LAID[i] || x - EDGE_GAP - c * pitch > cellW(c) || z - EDGE_GAP - r * pitch > cellD(r) ? -1 : i;
};
/** Koliko se šaka s gleterom okreće ulijevo i udesno, u stupnjevima. */
export const WRIST: [number, number] = [-120, 60];
/** Iza praga je hodnik: ondje majstor kleči dok slaže zadnje redove. */
export const HALL = { z: ROOM.d, end: 3.7, knees: 2.95 };

export const PROPS = {
  bucket: { x: 1.62, z: 0.66, r: 0.15, h: 0.27 },
  water: { x: 1.74, z: 1.3, r: 0.145, h: 0.25 },
  /** Zdjela s fugir masom; pojavi se tek kad počne fugiranje. */
  pot: { x: 1.36, z: 0.99, r: 0.155, h: 0.105 },
  /** Gumena korpa za šutu. */
  skip: { x: 0.32, z: 1.68, r: 0.2, h: 0.3 },
  bag: { x: 2.2, z: 0.98, w: 0.2, h: 0.5, d: 0.4 },
  stack: { x: 0.3, z: 1.12, w: 0.4, h: 0.095, d: 0.4 },
  radio: { x: 1.8, z: 0.2, w: 0.27, h: 0.16, d: 0.09 },
};

export interface Box { min: V3; max: V3; albedo: V3 }
const stand = (p: { x: number; z: number; w: number; h: number; d: number }, albedo: V3): Box =>
  ({ min: [p.x - p.w / 2, 0, p.z - p.d / 2], max: [p.x + p.w / 2, p.h, p.z + p.d / 2], albedo });
/** Nepomično; kante, vreća i hrpa se miču pa im se sjena računa uživo (`bucketAO`). */
export const OCCLUDERS: Box[] = [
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
