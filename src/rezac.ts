import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TILE } from './layout.ts';
import { tileGeometry } from './room.ts';
import { canvasTex } from './textures.ts';

/** Koliko se dijelova crte prati, gdje leži pločica i gdje je os poluge na kolicima. */
export const CELLS_Z = 100; const TOP_Y = 0.021 + TILE.thick, PIVOT = 0.079, LEVER = 0.205;
const FAR = -TILE.size / 2, clamp = THREE.MathUtils.clamp;

/** Brojevi idu od crte rezanja prema lijevo i desno, kao na pravom graničniku. */
const ruler = () => canvasTex(2048, 72, g => {
  g.fillStyle = '#d9d7cf'; g.fillRect(0, 0, 2048, 72); g.fillStyle = '#1c1c1c'; g.textAlign = 'center'; g.font = '700 25px Arial, sans-serif'; const k = 2048 / 0.84;
  for (let mm = -420; mm <= 420; mm++) { const x = 1024 + mm / 1000 * k, L = mm % 10 === 0 ? 30 : mm % 5 === 0 ? 21 : 13; g.fillRect(x - 0.6, 72 - L, 1.2, L); if (mm % 20 === 0) g.fillText(String(Math.abs(mm / 10)), x, 33); }
  g.fillStyle = '#b3261b'; g.fillRect(1022.5, 0, 3, 72);
});
const foam = () => canvasTex(128, 128, g => { g.fillStyle = '#23262a'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 1800; i++) { const v = 24 + Math.random() * 40; g.fillStyle = `rgba(${v},${v},${v + 4},.6)`; g.fillRect(Math.random() * 128, Math.random() * 128, 1.6, 1.6); } });

/**
 * Ručni rezač za pločice. Ishodište je na podu, na sredini crte rezanja: +z je prema majstoru, a komad koji ostaje leži lijevo.
 * Kotačić zareže glazuru, a stopa na kolicima pritisne pločicu preko hrpta dok ne pukne.
 */
export class Rezac {
  readonly group = new THREE.Group(); private car = new THREE.Group(); private arm = new THREE.Group(); private wheel: THREE.Mesh; private stop = new THREE.Group();
  private tile: THREE.Mesh | null = null; private halves: THREE.Mesh[] = []; private marks: THREE.InstancedMesh; private pencil: THREE.Mesh; private bisc = new THREE.MeshStandardMaterial({ color: 0x9b8f80, roughness: 0.95 }); /** Otpadne trake složene uza zid hodnika; ne miču se s rezačem. */ readonly strips = new THREE.Group();
  private o = new THREE.Object3D(); private glaze: THREE.Material = this.bisc; private S = TILE.size; private L = TILE.size; private m = 0.35; private open = 0;
  /** Dubina zareza po dijelovima crte i koliko je puta kotačić preko njih prešao. */
  readonly depth = new Float32Array(CELLS_Z); readonly runs = new Uint8Array(CELLS_Z);
  /** Položaj kolica, nagib poluge (rad) i pritisak kotačića. */
  z = 0.2; lean = 0.95; down = 0;

