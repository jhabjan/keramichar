import * as THREE from 'three';
import { TILE } from './layout.ts';

type P = [number, number];
/** Razbijena pločica: prva točka udarca i svi kasniji udarci (komad, x, z, sjeme, snaga), pa se isti lom može ponoviti iz spremljene igre. */
export interface Broken { x: number; z: number; seed: number; turn?: number; more?: number[]; hx?: number; hz?: number }
const MOST = 150, CRUMBS = 1600; export const SMALLEST = 0.00016; const H = TILE.size / 2;
const random = (seed: number) => { let s = Math.floor(seed * 1e6) + 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
const area2 = (p: P[]) => p.reduce((t, a, i) => { const b = p[(i + 1) % p.length]; return t + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
export const inPoly = (poly: number[][], x: number, z: number) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i][1] > z) !== (poly[j][1] > z) && x < (poly[j][0] - poly[i][0]) * (z - poly[i][1]) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c; return c; };
/** Samo komadi, bez sitnog krša. */
export const pieces = (g: THREE.Group) => g.children.filter(m => m.userData.poly) as THREE.Mesh[];

const piece = (g: THREE.Group, poly: P[], id: number) => {
  const cx = poly.reduce((t, p) => t + p[0], 0) / poly.length, cz = poly.reduce((t, p) => t + p[1], 0) / poly.length, { mats, turn } = g.userData as { mats: THREE.Material[]; turn: number };
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(p => new THREE.Vector2(p[0] - cx, -(p[1] - cz)))), { depth: TILE.thick, bevelEnabled: false }); geo.rotateX(-Math.PI / 2); geo.translate(0, -TILE.thick / 2, 0);
  const p = geo.attributes.position, uv = geo.attributes.uv, c = Math.cos(turn), s = Math.sin(turn); for (let k = 0; k < p.count; k++) { const x = p.getX(k) + cx, z = p.getZ(k) + cz; uv.setXY(k, (c * x - s * z) / TILE.size + 0.5, (s * x + c * z) / TILE.size + 0.5); }
  const m = new THREE.Mesh(geo, mats); Object.assign(m.userData, { poly, c: [cx, cz], id, area: Math.abs(area2(poly)) }); m.castShadow = m.receiveShadow = true; g.add(m); return m;
};

const crumbs = (g: THREE.Group, x: number, z: number, n: number, r: number, rnd: () => number) => {
  const { hx: X, hz: Z } = g.userData as { hx: number; hz: number };
  let c = g.userData.crumbs as THREE.InstancedMesh | undefined; if (!c) { c = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshStandardMaterial({ color: 0xcfc5b4, roughness: 0.9, flatShading: true }), CRUMBS); c.count = 0; c.castShadow = c.receiveShadow = true; c.frustumCulled = false; g.userData.crumbs = c; g.add(c); }
  const o = new THREE.Object3D(); for (let i = 0; i < n && c.count < CRUMBS; i++) { const a = rnd() * 6.283, d = r * (0.15 + 1.1 * rnd() ** 1.7), q = 0.0009 + 0.0036 * rnd() ** 2.6; o.position.set(THREE.MathUtils.clamp(x + Math.cos(a) * d, -X, X), TILE.thick / 2 + q * 0.5, THREE.MathUtils.clamp(z + Math.sin(a) * d, -Z, Z)); o.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6); o.scale.set(q * 1.4, q * 0.8, q); o.updateMatrix(); c.setMatrixAt(c.count++, o.matrix); } c.instanceMatrix.needsUpdate = true;
};

/** Komad na mjestu udarca, ili najbliži do dva centimetra. */
export const pieceAt = (g: THREE.Group, x: number, z: number): THREE.Mesh | null => { let best: THREE.Mesh | null = null, d0 = 0.02; for (const m of pieces(g)) { const { poly, c } = m.userData as { poly: P[]; c: P }; if (inPoly(poly, x, z)) return m; const d = Math.min(Math.hypot(c[0] - x, c[1] - z), ...poly.map(p => Math.hypot(p[0] - x, p[1] - z))); if (d < d0) { d0 = d; best = m; } } return best; };

