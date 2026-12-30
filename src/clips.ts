import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CELLS, PIECE, TARGET, TILE } from './layout.ts';
import type { TilePose } from './adhesive.ts';
import type { Debris } from './debris.ts';

/**
 * Nivelator: klipsa stoji u fugi s nogom ispod obje pločice, a klin kroz njezin prozor pritisne obje odozgo.
 * `a` je smjer fuge (0 uz lijevu stranicu, 1 uz daljnju), `n` je 0 bez klina ili 1 sa zategnutim klinom,
 * (lx, lz) je točka na rubu pločice koju drži, a `off` sitna greška u desetinkama milimetra.
 */
export interface Clip { x: number; z: number; a: 0 | 1; n: number; lx: number; lz: number; off: number; gone: boolean; /** klipsa je pod rubom (0 do 1) */ set: number; /** koliko je klin još vani (m), i gdje je dok je u šaci */ out: number; held: THREE.Vector3 | null }
const TOP = TILE.bed + TILE.thick, MOST = CELLS * 4, LONG = 0.09, WIDE = 0.016;
/** Koliko je sredina zategnutog klina udaljena od fuge. */
export const SEAT = 0.008;
/** Koliku razliku visine nivelator još povuče. Preko toga pukne na mjestu gdje se inače odlomi. */
export const PULL = 0.002;
/** Drška klina u odnosu na klipsu, uzduž klina. */
export const TAIL = LONG / 2 + SEAT - 0.006;
/** Smjer u kojem gleda drška klina: uvijek prema praznoj strani, dakle prema majstoru. */
export const tail = (c: Clip) => c.a ? { x: 0, z: 1 } : { x: 1, z: 0 };

const plateGeo = () => {
  const s = new THREE.Shape(), w = 0.0135, h = 0.0245; s.moveTo(-w, -0.0045); s.lineTo(w, -0.0045); s.lineTo(w, h - 0.005); s.quadraticCurveTo(w, h, w - 0.005, h); s.lineTo(-w + 0.005, h); s.quadraticCurveTo(-w, h, -w, h - 0.005); s.closePath();
  const q = new THREE.Path(); q.moveTo(-0.0092, 0); q.lineTo(-0.0092, 0.0089); q.lineTo(0.0092, 0.0089); q.lineTo(0.0092, 0); q.closePath(); s.holes.push(q);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.0013, bevelEnabled: false }); g.translate(0, 0, -0.00065);
  // dva rebra uz prozor i ojačan gornji rub, kao na pravoj klipsi
  const parts: THREE.BufferGeometry[] = [g]; for (const [x, y, a, b, d] of [[-0.0115, 0.01, 0.0018, 0.02, 0.0026], [0.0115, 0.01, 0.0018, 0.02, 0.0026], [0, 0.0112, 0.023, 0.0024, 0.003], [0, 0.0236, 0.017, 0.0018, 0.0026]]) parts.push(new THREE.BoxGeometry(a, b, d).translate(x, y, 0).toNonIndexed());
  return mergeGeometries(parts)!;
};
const wedgeGeo = () => {
  const s = new THREE.Shape(), x0 = -LONG / 2, x1 = LONG / 2; s.moveTo(x0, 0); s.lineTo(x1, 0); s.lineTo(x1, 0.0148); s.lineTo(x1 - 0.012, 0.0152);
  // nazubljena kosina: zub po zub klin ne može natrag
  const n = 22, y0 = 0.0024, k = (0.0142 - y0) / (LONG - 0.014); for (let i = n; i > 0; i--) { const a = x0 + (LONG - 0.014) * i / n, b = x0 + (LONG - 0.014) * (i - 1) / n; s.lineTo(a, y0 + k * (a - x0)); s.lineTo(a - 0.0006, y0 + k * (a - x0) - 0.0009); s.lineTo(b, y0 + k * (b - x0)); } s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: WIDE - 0.001, bevelEnabled: true, bevelThickness: 0.0005, bevelSize: 0.0004, bevelSegments: 1 }); g.translate(0, 0, -WIDE / 2 + 0.0005); return g;
};

