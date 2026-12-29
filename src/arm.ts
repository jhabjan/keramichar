import * as THREE from 'three';
import { inside } from './solid.ts';

// Prosječan muškarac, od zgloba do zgloba: nadlaktica 28,2 cm i podlaktica 26,9 cm uz visinu 174 cm (de Leva 1996).
// Opsezi po ANSUR II: nadlaktica 35,8 cm, podlaktica 31 cm, zapešće 17,6 cm, širina preko ramena 51 cm.
export const UPPER = 0.28, FORE = 0.267, REACH = UPPER + FORE - 0.01;
const WRIST = new THREE.Vector3(0.004, 0.028, 0.108), RINGS = 96, SIDES = 32;

export interface Held { root: THREE.Object3D; glove: THREE.Object3D; base: THREE.Quaternion; /** koliko se šaka smije okrenuti oko drške */ range: [number, number]; turn: number; /** šaka čvrsto stišće i okreće predmet, pa se ne prilagođava */ lock?: boolean; /** zapešće u prostoru rukavice, kad nije uobičajeno */ wrist?: THREE.Vector3; /** koliko šaka smije leći ukoso na dršku, u radijanima */ slack?: number }

/** Ruka stalne duljine: rame, lakat i zapešće. Kad ne doseže, naginje se trup, a kosti se nikad ne rastežu. */
export class Arm {
  readonly mesh: THREE.Mesh;
  readonly wrist = new THREE.Vector3(); readonly elbow = new THREE.Vector3(); readonly shoulder = new THREE.Vector3();
  private pos: THREE.BufferAttribute;
  private x = new THREE.Vector3(); private y = new THREE.Vector3(); private z = new THREE.Vector3(); private d = new THREE.Vector3(); private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion();
  /** Kutovi zapešća prema podlaktici: gore-dolje i u stranu (rad). */
  flex = 0; dev = 0; /** rad gleterom po podu: lakat ne ide iznad ramena */ private floor = 0;
  private inner = new THREE.Vector3(); private bend = 0; private swivel = 0; private t = new THREE.Vector3(); private e = new THREE.Vector3(); private pole = new THREE.Vector3();
  private gx = new THREE.Vector3(); private gy = new THREE.Vector3(); private gz = new THREE.Vector3(); private spin = 0; private side = 0; private fresh = true;
  /** Smjer podlaktice u tlocrtu i koliko je položena; po njemu se ravna alat, da zapešće ostane prirodno. */
  yaw = 0; flat = 0; palm() { return Math.atan2(this.gz.x, this.gz.z); }
  /**
   * Koliko je položaj neprirodan kad je lakat zakrenut za `f`: ruka u zidu ili predmetu, zapešće preko granice zgloba, lakat daleko od opuštenog.
   * Zapešće se savija oko 65° gore-dolje, 22° prema palcu i 33° prema malom prstu.
   */
  private strain(d: THREE.Vector3, a: number, hgt: number, f: number) {
    const { t, e, pole, shoulder: S, wrist: W } = this; e.copy(S).addScaledVector(d, a).addScaledVector(t.copy(pole).applyAxisAngle(d, f), hgt); t.subVectors(e, W).normalize();
    const dev = Math.asin(THREE.MathUtils.clamp(t.dot(this.gx), -1, 1)), flex = Math.atan2(-t.dot(this.gy), t.dot(this.gz)), over = Math.max(0, Math.abs(flex) - 1.1) + 2.6 * (Math.max(0, dev - 0.36) + Math.max(0, -dev - 0.55));
    let c = 2 * inside(e, 0.056); for (const k of [0.3, 0.6, 0.85]) c += inside(t.lerpVectors(e, W, k), 0.046); c += inside(t.lerpVectors(S, e, 0.3), 0.074) + inside(t.lerpVectors(S, e, 0.6), 0.076);
    return 14 * c + over + (this.floor ? 9 * Math.max(0, e.y - S.y + this.floor) : 0) + 0.09 * (flex * flex + 1.8 * dev * dev) + 0.05 * f * f;
  }

