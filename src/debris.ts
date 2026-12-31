import * as THREE from 'three';
import { PROPS, ROOM } from './layout.ts';
import { Mud } from './fish.ts';

export type P2 = [number, number];
/** Izgled ploče: lice, jezgra (rubovi loma) i, po želji, slika na licu u mjeri cijele stijenke. */
export interface Look { skin: THREE.Material; core: THREE.Material; face?: { mat: THREE.Material; w: number; h: number } }
export interface Bit { /** u ruci je */ held?: boolean; mud?: Mud; o: THREE.Object3D; hx: number; hy: number; hz: number; v: THREE.Vector3; w: THREE.Vector3; lift: number; still: number; poly?: P2[]; at?: P2; depth: number; look?: Look; squash: number; /** koliko dugo već dira podlogu otkad ga je nešto gurnulo */ calm?: number; /** gdje je bio kad se zadnji put stvarno pomaknuo */ mark?: { p: THREE.Vector3; q: THREE.Quaternion } }
const MOST = 170, MAXC = 1400, TINY = 2.4e-5, size = (p: P2[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;

/** Konveksni lom: mnogokut se redom lomi po slučajnim crtama, gušće oko mjesta udarca. */
export const crack = (start: P2[], n: number, hit: P2, rnd: () => number): P2[][] => {
  const out: P2[][] = [start], span = Math.sqrt(size(start));
  for (let guard = 0; out.length < n && guard < 60; guard++) {
    out.sort((a, b) => size(b) - size(a)); const p = out[0], cx = p.reduce((s, q) => s + q[0], 0) / p.length, cy = p.reduce((s, q) => s + q[1], 0) / p.length, j = Math.min(0.02, span * 0.2);
    const ox = cx + (hit[0] - cx) * 0.25 + (rnd() - 0.5) * j, oy = cy + (hit[1] - cy) * 0.25 + (rnd() - 0.5) * j, a = rnd() * Math.PI, nx = Math.cos(a), ny = Math.sin(a), A: P2[] = [], B: P2[] = [];
    for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length], s = (q[0] - ox) * nx + (q[1] - oy) * ny, u = (r[0] - ox) * nx + (r[1] - oy) * ny; (s >= 0 ? A : B).push(q); if (s >= 0 !== u >= 0) { const f = s / (s - u), m: P2 = [q[0] + (r[0] - q[0]) * f, q[1] + (r[1] - q[1]) * f]; A.push(m); B.push(m); } }
    if (A.length > 2 && B.length > 2 && size(A) > 4e-6 && size(B) > 4e-6) out.splice(0, 1, A, B);
  }
  return out;
};
export const rect = (w: number, h: number): P2[] => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];