/** Što je ostalo iza prošlog majstora: [klin 1 ili klipsa 0, x, z, okret, na boku]. Sve je uz zid, dalje od mjesta gdje se radi. */
const LEFT: [number, number, number, number, number][] = [[1, 0.62, 0.13, 0.5, 0], [0, 0.71, 0.2, 1.1, 0], [1, 1.06, 0.09, -0.35, 1], [0, 0.96, 0.17, 2.3, 0], [0, 1.31, 0.12, 0.4, 0], [1, 1.42, 0.2, 1.2, 1], [0, 0.5, 0.26, -0.7, 0], [1, 0.16, 0.34, 1.9, 0], [0, 0.26, 0.24, 0.2, 0]];

export class Clips {
  readonly group = new THREE.Group(); mine: Clip[] = []; floor: Clip[] = [];
  private plates: THREE.InstancedMesh; private feet: THREE.InstancedMesh; private wedges: THREE.InstancedMesh; private pg = plateGeo(); private wg = wedgeGeo();
  private white = new THREE.MeshStandardMaterial({ color: 0xdedcd2, roughness: 0.42 }); private red = new THREE.MeshStandardMaterial({ color: 0xc23a14, roughness: 0.4 });
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1); private e = new THREE.Euler();
  constructor() {
    const make = (g: THREE.BufferGeometry, k: THREE.Material) => { const q = new THREE.InstancedMesh(g, k, MOST + 4); q.count = 0; q.castShadow = q.receiveShadow = true; q.frustumCulled = false; this.group.add(q); return q; };
    this.plates = make(this.pg, this.white); this.wedges = make(this.wg, this.red); this.feet = make(new THREE.BoxGeometry(0.046, 0.0011, 0.036), this.white);
  }
  /** Mjesta za pločicu koja je na redu: po dvije klipse na svaku stranu koja ima susjeda, 5 do 7 cm od kuta da se klinovi u kutu ne dodiruju. */
  plan() {
    const { hx, hz, c } = PIECE, put = (a: 0 | 1, v: number): Clip => ({ x: a ? TARGET[0] + v : TARGET[0] - hx - TILE.joint / 2, z: a ? TARGET[1] - hz - TILE.joint / 2 : TARGET[1] + v, a, n: 0, lx: a ? v : -hx, lz: a ? -hz : v, off: (Math.random() - 0.5) * 0.00016 * Math.min(1, Math.min(hx, hz) / 0.2) /* na uskom komadu ista razlika znači veći nagib */, gone: false, set: 0, out: 0, held: null });
    this.mine = [...(c ? (hz > 0.12 ? [hz - 0.07, 0.07 - hz] : [-0.02]).map(v => put(0, v)) : []), ...[0.05 - hx, hx - 0.05].map(v => put(1, v))];
  }
  get tight() { return this.mine.filter(c => c.n && !c.gone); }
  get left() { return this.mine.filter(c => !c.n && !c.gone); }
  get wedged() { return [...this.floor, ...this.mine].filter(c => c.n && !c.gone); }
  /** Razlika visine prema susjednoj na mjestu klipse. */
  gap(c: Clip, t: TilePose) { return t.y + t.ax * c.lx + t.az * c.lz - TILE.bed; }
  /** Zategnuti klinovi drže rubove u ravnini sa susjedima. Vraća koliko se pločica pomaknula. */
  hold(t: TilePose, list = this.tight) {
    if (!list.length) return 0; /* ležaj od ljepila ne da suprotnom rubu da se digne, pa pločica više tone nego što se naginje */ const Ix = 1.5 * PIECE.hx ** 2, Iz = 1.5 * PIECE.hz ** 2, y = t.y, ax = t.ax, az = t.az;
    for (let k = 0; k < 150; k++) for (const c of list) { const e = (this.gap(c, t) - c.off) / (1 + c.lx ** 2 / Ix + c.lz ** 2 / Iz); t.y -= e; t.ax -= e * c.lx / Ix; t.az -= e * c.lz / Iz; }
    return Math.abs(t.y - y) + Math.abs(t.ax - ax) * PIECE.hx + Math.abs(t.az - az) * PIECE.hz;
  }
  /** Klinovi van; klipse ostaju pod rubom. */
  loosen() { const n = this.tight.length; for (const c of this.mine) c.n = 0; return n; }
  /** Pločica je gotova: zategnuti ostaju na podu dok se ljepilo ne stvrdne. */
  keep() { this.floor.push(...this.tight); this.mine = []; }
  /** Klipse su već pod rubom, bez klinova: pločica se vratila u ruku. */
  ready() { if (!this.mine.length || this.mine.some(c => c.gone)) this.plan(); for (const c of this.mine) { c.n = 0; c.set = 1; c.held = null; } }
  save() { const w = (c: Clip) => [c.x, c.z, c.a, c.off]; return { floor: this.floor.map(w), mine: this.mine.map(c => c.gone ? -1 : c.n) }; }
  load(s: ReturnType<Clips['save']> | undefined, open: boolean) {
    this.clear(); if (open) { this.ready(); s?.mine.forEach((v, i) => { const c = this.mine[i]; if (c) { c.gone = v < 0; c.n = Math.max(0, v); } }); }
    this.floor = (s?.floor ?? []).map(([x, z, a, off]) => ({ x, z, a: a ? 1 : 0, n: 1, lx: 0, lz: 0, off, gone: false, set: 1, out: 0, held: null }));
  }
  clear() { this.mine = []; this.floor = []; }
  /** Klin ili klipsa najbliže točki, do `d` daleko. */
  near(x: number, z: number, d: number): Clip | null { let best: Clip | null = null; for (const c of this.wedged) { const k = tail(c), u = THREE.MathUtils.clamp((x - c.x) * k.x + (z - c.z) * k.z, -0.03, 0.045), q = Math.hypot(x - c.x - k.x * u, z - c.z - k.z * u); if (q < d) { d = q; best = c; } } return best; }
  /** Najviša točka klina pod čekićem, ili -1. */
  top(x: number, z: number) { return this.near(x, z, 0.03) ? TOP + 0.016 : -1; }
  /** Gleter ne prolazi kroz klin: odmakni ga u stranu u kojoj je izlaz kraći. */
  keepOut(p: THREE.Vector3, ux: number, uz: number, hu: number, hv: number, more: number[][] = [], own = true): boolean {
    const all = [...(own ? this.floor : []).flatMap(c => { const k = tail(c); return c.gone ? [] : [-0.03, 0.01, 0.045].map(s => [c.x + k.x * s, c.z + k.z * s]); }), ...more];
    // između dva komada nema izlaza: tada alat mora iznad njih
    let hit = false; for (let k = 0; k < 4; k++) { hit = false; for (const [x, z] of all) { const dx = p.x - x, dz = p.z - z; if (Math.hypot(dx, dz) < hu + 0.05) { const u = dx * ux + dz * uz, v = -dx * uz + dz * ux, a = hu + 0.01 - Math.abs(u), b = hv + 0.01 - Math.abs(v); if (a <= 1e-6 || b <= 1e-6) continue; hit = true; if (a < b) { const q = a * (Math.sign(u) || 1); p.x += ux * q; p.z += uz * q; } else { const q = b * (Math.sign(v) || 1); p.x -= uz * q; p.z += ux * q; } } } if (!hit) break; } return hit;
  }
  /** Odbijeni klinovi i klipse prošlog majstora. `s` su spremljeni položaji, a `ok` kaže je li mjesto slobodno. */
  strew(to: Debris, s: number[][] | undefined, ok: (x: number, z: number) => boolean) {
    to.clear(); this.old = LEFT.map(([w, x, z, yaw, side], i) => {
      const o = Object.assign(new THREE.Group(), { userData: { kind: w ? 'wedge' : 'clip' } }), q = new THREE.Mesh((w ? this.wg : this.pg).clone(), w ? this.red : this.white), half: [number, number, number] = w ? [LONG / 2, 0.0075, WIDE / 2] : [0.0135, 0.0145, 0.0014], a = s?.[i]; q.position.y = w ? -0.0075 : -0.01; o.add(q); if (s ? !a?.length : !ok(x, z)) return o;
      if (a) { o.position.fromArray(a); o.quaternion.fromArray(a, 3); } else { o.position.set(x, TOP + (w ? side ? half[2] : half[1] : half[2]) + 0.0004, z); o.rotation.set(w && !side ? 0 : -Math.PI / 2, yaw, 0, 'YXZ'); }
      const b = to.add(o, half, new THREE.Vector3(), new THREE.Vector3(), { still: a ? 0 : 1 }); if (a && a[7] > 0.02) to.soil(b, a[7]); return o;
    });
  }
  private old: THREE.Object3D[] = [];
  /** Položaji za spremanje, istim redom. */
  strewn(from: Debris) { return this.old.map(o => { const p = from.pose(o), m = from.list.find(b => b.o === o)?.mud?.amount ?? 0; return p.length && m > 0.02 ? [...p, +m.toFixed(2)] : p; }); }
  private turn(c: Clip) { const s = c.off * 6250; return (c.a ? -Math.PI / 2 : 0) + s * 0.07; }
  private wedgeAt(c: Clip) { const k = tail(c), v = SEAT + c.out; return c.held ? this.p.copy(c.held) : this.p.set(c.x + k.x * v, TOP + 0.0003, c.z + k.z * v); }
  /** Klipsa se odlomi ispod površine, a klin odleti uzduž fuge. */
  pop(c: Clip, to: Debris, dir: number, power: number) {
    const r = () => Math.random() - 0.5, jx = c.a ? dir : 0, jz = c.a ? 0 : dir, t = this.turn(c), v = 0.5 + 1.1 * power;
    const fly = (g: THREE.BufferGeometry, k: THREE.Material, mid: number, half: [number, number, number], x: number, y: number, z: number, yaw: number, s: number) => {
      const o = new THREE.Group(), q = new THREE.Mesh(g.clone(), k); q.position.y = -mid; o.add(q); o.position.set(x, y + mid, z); o.rotation.y = yaw;
      to.add(o, half, new THREE.Vector3(jx * v * s + r() * 0.25, 0.7 + 0.7 * Math.random() * (0.5 + power), jz * v * s + r() * 0.25), new THREE.Vector3(jz * 14 + r() * 10, r() * 16, -jx * 14 + r() * 10));
    };
    fly(this.pg, this.white, 0.01, [0.0135, 0.0145, 0.0014], c.x, TOP + 0.002, c.z, t + Math.PI / 2, 1.1); if (c.n) { const w = this.wedgeAt(c); fly(this.wg, this.red, 0.0075, [LONG / 2, 0.0075, WIDE / 2], w.x, w.y + 0.002, w.z, t, 0.8); }
    c.gone = true; c.n = 0; c.held = null; this.floor = this.floor.filter(q => q !== c); to.trim(70);
  }
  /** `show`: vide li se klipse pločice koja je na redu. */
  draw(show: boolean) {
    let p = 0, w = 0; const put = (o: THREE.InstancedMesh, i: number, x: number, y: number, z: number, yaw: number, roll = 0) => { this.q.setFromEuler(this.e.set(0, yaw, roll, 'YXZ')); o.setMatrixAt(i, this.m.compose(this.p.set(x, y, z), this.q, this.one)); };
    for (const list of [this.floor, show ? this.mine : []]) for (const c of list) {
      if (c.gone) continue; const t = this.turn(c), on = c.set >= 1, h = on ? null : c.held;
      if (on || h) { const x = h?.x ?? c.x, z = h?.z ?? c.z, y = h?.y ?? TOP; put(this.plates, p, x, y, z, t + Math.PI / 2); put(this.feet, p, x, y - TILE.thick - 0.0008, z, t); p++; }
      if (on && (c.n || c.held)) { const q = this.wedgeAt(c), { x, y, z } = q; put(this.wedges, w++, x, y, z, t); }
    }
    this.plates.count = this.feet.count = p; this.wedges.count = w; for (const o of [this.plates, this.feet, this.wedges]) o.instanceMatrix.needsUpdate = true;
  }
}