/** Pukne pogođeni komad. Vraća nove komade, ili prazno kad je već presitan. */
export function split(g: THREE.Group, m: THREE.Mesh, x: number, z: number, seed: number, power: number): THREE.Mesh[] {
  const { c, area } = m.userData as { c: P; area: number }; let poly = m.userData.poly as P[]; const rnd = random(seed), live = pieces(g).length;
  if (area < SMALLEST || live >= MOST) { /* premalen da bi puknuo: smrvi se */ g.remove(m); m.geometry.dispose(); crumbs(g, m.position.x, m.position.z, Math.round(12 + 16 * Math.min(1, area / SMALLEST)), 0.006 + Math.sqrt(area), rnd); return []; } if (area2(poly) < 0) poly = [...poly].reverse();
  if (!inPoly(poly, x, z)) { [x, z] = c; if (!inPoly(poly, x, z)) return []; }
  const n = Math.min(2 + Math.round(power * 3 * Math.min(1, area / 0.008)), MOST - live + 1), a0 = rnd() * 6.283;
  const rays = Array.from({ length: Math.max(2, n) }, (_, i, ) => { const N = Math.max(2, n), a = a0 + (i + rnd() * 0.45) / N * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a); let t = 9, e = -1;
    for (let k = 0; k < poly.length; k++) { const p = poly[k], q = poly[(k + 1) % poly.length], ex = q[0] - p[0], ez = q[1] - p[1], D = dx * ez - dz * ex; if (Math.abs(D) < 1e-12) continue; const u = ((p[0] - x) * ez - (p[1] - z) * ex) / D, v = ((p[0] - x) * dz - (p[1] - z) * dx) / D; if (u > 1e-6 && v >= 0 && v <= 1 && u < t) { t = u; e = k; } }
    const pts: P[] = []; for (let k = 1; k < 4; k++) { const f = k / 4, w = (rnd() - 0.5) * 0.16 * t / Math.max(1, N / 3), q: P = [x + dx * t * f - dz * w, z + dz * t * f + dx * w]; pts.push(inPoly(poly, q[0], q[1]) ? q : [x + dx * t * f, z + dz * t * f]); }
    return { e, hit: [x + dx * t, z + dz * t] as P, pts }; });
  if (rays.some(r => r.e < 0)) return []; const out: THREE.Mesh[] = []; m.updateMatrix(); g.remove(m); m.geometry.dispose();
  rays.forEach((A, i) => {
    const B = rays[(i + 1) % rays.length], mid: P[] = [], L = poly.length, from = (h: P) => Math.hypot(h[0] - poly[A.e][0], h[1] - poly[A.e][1]);
    if (A.e !== B.e || from(B.hit) < from(A.hit)) for (let k = (A.e + 1) % L, s = 0; s < L; s++, k = (k + 1) % L) { mid.push(poly[k]); if (k === B.e) break; }
    const q: P[] = [[x, z], ...A.pts, A.hit, ...mid, B.hit, ...[...B.pts].reverse()], id = g.userData.next++; if (Math.abs(area2(q)) < 0.00002) return;
    const k = piece(g, q, id), [cx, cz] = k.userData.c as P, d = Math.hypot(cx - x, cz - z) || 1, light = Math.min(1, 0.0035 / Math.max(0.0008, k.userData.area)), push = 0.001 + (0.0035 + 0.0075 * light) * power * (0.35 + 0.65 * rnd()), tip = (0.07 + 0.2 * light) * power;
    k.position.set(cx - c[0], 0, cz - c[1]).applyMatrix4(m.matrix); k.position.x += (cx - x) / d * push; k.position.z += (cz - z) / d * push; k.position.y += (rnd() - 0.4) * 0.0016 + push * 0.22; k.quaternion.copy(m.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * tip, (rnd() - 0.5) * tip * 1.6, (rnd() - 0.5) * tip))); out.push(k);
  });
  crumbs(g, x, z, Math.round(10 + 34 * power), 0.012 + 0.06 * power, rnd); return out;
}

/** Razbije pločicu od točke udarca (lokalno, u metrima) na zrakaste komade sa zajedničkim nazubljenim rubovima, pa ponovi kasnije udarce. */
export function shatter(b: Broken, glaze: THREE.Material): THREE.Group {
  const rnd = random(b.seed), X = b.hx ?? H, Z = b.hz ?? H, x0 = THREE.MathUtils.clamp(b.x, -X + 0.03, X - 0.03), z0 = THREE.MathUtils.clamp(b.z, -Z + 0.03, Z - 0.03), n = 6 + Math.floor(rnd() * 3), g = new THREE.Group();
  Object.assign(g.userData, { b, hx: X, hz: Z, turn: b.turn ?? 0, next: n, mats: [glaze, new THREE.MeshStandardMaterial({ color: 0x9b8f80, roughness: 0.95 })] });
  const angles = Array.from({ length: n }, (_, i) => (i + rnd() * 0.62) / n * Math.PI * 2);
  const edge = (a: number) => { const c = Math.cos(a), d = Math.sin(a), t = Math.min(c > 0 ? (X - x0) / c : c < 0 ? (-X - x0) / c : 9, d > 0 ? (Z - z0) / d : d < 0 ? (-Z - z0) / d : 9); return [x0 + c * t, z0 + d * t, t] as const; };
  const rays = angles.map(a => { const [ex, ez, t] = edge(a), pts: P[] = [[x0, z0]]; const m = 5; for (let i = 1; i < m; i++) { const f = i / m, w = (rnd() - 0.5) * 0.05 * t * 1.6; pts.push([x0 + (ex - x0) * f - Math.sin(a) * w, z0 + (ez - z0) * f + Math.cos(a) * w]); } pts.push([ex, ez]); return pts; });
  const corners = [[X, Z], [-X, Z], [-X, -Z], [X, -Z]].map(([x, z]) => ({ x, z, a: (Math.atan2(z - z0, x - x0) + Math.PI * 2) % (Math.PI * 2) }));
  for (let i = 0; i < n; i++) {
    const a = angles[i], e = i + 1 < n ? angles[i + 1] : angles[0] + Math.PI * 2, A = rays[i], B = rays[(i + 1) % n];
    const mid = corners.map(c => ({ ...c, a: c.a < a ? c.a + Math.PI * 2 : c.a })).filter(c => c.a > a && c.a < e).sort((p, q) => p.a - q.a).map(c => [c.x, c.z] as P);
    const m = piece(g, [...A, ...mid, ...[...B].reverse().slice(0, -1)], i), [cx, cz] = m.userData.c as P, d = Math.hypot(cx - x0, cz - z0) || 1;
    m.position.set(cx + (cx - x0) / d * 0.0012, (rnd() - 0.6) * 0.0012, cz + (cz - z0) / d * 0.0012); m.rotation.set((rnd() - 0.5) * 0.014, (rnd() - 0.5) * 0.012, (rnd() - 0.5) * 0.014);
  }
  for (let i = 0; i + 4 < (b.more?.length ?? 0); i += 5) { const [id, x, z, seed, power] = b.more!.slice(i, i + 5), m = pieces(g).find(q => q.userData.id === id); if (m) split(g, m, x, z, seed, power); }
  return g;
}
