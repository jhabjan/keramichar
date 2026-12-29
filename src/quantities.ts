// Izračun materijala. Sve ulazne mjere su cijeli milimetri, pa nema grešaka zaokruživanja.
export interface JobInput { roomW: number; roomD: number; tileW: number; tileD: number; joint: number; edge: number; thick: number; bed: number; reservePct: number }
export interface JobResult {
  areaMm2: number; cols: number; rows: number; cutW: number; cutD: number; edgeRight: number; edgeBottom: number;
  full: number; cutPieces: number; tiles: number; buy: number; wasteMm2: number; tilesAreaMm2: number; jointsMm2: number; edgesMm2: number;
  adhesiveKg: number; groutKg: number;
}
/** Najuži komad koji se još smije rezati; uži se zamjenjuje širim rubom ili drugačijim rasporedom. */
export const isSliver = (cut: number) => cut > 0 && cut < 50;

const axis = (room: number, tile: number, joint: number, edge: number) => {
  const use = room - 2 * edge;
  const n = Math.max(0, Math.floor((use + joint) / (tile + joint)));
  const left = n ? use - (n * tile + (n - 1) * joint) - joint : use;
  const cut = Math.max(0, Math.min(tile, left));
  const covered = n * tile + cut, pieces = n + (cut ? 1 : 0);
  return { n, cut, covered, pieces, joints: Math.max(0, pieces - 1) * joint, rest: room - edge - covered - Math.max(0, pieces - 1) * joint };
};

export function calculate(i: JobInput): JobResult {
  for (const [k, v] of Object.entries(i)) if (!Number.isInteger(v) || v < 0) throw new RangeError(k);
  if (!i.tileW || !i.tileD || i.roomW <= 2 * i.edge || i.roomD <= 2 * i.edge) throw new RangeError('size');
  const x = axis(i.roomW, i.tileW, i.joint, i.edge), y = axis(i.roomD, i.tileD, i.joint, i.edge);
  const full = x.n * y.n;
  const right = x.cut ? y.n : 0, bottom = y.cut ? x.n : 0, corner = x.cut && y.cut ? 1 : 0;
  // iz jedne pločice može izaći više jednakih traka
  const perR = x.cut ? Math.floor(i.tileW / x.cut) : 1, perB = y.cut ? Math.floor(i.tileD / y.cut) : 1;
  const tR = Math.ceil(right / perR), tB = Math.ceil(bottom / perB);
  // kutni komad izlazi iz neiskorištene trake, ako je ostala
  const spare = tR * perR > right || tB * perB > bottom;
  const tiles = full + tR + tB + (corner && !spare ? 1 : 0);
  const area = i.roomW * i.roomD, covered = x.covered * y.covered;
  const spanX = x.covered + x.joints, spanY = y.covered + y.joints;
  return {
    areaMm2: area, cols: x.pieces, rows: y.pieces, cutW: x.cut, cutD: y.cut, edgeRight: x.rest, edgeBottom: y.rest,
    full, cutPieces: right + bottom + corner, tiles, buy: Math.ceil(tiles * (100 + i.reservePct) / 100),
    tilesAreaMm2: covered, jointsMm2: spanX * spanY - covered, edgesMm2: area - spanX * spanY,
    wasteMm2: tiles * i.tileW * i.tileD - covered,
    adhesiveKg: covered / 1e6 * i.bed * 1.25,
    groutKg: (spanX * spanY - covered) * i.thick / 1e6 * 1.6,
  };
}