/** Krhotine kao kruta tijela. Svaki udarac pogođeni komad lomi na manje, a najsitniji se raspadne u mrvice. */
export class Debris {
  readonly group = new THREE.Group(); private bits: Bit[] = []; private count = 0;
  /** Visina podloge na točki. */
  ground: (x: number, z: number) => number = () => 0;
  /** Debljina svježeg ljepila na točki; u njemu komadi tonu i zamažu se. */
  soft: (x: number, z: number) => number = () => 0; clay: THREE.Material | null = null;
  private dust: THREE.InstancedMesh; private dp = new Float32Array(MAXC * 3); private dv = new Float32Array(MAXC * 3); private dr = new Float32Array(MAXC); private live = new Uint8Array(MAXC); private dn = 0; private moving = false;
  private m = new THREE.Matrix4(); private e = new THREE.Euler(); private s = new THREE.Vector3(); private c = new THREE.Color();
  constructor() {
    this.dust = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshStandardMaterial({ roughness: 0.75, flatShading: true }), MAXC); this.dust.count = 0; this.dust.castShadow = this.dust.receiveShadow = true; this.dust.frustumCulled = false; this.dust.setColorAt(0, this.c); this.group.add(this.dust);
  }
  get any() { return this.bits.length + this.dn > 0; }
  get left() { return { komada: this.bits.length, mrvica: this.dn }; }
  clear() { for (const b of this.bits) { b.o.traverse(o => (o as THREE.Mesh).geometry?.dispose()); b.o.removeFromParent(); } this.bits = []; this.count = this.dn = this.dust.count = 0; }

  /** Najstariji predmeti nestanu kad ih je previše. */
  trim(n: number) { while (this.bits.length > n) { const b = this.bits.shift()!; b.o.traverse(o => (o as THREE.Mesh).geometry?.dispose()); b.o.removeFromParent(); } }
  /** Gdje leže komadi, po tri točke uzduž svakoga. */
  spots() { return this.bits.flatMap(b => { const u = this.n.set(b.hx - 0.008, 0, 0).applyQuaternion(b.o.quaternion), { x, z } = b.o.position; return [[x, z], [x + u.x, z + u.z], [x - u.x, z - u.z]]; }); }
  /** Položaj komada za spremanje, ili prazno ako ga više nema. */
  pose(o: THREE.Object3D) { return this.bits.some(b => b.o === o) ? [...o.position.toArray(), ...o.quaternion.toArray()].map(v => +v.toFixed(4)) : []; }
  /** Podloga ili kanta se pomaknula: komadi do `d` od točke ponovno padaju. */
  wake(x: number, z: number, d: number) { for (const b of this.bits) if (Math.hypot(b.o.position.x - x, b.o.position.z - z) < d) b.still = b.calm = 0; }
  /** Makni komade za koje vrijedi `f`. */
  drop(f: (x: number, z: number) => boolean) { this.bits = this.bits.filter(b => { if (!f(b.o.position.x, b.o.position.z)) return true; b.o.traverse(o => (o as THREE.Mesh).geometry?.dispose()); b.o.removeFromParent(); return false; }); }
  /** Dodaj gotov predmet s poluosima `half`. */
  add(o: THREE.Object3D, half: [number, number, number], v: THREE.Vector3, w: THREE.Vector3, more: Partial<Bit> = {}) {
    o.traverse(c => { if ((c as THREE.Mesh).isMesh) c.castShadow = c.receiveShadow = true; }); this.group.add(o);
    const b: Bit = { o, hx: half[0], hy: half[1], hz: half[2], v, w, lift: this.count++ % 24 * 0.00035, still: 0, depth: 0, squash: 0, ...more }; this.bits.push(b); return b;
  }
  /** Ploča zadanog obrisa; `at` je njezino središte na izvornoj stijenci. Vraća predmet i poluosi. */
  plate(poly: P2[], depth: number, look: Look) {
    const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), at: P2 = [(x0 + x1) / 2, (y0 + y1) / 2], own = poly.map(p => [p[0] - at[0], p[1] - at[1]] as P2);
    const shape = new THREE.Shape(own.map(p => new THREE.Vector2(...p))), o = new THREE.Group(), geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }); geo.translate(0, 0, -depth / 2); o.add(new THREE.Mesh(geo, [look.skin, look.core]));
    return { o, own, at, half: [(x1 - x0) / 2, (y1 - y0) / 2, depth / 2] as [number, number, number] };
  }
  /** Lice sa slikom, npr. prednja strana radija. */
  private print(o: THREE.Object3D, own: P2[], at: P2, depth: number, look: Look) { if (!look.face) return; const f = new THREE.ShapeGeometry(new THREE.Shape(own.map(p => new THREE.Vector2(...p)))), p = f.attributes.position, uv = f.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + at[0]) / look.face.w + 0.5, (p.getY(i) + at[1]) / look.face.h + 0.5); f.translate(0, 0, depth / 2 + 0.0003); o.add(new THREE.Mesh(f, look.face.mat)); }
  addPlate(poly: P2[], at0: P2, depth: number, look: Look, place: (o: THREE.Object3D, at: P2) => void, v: THREE.Vector3, w: THREE.Vector3) {
    const { o, own, at, half } = this.plate(poly, depth, look), on: P2 = [at0[0] + at[0], at0[1] + at[1]]; this.print(o, own, on, depth, look); place(o, at); return this.add(o, half, v, w, { poly: own, at: on, depth, look });
  }

  get list(): readonly Bit[] { return this.bits; }
  /** Zamaži komad; ljepilo se na njega stavi tek kad zatreba. */
  soil(b: Bit, amount: number) { if (!this.clay) return; if (!b.mud) { const all: THREE.Mesh[] = []; b.o.traverse(m => { if ((m as THREE.Mesh).isMesh) all.push(m as THREE.Mesh); }); b.mud = new Mud(b.o, all, [b.hx, b.hy, b.hz], this.clay); } b.mud.amount = Math.max(b.mud.amount, amount); b.mud.update(); }
  /** Poluširina komada u smjeru (x, z). */
  private wide(b: Bit, x: number, z: number) { const q = this.dq.copy(b.o.quaternion).invert(), a = this.r.set(x, 0, z).applyQuaternion(q); return Math.abs(a.x) * b.hx + Math.abs(a.y) * b.hy + Math.abs(a.z) * b.hz; }
  /**
   * Oštrica gletera od (x0, z0) do (x1, z1) gura pred sobom sve na što naiđe. `hu` je pola njezine duljine, a `stop` kaže je li ondje nešto čvrsto.
   * Vraća koliko je komada gurnula i koliko je visok onaj koji nema kamo.
   */
  sweep(x0: number, z0: number, x1: number, z1: number, yaw: number, hu: number, dt: number, stop: (x: number, z: number, r: number) => boolean) {
    const ux = Math.cos(yaw), uz = Math.sin(yaw), nx = -uz, nz = ux, dx = x1 - x0, dz = z1 - z0, dist = Math.hypot(dx, dz), mv = dx * nx + dz * nz, mu = dx * ux + dz * uz, steps = Math.min(30, Math.ceil(dist / 0.006)), out = { n: 0, jam: 0 }; if (!steps) return out; const got = new Set<Bit>();
    for (const b of this.bits) {
      if (b.held) continue; const p = b.o.position; if (Math.hypot(p.x - x1, p.z - z1) > hu + dist + 0.12 || p.y - this.ground(p.x, p.z) > 0.045) continue;
      const en = this.wide(b, nx, nz) + 0.002, eu = this.wide(b, ux, uz);
      for (let s = 1; s <= steps; s++) {
        const cx = x0 + dx * s / steps, cz = z0 + dz * s / steps, rx = p.x - cx, rz = p.z - cz, u = rx * ux + rz * uz, v = rx * nx + rz * nz; if (Math.abs(u) > hu + eu * 0.7 || Math.abs(v) >= en) continue;
        let u1 = u, v1 = v; if (Math.abs(u) > hu - 0.004 && mu * u > 0 && Math.abs(mu) > Math.abs(mv) * 0.6) u1 = Math.sign(u) * (hu + eu * 0.72); else { const f = Math.abs(mv) > 1e-6 ? Math.sign(mv) : Math.sign(v) || 1; v1 = (v * f > -en * 0.35 ? f : -f) * en; }
        const X = cx + ux * u1 + nx * v1, Z = cz + uz * u1 + nz * v1; if (stop(X, Z, Math.max(b.hx, b.hz) * 0.6) && !(stop(p.x, p.z, Math.max(b.hx, b.hz) * 0.6) && (X - p.x) * (1.2 - p.x) + (Z - p.z) * (1 - p.z) > 0)) { out.jam = Math.max(out.jam, p.y + 0.012); break; }
        p.x = X; p.z = Z; got.add(b);
      }
      if (!got.has(b)) continue; out.n++; b.still = b.calm = 0; const q = Math.min(1, 1.1 / Math.max(0.01, dist / dt)); b.v.x = dx / dt * q * 0.9; b.v.z = dz / dt * q * 0.9; this.u.set(b.hx >= b.hz && b.hx >= b.hy ? 1 : 0, b.hy > b.hx && b.hy > b.hz ? 1 : 0, b.hz > b.hx && b.hz >= b.hy ? 1 : 0).applyQuaternion(b.o.quaternion); const { x: lx, z: lz } = this.u; b.w.y = 26 * Math.min(1, dist / dt) * (Math.sign(lx * ux + lz * uz) || 1) * (lz * ux - lx * uz); /* komad se poravna s oštricom */ const g = this.soft(p.x, p.z); if (g > 0.0012) this.soil(b, Math.min(1, (b.mud?.amount ?? 0.2) + dist * 6));
    }
    // dva komada pred oštricom ne mogu biti na istom mjestu
    const A = [...got]; for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) { const a = A[i].o.position, c = A[j].o.position, du = (c.x - a.x) * ux + (c.z - a.z) * uz, need = (this.wide(A[i], ux, uz) + this.wide(A[j], ux, uz)) * 0.8, k = need - Math.abs(du); if (k <= 0) continue; const e = (Math.sign(du) || 1) * Math.min(k / 2, 0.004); a.x -= ux * e; a.z -= uz * e; c.x += ux * e; c.z += uz * e; }
    // i sitne mrvice idu s njima
    let any = false; for (let i = 0; i < this.dn; i++) { const j = i * 3, rx = this.dp[j] - x1, rz = this.dp[j + 2] - z1, u = rx * ux + rz * uz, v = rx * nx + rz * nz, f = Math.sign(mv); if (Math.abs(u) > hu || !f || v * f > 0.003 || v * f < 0.003 - Math.abs(mv)) continue; const e = f * (0.003 + 0.004 * ((i * 7) % 5) / 5) - v; this.dp[j] += nx * e; this.dp[j + 2] += nz * e; this.live[i] = 1; any = true; } if (any) this.moving = true;
    return out;
  }

  /** Mrvice oko točke. */
  crumb(p: THREE.Vector3, n: number, mat: THREE.Material, power: number, r = 0.012) {
    const col = (mat as THREE.MeshStandardMaterial).color ?? this.c.set(0x888888); for (let k = 0; k < n; k++) { const i = this.dn < MAXC ? this.dn++ : Math.floor(Math.random() * MAXC), a = Math.random() * 6.283, d = r * Math.random(), sp = (0.15 + 0.7 * Math.random()) * (0.4 + power); this.dp.set([p.x + Math.cos(a) * d, p.y + 0.003, p.z + Math.sin(a) * d], i * 3); this.dv.set([Math.cos(a) * sp, 0.2 + 0.8 * Math.random() * power, Math.sin(a) * sp], i * 3); this.dr[i] = 0.0006 + 0.0019 * Math.random() ** 2; this.live[i] = 1; this.dust.setColorAt(i, this.c.copy(col).multiplyScalar(0.8 + 0.35 * Math.random())); this.put(i); }
    this.dust.count = this.dn; this.dust.instanceMatrix.needsUpdate = true; this.dust.instanceColor!.needsUpdate = true; this.moving = true;
  }
  private put(i: number) { const r = this.dr[i]; this.m.makeRotationFromEuler(this.e.set(i * 1.7, i * 2.3, i * 0.9)).scale(this.s.set(r * 1.4, r * 0.8, r)).setPosition(this.dp[i * 3], this.dp[i * 3 + 1], this.dp[i * 3 + 2]); this.dust.setMatrixAt(i, this.m); }

  /** Koliko je točka udaljena od komada, gledano odozgo i s malo visine. */
  private gap(b: Bit, x: number, z: number) { const p = this.s.set(x, b.o.position.y, z).sub(b.o.position).applyQuaternion(this.dq.copy(b.o.quaternion).invert()); const k = b.o.scale; return Math.hypot(Math.max(0, Math.abs(p.x) - b.hx * k.x), Math.max(0, Math.abs(p.y) - b.hy * k.y), Math.max(0, Math.abs(p.z) - b.hz * k.z)); }
  /** Najviša točka komada ispod čekića, ili -1. */
  top(x: number, z: number) { let y = -1; for (const b of this.bits) if (this.gap(b, x, z) < 0.008) { const q = b.o.quaternion, h = Math.abs(2 * (q.x * q.y + q.w * q.z)) * b.hx + Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)) * b.hy + Math.abs(2 * (q.y * q.z - q.w * q.x)) * b.hz; y = Math.max(y, b.o.position.y + h); } return y; }

  /** Udarac odozgo. Vraća je li nešto pogođeno i koliko je komada puklo. */
  hit(power: number, x: number, z: number): { on: boolean; broke: number } {
    const near = this.bits.map(b => ({ b, d: this.gap(b, x, z) })).filter(q => q.d < 0.1).sort((a, b) => a.d - b.d), under = near.filter(q => q.d < 0.013).slice(0, 5); if (!under.length) return { on: false, broke: 0 }; let broke = 0;
    for (const { b } of under) { const area = b.poly ? size(b.poly) : 4 * b.hx * b.hz; if (power < 0.16 + 0.22 * Math.min(1, Math.sqrt(area / 0.004)) * (b.squash ? 0.7 : 1)) { this.toss(b, x, z, power * 0.4); continue; } this.crush(b, power, x, z); broke++; }
    for (const { b, d } of near) if (this.bits.includes(b) && !under.some(q => q.b === b)) this.toss(b, x, z, power * 0.55 * (1 - d / 0.1)); return { on: true, broke };
  }
  private toss(b: Bit, x: number, z: number, p: number) { const v = this.n.set(b.o.position.x - x, 0, b.o.position.z - z); if (v.lengthSq() < 1e-6) v.set(Math.random() - 0.5, 0, Math.random() - 0.5); v.normalize().multiplyScalar(0.35 * p).setY(0.9 * p); b.v.add(v); b.w.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(16 * p)); b.still = b.calm = 0; }

  private crush(b: Bit, power: number, x: number, z: number) {
    const { o } = b, q = o.quaternion, rnd = Math.random;
    if (!b.poly && !b.squash && power < 0.8) { // puni dijelovi se prvo spljošte
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.dq.copy(q).invert()), ax = Math.abs(up.x) > Math.abs(up.y) && Math.abs(up.x) > Math.abs(up.z) ? 'x' : Math.abs(up.y) > Math.abs(up.z) ? 'y' : 'z'; o.scale[ax] *= 1 - 0.55 * power; b[`h${ax}`] *= 1 - 0.55 * power; b.squash = power; this.toss(b, x, z, power * 0.3); return;
    }
    const drop = () => { this.bits.splice(this.bits.indexOf(b), 1); o.traverse(m => (m as THREE.Mesh).geometry?.dispose()); o.removeFromParent(); };
    let poly = b.poly, depth = b.depth, turn = q.clone(), looks: Look[] = b.look ? [b.look] : [];
    if (!poly) { // zatim se raspadnu na komade svojih dijelova
      const d = [b.hx, b.hy, b.hz], thin = d.indexOf(Math.min(...d)); depth = d[thin] * 2; poly = thin === 2 ? rect(2 * b.hx, 2 * b.hy) : thin === 1 ? rect(2 * b.hx, 2 * b.hz) : rect(2 * b.hz, 2 * b.hy); turn.multiply(new THREE.Quaternion().setFromEuler(thin === 1 ? new THREE.Euler(-Math.PI / 2, 0, 0) : new THREE.Euler(0, thin === 0 ? Math.PI / 2 : 0, 0)));
      // koliko je materijala stvarno u predmetu: žica ne smije postati ploča
      let skin = 0; const got: [THREE.Material, number][] = [], A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
      o.traverse(q => { const m = q as THREE.Mesh, k = m.material; if (!k || !m.geometry) return; const g = m.geometry, p = g.attributes.position, ix = g.index, n = ix ? ix.count : p.count; let a = 0; for (let i = 0; i + 2 < n; i += 3) { const [e, f, h] = [0, 1, 2].map(j => ix ? ix.getX(i + j) : i + j); A.fromBufferAttribute(p, e); B.fromBufferAttribute(p, f).sub(A); C.fromBufferAttribute(p, h).sub(A); a += B.cross(C).length() / 2; } a *= m.scale.x * m.scale.y; skin += a; got.push([Array.isArray(k) ? k[0] : k, a]); });
      const full = Math.min(1, skin / 2 / size(poly)), wide = Math.abs(poly[0][0]) >= Math.abs(poly[0][1]); if (full < 0.6) { poly = poly.map(([a, c]) => wide ? [a, c * full] : [a * full, c]); depth = Math.min(depth, 2 * Math.min(...(wide ? poly.map(q => Math.abs(q[1])) : poly.map(q => Math.abs(q[0]))))); }
      for (const [k, a] of got) for (let i = Math.max(a > skin * 0.03 ? 1 : 0, Math.round(a / skin * 12)); i > 0; i--) looks.push({ skin: k, core: k }); if (!looks.length) looks.push({ skin: got[0][0], core: got[0][0] });
    }
    const area = size(poly), main = looks[0], pos = o.position.clone(); if (area < TINY || this.bits.length >= MOST) { this.crumb(pos, 9, main.core, power, Math.sqrt(area)); drop(); return; }
    const loc = this.n.set(x, pos.y, z).sub(pos).applyQuaternion(this.dq.copy(turn).invert()), n = Math.min(2 + Math.round((b.poly ? 2.4 : 5) * power * Math.min(1, 0.45 + area / 0.0015)), MOST - this.bits.length + 1), layers = depth > Math.sqrt(area) * 0.75 ? 2 : 1, at = b.at ?? [0, 0];
    const parts = crack(poly, n, [THREE.MathUtils.clamp(loc.x, -b.hx, b.hx), THREE.MathUtils.clamp(loc.y, -b.hy, b.hy)], rnd); drop();
    for (const part of parts) for (let l = 0; l < layers; l++) {
      const look = looks[Math.floor(rnd() * looks.length)], dz = layers === 1 ? 0 : (l - 0.5) * depth / 2, k = Math.min(1, 0.0006 / size(part));
      const bit = this.addPlate(part, at, depth / layers, l ? look : { ...look, face: layers > 1 ? undefined : look.face }, (m, c) => { m.position.set(c[0], c[1], dz).applyQuaternion(turn).add(pos); m.quaternion.copy(turn); }, new THREE.Vector3(), new THREE.Vector3()); this.toss(bit, x, z, power * (0.35 + 0.65 * rnd()) * (0.5 + 0.8 * k));
    }
    this.crumb(this.r.set(x, pos.y, z), Math.round(3 + 9 * power), main.core, power);
  }

  settle() { for (let i = 0; i < 300; i++) this.update(1 / 60); }
  private r = new THREE.Vector3(); private u = new THREE.Vector3(); private n = new THREE.Vector3(); private dq = new THREE.Quaternion();
  /** Kruta tijela: svaki kut komada udara u podlogu, odbija se i tare. */
  update(dt: number) {
    if (this.moving) { let any = false; const { dp, dv } = this; for (let i = 0; i < this.dn; i++) { if (!this.live[i]) continue; const j = i * 3; dv[j + 1] -= 9.81 * dt; for (let k = 0; k < 3; k++) dp[j + k] += dv[j + k] * dt; dp[j] = Math.min(ROOM.w - 0.003, Math.max(0.003, dp[j])); dp[j + 2] = Math.max(0.003, dp[j + 2]); const y = this.ground(dp[j], dp[j + 2]) + this.dr[i] * 0.4; if (dp[j + 1] < y) { dp[j + 1] = y; if (dv[j + 1] > -0.25) this.live[i] = 0; dv[j + 1] *= -0.25; dv[j] *= 0.45; dv[j + 2] *= 0.45; } if (this.live[i]) any = true; this.put(i); } this.dust.instanceMatrix.needsUpdate = true; this.moving = any; }
    if (!this.bits.some(p => p.still < 0.4 && !p.held)) return; const steps = Math.max(1, Math.ceil(dt / 0.004)), h = dt / steps, { r, u, n, dq } = this;
    for (const p of this.bits) {
      if (p.still >= 0.4 || p.held) continue; let touch = false; const { o, v, w } = p, glue = this.soft(o.position.x, o.position.z); const inGlue = glue > 0.0012 && o.position.y - Math.min(p.hx, p.hy, p.hz) < glue + 0.004; if (inGlue) { const k = Math.exp(-dt * 16); v.x *= k; v.z *= k; w.multiplyScalar(k); if (!p.mud || p.mud.amount < 0.42) this.soil(p, Math.min(0.42, (p.mud?.amount ?? 0.12) + dt * 1.6)); } const sink = inGlue ? Math.min(0.004, glue * 0.4) : 0,  I = Math.max(2e-5, (p.hx ** 2 + p.hy ** 2 + p.hz ** 2) * 0.222);
      for (let s = 0; s < steps; s++) {
        v.y -= 9.81 * h; o.position.addScaledVector(v, h); const a = w.length(); if (a > 1e-4) o.quaternion.premultiply(dq.setFromAxisAngle(n.copy(w).divideScalar(a), a * h)); let deep = 0;
        for (let c = 0; c < 8; c++) {
          r.set(c & 1 ? p.hx : -p.hx, c & 2 ? p.hy : -p.hy, c & 4 ? p.hz : -p.hz).applyQuaternion(o.quaternion); const x = o.position.x + r.x, z = o.position.z + r.z, pen = this.ground(x, z) + sink + p.lift - o.position.y - r.y; if (pen <= 0) continue; deep = Math.max(deep, pen);
          u.crossVectors(w, r).add(v); if (u.y >= 0) continue; const kn = 1 + (r.x * r.x + r.z * r.z) / I, j = -(1 + (u.y < -0.35 ? 0.28 : 0)) * u.y / kn; u.y = 0; const slip = u.length();
          v.y += j; w.x += -r.z * j / I; w.z += r.x * j / I;
          if (slip > 1e-4) { const f = Math.min(0.5 * j, slip / (1 + r.lengthSq() / I)); u.multiplyScalar(-f / slip); v.add(u); w.addScaledVector(n.crossVectors(r, u), 1 / I); }
        }
        if (deep > 0) { touch = true; o.position.y += deep * 0.4; w.multiplyScalar(1 - 5 * h); v.x *= 1 - 2 * h; v.z *= 1 - 2 * h; }
        const m = Math.max(p.hx, p.hy, p.hz) * 0.7; if (o.position.x < m) { o.position.x = m; v.x = Math.abs(v.x) * 0.3; } if (o.position.z < m) { o.position.z = m; v.z = Math.abs(v.z) * 0.3; } if (o.position.x > ROOM.w - m) { o.position.x = ROOM.w - m; v.x = -Math.abs(v.x) * 0.3; }
        for (const B of [PROPS.bucket, PROPS.water]) { const bx = o.position.x - B.x, bz = o.position.z - B.z, bd = Math.hypot(bx, bz) || 1e-6, br = B.r + m; if (bd < br && o.position.y < B.h) { o.position.x = B.x + bx / bd * br; o.position.z = B.z + bz / bd * br; const k = (v.x * bx + v.z * bz) / bd; if (k < 0) { v.x -= 1.3 * k * bx / bd; v.z -= 1.3 * k * bz / bd; } } }
        if (w.length() > 60) w.setLength(60);
      }
      // kad odskoci prođu, ostatak titranja se priguši; miruje onaj tko se nije maknuo s mjesta, a ne onaj tko slučajno uspori
      if (touch) { p.calm = (p.calm ?? 0) + dt; const k = Math.exp(-dt * 9 * Math.max(0, p.calm - 0.12)); w.multiplyScalar(k); v.x *= k; v.z *= k; }
      const M = p.mark ??= { p: o.position.clone(), q: o.quaternion.clone() }; if (M.p.distanceTo(o.position) > 0.0025 || M.q.angleTo(o.quaternion) > 0.07) { M.p.copy(o.position); M.q.copy(o.quaternion); p.still = 0; } else if (touch || p.still > 0) p.still += dt; if (p.still >= 0.4 || (p.calm ?? 0) > 1.4 && touch) { p.still = 1; v.set(0, 0, 0); w.set(0, 0, 0); p.calm = 0; }
    }
  }
}