  constructor() {
    const alu = new THREE.MeshStandardMaterial({ color: 0xb9bcbf, metalness: 0.85, roughness: 0.42 }), chrome = new THREE.MeshStandardMaterial({ color: 0xe4e7ea, metalness: 1, roughness: 0.12 }), red = new THREE.MeshPhysicalMaterial({ color: 0xa81c14, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 }), dark = new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.6, metalness: 0.2 }), steel = new THREE.MeshStandardMaterial({ color: 0x8d9296, metalness: 0.95, roughness: 0.3 }), pad = new THREE.MeshStandardMaterial({ map: foam(), roughness: 0.96 });
    const add = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; to.add(o); return o; }, box = (w: number, h: number, d: number, r = 0.002) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), rod = (r: number, h: number, n = 28) => new THREE.CylinderGeometry(r, r, h, n), G = this.group;
    // postolje: aluminijski profil, spužvasta guma i hrbat preko kojeg pločica pukne
    add(G, box(0.15, 0.016, 0.7), alu, 0, 0.0085, 0); for (const s of [-1, 1]) { add(G, box(0.066, 0.0036, 0.52, 0.001), pad, s * 0.039, 0.0186, 0.01); for (const z of [-0.13, 0.13]) { add(G, box(0.24, 0.012, 0.06), alu, s * 0.195, 0.0105, z); add(G, box(0.232, 0.0036, 0.054, 0.001), pad, s * 0.196, 0.0184, z); } for (const z of [-0.31, 0.31]) add(G, box(0.03, 0.004, 0.05, 0.001), dark, s * 0.05, 0.002, z); }
    const ridge = rod(0.0042, 0.54, 12); ridge.rotateX(Math.PI / 2); add(G, ridge, steel, 0, 0.0172, 0.01);
    // nosači i dvije vodilice
    for (const z of [-0.335, 0.335]) { add(G, box(0.112, 0.052, 0.03, 0.006), red, 0, 0.043, z); for (const x of [-0.035, 0.035]) { const b = rod(0.0065, 0.004, 6); b.rotateX(Math.PI / 2); add(G, b, steel, x, 0.057, z + Math.sign(z) * 0.016); } }
    for (const x of [-0.035, 0.035]) { const r = rod(0.008, 0.67); r.rotateX(Math.PI / 2); add(G, r, chrome, x, 0.057, 0); }
    // graničnik s mjerom na daljem kraju i klizni zaustavljač lijevo
    add(G, box(0.86, 0.02, 0.02), alu, 0, 0.029, FAR - 0.0102); const face = new THREE.PlaneGeometry(0.84, 0.019); face.rotateX(-Math.PI / 2); add(G, face, new THREE.MeshStandardMaterial({ map: ruler(), roughness: 0.55 }), 0, 0.0393, FAR - 0.0102).castShadow = false;
    add(this.stop, box(0.018, 0.026, 0.075), red, -0.009, 0.034, FAR + 0.026); const knob = rod(0.011, 0.014, 10); add(this.stop, knob, dark, -0.009, 0.053, FAR - 0.004); G.add(this.stop);
    // kolica: ležajevi, kotačić od karbida i stopa za lomljenje
    const C = this.car; add(C, box(0.1, 0.026, 0.074, 0.005), dark, 0, 0.06, 0); for (const x of [-0.035, 0.035]) { const b = rod(0.0135, 0.082); b.rotateX(Math.PI / 2); add(C, b, steel, x, 0.057, 0); } for (const x of [-0.017, 0.017]) add(C, box(0.007, 0.03, 0.034), alu, x, 0.081, 0);
    const pin = rod(0.004, 0.05, 12); pin.rotateZ(Math.PI / 2); add(C, pin, steel, 0, PIVOT, 0); G.add(C);
    const A = this.arm; A.position.y = PIVOT; const lever = rod(0.0068, 0.2, 18); lever.rotateX(Math.PI / 2); add(A, lever, chrome, 0, 0, 0.095); const grip = new THREE.CapsuleGeometry(0.0145, 0.112, 6, 20); grip.rotateX(Math.PI / 2); add(A, grip, red, 0, 0, LEVER); for (let i = 0; i < 6; i++) { const q = new THREE.TorusGeometry(0.0146, 0.0011, 6, 20); add(A, q, dark, 0, 0, LEVER - 0.045 + i * 0.018); } C.add(A);
    const w = rod(0.0105, 0.0022, 30); w.rotateZ(Math.PI / 2); this.wheel = add(C, w, steel, 0, TOP_Y + 0.02, 0); for (const s of [-1, 1]) { const f = add(C, box(0.034, 0.007, 0.024, 0.002), dark, s * 0.019, 0.047, 0.05); f.rotation.z = s * 0.16; }
    this.marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf4f1e8, polygonOffset: true, polygonOffsetFactor: -3 }), CELLS_Z * 2); this.marks.frustumCulled = false; G.add(this.marks);
    this.pencil = add(G, new THREE.PlaneGeometry(0.0007, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3a3a3c, transparent: true, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -2 }), 0, TOP_Y + 0.00015, 0); this.pencil.castShadow = false; this.empty();
  }

  /** Nova pločica (ili ostatak nakon prvog reza): `S` je širina preko crte, a `L` duljina reza. */
  load(glaze: THREE.Material, S: number, L: number) { this.clear(); this.glaze = glaze; this.S = S; this.L = L; this.tile = new THREE.Mesh(tileGeometry(S, L), [glaze, glaze, glaze, glaze, glaze, glaze]); this.tile.castShadow = this.tile.receiveShadow = true; this.group.add(this.tile); this.depth.fill(0); this.runs.fill(0); this.open = 0; this.pencil.visible = false; this.marks.visible = true; this.draw(); }
  private clear() { for (const m of [...this.halves, ...(this.tile ? [this.tile] : [])]) { m.removeFromParent(); m.geometry.dispose(); } this.halves = []; this.tile = null; }
  /** Bez pločice na rezaču; `reset` baci i otpad. */
  empty() { this.clear(); this.marks.visible = this.pencil.visible = false; this.z = 0.2; this.lean = 0.28; this.down = 0; }
  reset() { this.empty(); for (const o of [...this.strips.children] as THREE.Mesh[]) { o.removeFromParent(); o.geometry.dispose(); } }
  mark() { this.pencil.visible = true; }
  /** Mjera komada koji ostaje lijevo od crte. */
  size(m: number) { this.m = m; }
  get near() { return FAR + this.L; }
  get cover() { let n = 0; for (const d of this.depth) if (d > 0.4) n++; return n / CELLS_Z; }
  /** Dio crte preko kojeg se išlo previše puta: ondje se glazura kruni. */
  get chewed() { let n = 0; for (const r of this.runs) if (r > 3) n++; return n / CELLS_Z; }
  cell(z: number) { return Math.floor((z - FAR) / this.L * CELLS_Z); }
  /** Kotačić ide od `a` do `b` brzinom `v`; prebrzo preskače. Vraća koliko je novih dijelova zarezano. */
  score(a: number, b: number, v: number) {
    const i0 = this.cell(Math.min(a, b)), i1 = this.cell(Math.max(a, b)); let n = 0; if (i0 === i1) return 0; for (let i = Math.max(0, i0 + 1); i <= Math.min(CELLS_Z - 1, i1); i++) { this.runs[i] = Math.min(9, this.runs[i] + 1); const skip = Math.abs(Math.sin(i * 12.99 + this.runs[i] * 78.2) * 43758.5) % 1; if (skip < (v - 0.75) * 1.6) continue; if (this.depth[i] < 0.4) n++; this.depth[i] = Math.min(1, this.depth[i] + 0.7); } if (n) this.draw(); return n;
  }
  private draw() {
    const { o, marks, L } = this, q = L / CELLS_Z; for (let i = 0; i < CELLS_Z; i++) { const d = this.depth[i], z = FAR + (i + 0.5) * q, r = (k: number) => Math.abs(Math.sin(i * k) * 4375.5) % 1; o.rotation.set(0, 0, 0); o.position.set(0, TOP_Y + 0.0003, z); o.scale.set(d ? 0.0006 + 0.0005 * r(3.1) : 0, 1, d ? q * 1.02 : 0); o.updateMatrix(); marks.setMatrixAt(i, o.matrix); const c = this.runs[i] > 3 ? 1 : 0; o.rotation.y = r(7.7) * 3; o.position.x = (r(5.3) - 0.5) * 0.002; o.scale.set(c * (0.0015 + 0.002 * r(9.1)), 1, c * 0.002); o.updateMatrix(); marks.setMatrixAt(CELLS_Z + i, o.matrix); } marks.instanceMatrix.needsUpdate = true;
  }
  /** Pukne: `wild` 0 je ravno po crti, a prema 1 lom odluta kamo hoće. */
  snap(wild: number) {
    const { S, L, m } = this, N = 24, x0 = -m, x1 = S - m, seed = Math.random() * 9, edge: [number, number][] = []; for (let i = 0; i <= N; i++) { const k = i / N, w = wild * (0.045 * Math.sin(k * 2.6 + seed) * k + 0.012 * Math.sin(k * 11 + seed * 3) + 0.006 * (Math.random() - 0.5)); edge.push([clamp(w + (Math.random() - 0.5) * 0.0005, x0 + 0.008, x1 - 0.004), FAR + k * L]); }
    const make = (pts: [number, number][]) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], -p[1]))), { depth: TILE.thick, bevelEnabled: false }); g.rotateX(-Math.PI / 2); const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + m - S / 2) / TILE.size + 0.5, (p.getZ(i) - FAR - L / 2) / TILE.size + 0.5); const o = new THREE.Mesh(g, [this.glaze, this.bisc]); o.castShadow = o.receiveShadow = true; o.position.y = TOP_Y - TILE.thick; this.group.add(o); return o; };
    this.clear(); this.halves = [make([[x0, FAR], ...edge, [x0, FAR + L]]), make([[x1, FAR], [x1, FAR + L], ...[...edge].reverse()])]; this.marks.visible = this.pencil.visible = false; this.open = 0.0001;
  }
  /** Otpadna traka ode na hrpicu u kutu hodnika. */
  waste() { const o = this.halves[1]; if (!o) return; const n = this.strips.children.length; if (n > 5) { const old = this.strips.children[0] as THREE.Mesh; old.removeFromParent(); old.geometry.dispose(); } o.removeFromParent(); this.halves.pop(); const w = o.geometry.boundingBox ?? (o.geometry.computeBoundingBox(), o.geometry.boundingBox!); o.position.set(2.36 - w.max.x + 0.004 * Math.sin(n * 5), 0.0006 + (n % 6) * (TILE.thick + 0.0008), 3.42 + 0.02 * Math.cos(n * 3)); o.rotation.set(0, 0, 0); this.strips.add(o); }
  /** Sredina drške i smjer poluge u svijetu. */
  grip(p: THREE.Vector3, axis: THREE.Vector3) { axis.set(0, Math.sin(this.lean), Math.cos(this.lean)); p.copy(axis).multiplyScalar(LEVER).add(this.group.position); p.y += PIVOT; p.z += this.z; }
  update(dt: number) {
    const k = 1 - Math.exp(-dt * 12); this.car.position.z = this.z; this.arm.rotation.x = -this.lean; const t = this.tile, y = TOP_Y + 0.0105 + 0.02 * (1 - this.down); this.wheel.position.y = y; this.wheel.rotation.x = this.z / 0.0105; this.stop.position.x += (-this.m - this.stop.position.x) * k;
    if (t) { t.position.set(this.stop.position.x + this.S / 2, TOP_Y - TILE.thick / 2, FAR + this.L / 2); this.pencil.scale.z = this.L; this.pencil.position.z = FAR + this.L / 2; }
    if (this.open && this.halves.length) { this.open = Math.min(1, this.open + dt * 5); const e = this.open * (2 - this.open); this.halves.forEach((h, i) => { const s = i ? 1 : -1; h.position.x = s * 0.0022 * e; h.rotation.z = -s * 0.03 * e; h.position.y = TOP_Y - TILE.thick + 0.0004 * e; }); }
  }
}
