import type { TilePose } from './adhesive.ts';
import { CELLS, LAID, PIECE, TILE, cellD, cellW, colOf, rowOf, tileCenter } from './layout.ts';

const TOP = TILE.bed + TILE.thick;
type P2 = [number, number];
/** Kutevi pločice u njezinim osima, istim redom kao četvrtine u `Adhesive`. */
const corners = (): P2[] => { const { hx, hz } = PIECE; return [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]; };
/** Preklop manji od ovoga je samo dodir rubova. */
const TOUCH = 0.0004;

/** Dio mnogokuta za koji je a·x + b·z <= c. */
const cut = (poly: P2[], a: number, b: number, c: number): P2[] => {
  const out: P2[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], dp = a * p[0] + b * p[1] - c, dq = a * q[0] + b * q[1] - c;
    if (dp <= 0) out.push(p); if (dp < 0 !== dq < 0 && dp !== dq) { const t = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return out;
};

/** Točke na kojima pločica leži na gotovim susjedima, u njezinim osima. Prazno znači da nije ni na jednoj. */
export const ledge = (p: TilePose): P2[] => {
  const c = Math.cos(p.rot), s = Math.sin(p.rot), pts: P2[] = [];
  for (let i = 0; i < CELLS; i++) {
    if (!LAID[i]) continue; const col = colOf(i), row = rowOf(i), [cx, cz] = tileCenter(col, row), hx = cellW(col) / 2 - TOUCH, hz = cellD(row) / 2 - TOUCH; if (Math.hypot(cx - p.x, cz - p.z) > TILE.size * 1.45) continue;
    let poly: P2[] = corners().map(([x, z]) => [p.x + c * x + s * z, p.z - s * x + c * z] as P2); poly = [poly[0], poly[1], poly[3], poly[2]];
    for (const [a, b, d] of [[1, 0, cx + hx], [-1, 0, hx - cx], [0, 1, cz + hz], [0, -1, hz - cz]]) poly = cut(poly, a, b, d);
    if (poly.length > 2) for (const [x, z] of poly) pts.push([c * (x - p.x) - s * (z - p.z), s * (x - p.x) + c * (z - p.z)]);
  }
  return pts;
};

/**
 * Položaj u kojem se kruta pločica umiri na tri uporišta, a nijedna točka ne tone u podlogu.
 * `soft` su visine ljepila ili poda pod četiri kuta. Vraća false ako pločica nije ni na jednom susjedu.
 */
export const bridge = (p: TilePose, soft: number[]): boolean => {
  const hard = ledge(p); if (!hard.length) return false;
  const pts = [...hard.map(([x, z]) => [x, z, TOP]), ...corners().map(([x, z], i) => [x, z, soft[i]])]; let y = Infinity;
  // među svim nagibima preko tri točke koji nigdje ne tonu, pločica se umiri u onom s najnižim težištem
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) for (let k = j + 1; k < pts.length; k++) {
    const [A, B, C] = [pts[i], pts[j], pts[k]], ux = B[0] - A[0], uz = B[1] - A[1], vx = C[0] - A[0], vz = C[1] - A[1], det = ux * vz - uz * vx; if (Math.abs(det) < 1e-7) continue;
    const du = B[2] - A[2], dv = C[2] - A[2], ax = (du * vz - dv * uz) / det, az = (dv * ux - du * vx) / det, h = A[2] - ax * A[0] - az * A[1]; if (h >= y || pts.some(q => q[2] - h - ax * q[0] - az * q[1] > 1e-7)) continue;
    y = h; p.ax = ax; p.az = az;
  }
  p.y = y; return true;
};
