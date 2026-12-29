// Path tracer koji unaprijed računa neizravno svjetlo prostorije. Pokretanje: npm run bake
import { writeFileSync } from 'node:fs';
import { GROUND_L, OCCLUDERS, ROOM, SKY_L, SUN_DIR, SUN_E, SURFACES, WINDOW } from '../src/layout.ts';
import type { V3 } from '../src/layout.ts';

const SPP = Number(process.argv[2] ?? 700);
const BOUNCES = 5;
const EPS = 1e-4;

let seed = 1234567;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const inHole = (y: number, z: number) => y > WINDOW.y0 && y < WINDOW.y1 && z > WINDOW.z0 && z < WINDOW.z1;
const mid = (WINDOW.z0 + WINDOW.z1) / 2;
/** Prolazi li zraka od točke u prostoriji kroz cijelu debljinu prozora? */
const exits = (o: V3, d: V3) => {
  if (d[0] >= -1e-6) return false;
  const at = (x: number): [number, number] => { const t = (x - o[0]) / d[0]; return [o[1] + d[1] * t, o[2] + d[2] * t]; };
  const [y0, z0] = at(0), [y1, z1] = at(-WINDOW.depth), [, zf] = at(WINDOW.frameX);
  return inHole(y0, z0) && inHole(y1, z1) && Math.abs(zf - mid) > WINDOW.mullion / 2;
};

interface Hit { t: number; n: V3; albedo: V3 }
const faces = SURFACES.map(s => ({ axis: s.n.findIndex(c => c !== 0), pos: 0, s }));
for (const f of faces) f.pos = f.s.o[f.axis];

const boxHit = (o: V3, d: V3, tMax: number): Hit | null => {
  let best: Hit | null = null;
  for (const b of OCCLUDERS) {
    let near = -Infinity, far = Infinity, axis = 0;
    for (let a = 0; a < 3; a++) {
      const inv = 1 / d[a];
      let t0 = (b.min[a] - o[a]) * inv, t1 = (b.max[a] - o[a]) * inv;
      if (t0 > t1) [t0, t1] = [t1, t0];
      if (t0 > near) { near = t0; axis = a; }
      if (t1 < far) far = t1;
    }
    if (near < far && near > EPS && near < (best?.t ?? tMax)) {
      const n: V3 = [0, 0, 0]; n[axis] = d[axis] > 0 ? -1 : 1;
      best = { t: near, n, albedo: b.albedo };
    }
  }
  return best;
};
const roomHit = (o: V3, d: V3): Hit => {
  let best: Hit = { t: Infinity, n: [0, 1, 0], albedo: [0, 0, 0] };
  for (const f of faces) {
    const dn = d[f.axis] * f.s.n[f.axis];
    if (dn >= 0) continue;
    const t = (f.pos - o[f.axis]) / d[f.axis];
    if (t > EPS && t < best.t) best = { t, n: f.s.n, albedo: f.s.albedo };
  }
  return best;
};
const toSun: V3 = [-SUN_DIR[0], -SUN_DIR[1], -SUN_DIR[2]];
const sunVisible = (p: V3) => exits(p, toSun) && !boxHit(p, toSun, Infinity);

const cosineDir = (n: V3, u1: number, u2: number): V3 => {
  const r = Math.sqrt(u1), ph = 2 * Math.PI * u2;
  const a = r * Math.cos(ph), b = r * Math.sin(ph), c = Math.sqrt(1 - u1);
  if (n[0]) return [c * n[0], a, b];
  if (n[1]) return [a, c * n[1], b];
  return [a, b, c * n[2]];
};

/** Srednja ulazna radijancija iz jednog smjera, s odbijanjima. */
const trace = (o: V3, d: V3, out: V3) => {
  const thr: V3 = [1, 1, 1];
  for (let i = 0; i < BOUNCES; i++) {
    const room = roomHit(o, d);
    const hit = boxHit(o, d, room.t) ?? room;
    if (hit === room && exits(o, d)) {
      const L = d[1] > -0.05 ? SKY_L : GROUND_L;
      for (let k = 0; k < 3; k++) out[k] += thr[k] * L[k];
      return;
    }
    const p: V3 = [0, 1, 2].map(k => o[k] + d[k] * hit.t + hit.n[k] * EPS * 2) as V3;
    const cos = hit.n[0] * toSun[0] + hit.n[1] * toSun[1] + hit.n[2] * toSun[2];
    const lit = cos > 0 && sunVisible(p);
    for (let k = 0; k < 3; k++) {
      thr[k] *= hit.albedo[k];
      if (lit) out[k] += thr[k] * SUN_E[k] * cos / Math.PI;
    }
    d = cosineDir(hit.n, rnd(), rnd());
    o = p;
  }
};

const started = Date.now();
const chunks: Uint8Array[] = [];
for (const s of SURFACES) {
  const E = new Float32Array(s.w * s.h * 3);
  const side = Math.floor(Math.sqrt(SPP));
  for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) {
    const acc: V3 = [0, 0, 0];
    for (let a = 0; a < side; a++) for (let b = 0; b < side; b++) {
      const u = (i + rnd()) / s.w, v = (j + rnd()) / s.h;
      const p = [0, 1, 2].map(k => s.o[k] + s.U[k] * u + s.V[k] * v + s.n[k] * EPS * 2) as V3;
      if (OCCLUDERS.some(q => p.every((c, k) => c > q.min[k] && c < q.max[k]))) continue;
      trace(p, cosineDir(s.n, (a + rnd()) / side, (b + rnd()) / side), acc);
    }
    for (let k = 0; k < 3; k++) E[(j * s.w + i) * 3 + k] = acc[k] * Math.PI / (side * side);
  }
  // blago zaglađivanje šuma
  const half = new Float16Array(s.w * s.h * 4);
  const K = [1, 4, 6, 4, 1];
  for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) {
    for (let k = 0; k < 3; k++) {
      let sum = 0, wsum = 0;
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
        const ii = Math.min(s.w - 1, Math.max(0, i + x)), jj = Math.min(s.h - 1, Math.max(0, j + y));
        const wt = K[x + 2] * K[y + 2];
        sum += wt * E[(jj * s.w + ii) * 3 + k]; wsum += wt;
      }
      half[(j * s.w + i) * 4 + k] = sum / wsum;
    }
    half[(j * s.w + i) * 4 + 3] = 1;
  }
  chunks.push(new Uint8Array(half.buffer));
  const mean = E.reduce((a, b) => a + b, 0) / E.length;
  console.log(`${s.name.padEnd(8)} ${s.w}x${s.h}  prosjek ${mean.toFixed(3)}  ${((Date.now() - started) / 1000).toFixed(0)} s`);
}
writeFileSync(new URL('../public/light.bin', import.meta.url), Buffer.concat(chunks));
console.log('Spremljeno: public/light.bin, soba', ROOM.w, 'x', ROOM.d, 'm');