  constructor(mat: THREE.Material) {
    const n = (RINGS + 1) * (SIDES + 1), geo = new THREE.BufferGeometry(), uv = new Float32Array(n * 2), idx: number[] = [];
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j <= SIDES; j++) {
      const k = i * (SIDES + 1) + j; uv[k * 2] = j / SIDES * 0.3; uv[k * 2 + 1] = i / RINGS * (UPPER + FORE + 0.13);
      if (i < RINGS && j < SIDES) idx.push(k, k + 1, k + SIDES + 1, k + 1, k + SIDES + 2, k + SIDES + 1);
    }
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.pos.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
  }

  /** Nakon promjene alata ili skoka kamere kreni ispočetka. */
  reset() { this.fresh = true; }

  /** `shoulder` je položaj ramena, `right` desna strana tijela. */
  solve(h: Held, shoulder: THREE.Vector3, right: THREE.Vector3, dt: number) {
    const { x, y, z, d, q, wrist, elbow } = this;
    // 1. šaka se oko drške okreće prema podlaktici, u granicama zgloba
    h.glove.quaternion.copy(h.base); h.root.updateMatrixWorld(true); h.glove.matrixWorld.extractBasis(x, y, z);
    h.glove.getWorldPosition(wrist); if (this.fresh) d.copy(shoulder).addScaledVector(right, 0.1).sub(wrist); else d.subVectors(elbow, this.t.copy(z).multiplyScalar(0.1).add(wrist)); d.normalize(); // šaka se oko drške ravna prema podlaktici
    const want = THREE.MathUtils.clamp(Math.atan2(-d.dot(y), d.dot(z)), h.range[0], h.range[1]);
    if (!h.lock) h.turn += (want - h.turn) * (1 - Math.exp(-dt * 12));
    const side = h.wrist ? 0 : THREE.MathUtils.clamp(d.dot(x) * 0.8, -(h.slack ?? 0.34), h.slack ?? 0.34); if (h.wrist) this.side = 0; /* dlan leži na boci i ne naginje se */ this.side += (side - this.side) * (1 - Math.exp(-dt * 10));
    h.glove.quaternion.copy(h.base).multiply(q.setFromAxisAngle(x.set(1, 0, 0), h.turn)).multiply(this.q2.setFromAxisAngle(y.set(0, 1, 0), this.side));
    h.root.updateMatrixWorld(true); h.glove.localToWorld(wrist.copy(h.wrist ?? WRIST));
    this.floor = h.slack === undefined ? 0 : h.range[0] > 0 ? 0.15 : 0.06;
    // 2. lakat iz kosinusnog poučka
    d.copy(wrist).sub(shoulder); let len = d.length(); this.shoulder.copy(shoulder);
    if (len > REACH) { this.shoulder.copy(wrist).addScaledVector(d, -REACH / len); len = REACH; }
    else if (len < 0.175) { this.shoulder.copy(wrist).addScaledVector(d, -0.175 / Math.max(len, 1e-3)); len = 0.175; } // lakat se ne može saviti do kraja
    d.copy(wrist).sub(this.shoulder).normalize();
    const a = (UPPER * UPPER + len * len - FORE * FORE) / (2 * len), hgt = Math.sqrt(Math.max(0, UPPER * UPPER - a * a));
    const pole = x.copy(right).multiplyScalar(1).add(y.set(0, -0.35, 0)); pole.addScaledVector(d, -pole.dot(d)).normalize();
    // lakat se zakrene oko osi rame–zapešće tamo gdje ima mjesta
    this.pole.copy(pole); h.glove.matrixWorld.extractBasis(this.gx, this.gy, this.gz); this.gx.normalize(); this.gy.normalize(); this.gz.normalize();
    const cost = (f: number) => this.strain(d, a, hgt, f) + 0.05 * Math.abs(f - this.swivel); let best = this.swivel, low = cost(best); for (let i = -8; i <= 8; i++) { const f = i * 0.26, c = cost(f); if (c < low) { low = c; best = f; } }
    for (const q2 of [0.13, 0.065]) for (const s of [1, -1]) { const f = best + s * q2, c = cost(f); if (c < low) { low = c; best = f; } }
    // lakat ima masu: kreće, ubrzava i staje postupno
    if (this.fresh) { this.swivel = best; this.spin = 0; this.fresh = false; } else { const n = Math.max(1, Math.ceil(dt / 0.008)), q3 = dt / n; for (let i = 0; i < n; i++) { this.spin += THREE.MathUtils.clamp((best - this.swivel) * 100 - this.spin * 20, -45, 45) * q3; this.spin = THREE.MathUtils.clamp(this.spin, -5, 5); this.swivel += this.spin * q3; } }
    pole.applyAxisAngle(d, this.swivel); elbow.copy(this.shoulder).addScaledVector(d, a).addScaledVector(pole, hgt);
    { const f = this.t.copy(elbow).sub(wrist).normalize(); this.yaw = Math.atan2(f.x, f.z); this.flat = Math.hypot(f.x, f.z); this.dev = Math.asin(THREE.MathUtils.clamp(f.dot(this.gx), -1, 1)); this.flex = Math.atan2(-f.dot(this.gy), f.dot(this.gz)); }
    this.bend = 1 - THREE.MathUtils.clamp((len - 0.3) / (REACH - 0.3), 0, 1);
    this.inner.copy(pole).negate();
  }

  /** Presjek ruke od zapešća do prsa: mjesto, polumjer s unutarnje strane, izvana i sa strane. Pregib je tanji od mišića ispod i iznad njega, zato je lakat samo jedan. */
  private profile(s: number, out: number[]) {
    const b = this.bend, F = FORE, U = UPPER, T = F + U;
    const K = [[-0.05, 0.034, 0.034, 0.0345], [0, 0.0335, 0.0335, 0.0345], [F * 0.28, 0.036, 0.037, 0.0405], [F * 0.66, 0.047, 0.0445, 0.054], [F * 0.86, 0.0455, 0.042, 0.051], [F, 0.039, 0.0465, 0.0445],
      [F + U * 0.17, 0.044, 0.048, 0.0445], [F + U * 0.47, 0.0615 + 0.013 * b, 0.057, 0.05], [F + U * 0.66, 0.057 + 0.004 * b, 0.0605, 0.052], [F + U * 0.83, 0.0535, 0.0565, 0.058], [T, 0.06, 0.067, 0.0685], [T + 0.06, 0.066, 0.071, 0.071], [T + 0.12, 0.062, 0.065, 0.066], [T + 0.2, 0.05, 0.05, 0.05]];
    let i = 1; while (i < K.length - 3 && s > K[i + 1][0]) i++; const [p, q, r, w] = [K[i - 1], K[i], K[i + 1], K[i + 2]], h = r[0] - q[0], t = THREE.MathUtils.clamp((s - q[0]) / h, 0, 1);
    for (let c = 1; c < 4; c++) { const m0 = (r[c] - p[c]) / (r[0] - p[0]) * h, m1 = (w[c] - q[c]) / (w[0] - q[0]) * h, t2 = t * t, t3 = t2 * t; out[c - 1] = (2 * t3 - 3 * t2 + 1) * q[c] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * r[c] + (t3 - t2) * m1; }
  }

  /** Rukav je jedna mreža od manšete do prsa. `chest` je točka u trupu; bez nje ruka završava zaobljenim ramenom. */
  skin(chest: THREE.Vector3 | null) {
    const { wrist: W, elbow: E, shoulder: S, bend, inner } = this, c = this.pos.array as Float32Array, R = 0.052, Q = 0.06;
    const P = new THREE.Vector3(), T = new THREE.Vector3(), prevT = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), a1 = new THREE.Vector3(), a2 = new THREE.Vector3(), b1 = new THREE.Vector3(), b2 = new THREE.Vector3(), q = new THREE.Quaternion();
    const we = E.clone().sub(W).normalize(), es = S.clone().sub(E).normalize(), start = 0.003, tip = FORE + UPPER, sc = chest ? chest.clone().sub(S) : es.clone(), root = chest ? Math.max(0.03, sc.length()) : 0.058, total = tip + root; sc.normalize();
    const q2 = chest ? Math.min(Q, root * 0.8) : 0; a1.copy(E).addScaledVector(we, -R); a2.copy(E).addScaledVector(es, R); b1.copy(S).addScaledVector(es, -q2); b2.copy(S).addScaledVector(sc, q2);
    N.copy(inner).addScaledVector(we, -inner.dot(we)); if (N.lengthSq() < 1e-6) N.set(0, 1, 0).addScaledVector(we, -we.y); N.normalize(); prevT.copy(we); const r3 = [0, 0, 0];
    const curve = (A: THREE.Vector3, M: THREE.Vector3, D: THREE.Vector3, u0: THREE.Vector3, u1: THREE.Vector3, t: number) => { const u = 1 - t; P.set(0, 0, 0).addScaledVector(A, u * u).addScaledVector(M, 2 * u * t).addScaledVector(D, t * t); T.copy(u0).multiplyScalar(u).addScaledVector(u1, t); if (T.lengthSq() < 1e-4) T.copy(u1); T.normalize(); };
    for (let i = 0; i <= RINGS; i++) {
      const s = start + (total - start) * i / RINGS;
      if (s < FORE - R) { P.copy(W).addScaledVector(we, s); T.copy(we); } else if (s < FORE + R) curve(a1, E, a2, we, es, (s - FORE + R) / (2 * R)); else if (s < tip - q2 || !chest) { P.copy(E).addScaledVector(es, s - FORE); T.copy(es); } else if (s < tip + q2) curve(b1, S, b2, es, sc, (s - tip + q2) / (2 * q2)); else { P.copy(S).addScaledVector(sc, s - tip); T.copy(sc); }
      N.applyQuaternion(q.setFromUnitVectors(prevT, T)); N.addScaledVector(T, -N.dot(T)).normalize(); prevT.copy(T); B.crossVectors(T, N);
      this.profile(s, r3); const near = Math.exp(-(((s - FORE) / 0.045) ** 2)), pit = chest ? Math.exp(-(((s - tip) / 0.06) ** 2)) : 0, cuff = s < 0.012 ? 0.0024 : 0, cap = !chest && s > tip ? Math.sqrt(Math.max(0, 1 - ((s - tip) / 0.058) ** 2)) : 1;
      for (let j = 0; j <= SIDES; j++) {
        const g = j / SIDES * Math.PI * 2, co = Math.cos(g), si = Math.sin(g), c2 = co * co;
        // nabori: zategnuto preko mišića, nabrano u pregibu lakta, ispod pazuha i iznad manšete
        const gather = 0.0026 * Math.exp(-Math.max(0, s) * 13) * Math.sin(s * 118 + 2.1 * Math.sin(g + 0.4)) * (s > 0.012 ? 1 : 0);
        const crease = near * Math.max(0, co) * (0.25 + bend) * 0.0046 * Math.sin(s * 150 + 1.3 * si), pull = 0.0017 * Math.sin(s * 74 + g * 2 + 1.4 * Math.sin(g)) * (0.3 + near + pit);
        const r = ((co > 0 ? r3[0] : r3[1]) * c2 + r3[2] * si * si + cuff + gather + crease + pull) * cap, o = (i * (SIDES + 1) + j) * 3;
        c[o] = P.x + (N.x * co + B.x * si) * r; c[o + 1] = P.y + (N.y * co + B.y * si) * r; c[o + 2] = P.z + (N.z * co + B.z * si) * r;
      }
    }
    this.pos.needsUpdate = true; this.mesh.geometry.computeVertexNormals();
    // spoji normale na šavu cijevi
    const nn = this.mesh.geometry.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i <= RINGS; i++) { const p = i * (SIDES + 1), l = p + SIDES; a1.fromBufferAttribute(nn, p).add(a2.fromBufferAttribute(nn, l)).normalize(); nn.setXYZ(p, a1.x, a1.y, a1.z); nn.setXYZ(l, a1.x, a1.y, a1.z); }
  }
}
