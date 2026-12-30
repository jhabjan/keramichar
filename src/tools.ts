import { SpongeSkin } from './sponge.ts';
import * as THREE from 'three';
import { cloth } from './cloth.ts';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BLADE } from './adhesive.ts';
import type { Held } from './arm.ts';
import { crack, rect } from './debris.ts';
import type { Debris } from './debris.ts';
import type { Tex } from './room.ts';
import { capsule, lump, meshSdf, smin } from './sdf.ts';
import type { Sdf } from './sdf.ts';
import { withRepeat } from './textures.ts';

const shadow = <T extends THREE.Object3D>(o: T): T => { o.traverse(c => { if ((c as THREE.Mesh).isMesh) c.castShadow = c.receiveShadow = true; }); return o; };
const cyl = (r0: number, r1: number, h: number, seg = 32) => new THREE.CylinderGeometry(r0, r1, h, seg);

/** Desna ruka u radnoj rukavici koja drži dršku duž osi X. Palac je na -X, zapešće prema +Z, nadlanica prema +Y. */
export class Hand {
  private glove: THREE.BufferGeometry[]; private wide: THREE.BufferGeometry[]; private loose: THREE.BufferGeometry[];
  private mats: THREE.Material[];
  readonly sleeve: THREE.Material;

  constructor(tex: Tex, low: boolean) {
    // `round`: šaka oko boce, prsti prate valjak polumjera 39 mm kojem je os u točki C
    const C = [0, -0.0215, 0.0173], shape = (round: boolean) => {
    const at = (x: number, r: number, deg: number) => [x, r * Math.sin(deg * Math.PI / 180), r * Math.cos(deg * Math.PI / 180)], on = (x: number, r: number, deg: number) => { const p = at(x, r, deg); return [x, p[1] + C[1], p[2] + C[2]]; };
    const parts: Sdf[] = [];
    const wrist = [0.004, 0.026, 0.1];
    const xs = [-0.031, -0.0095, 0.0115, 0.031], len = [1, 1.06, 1, 0.86], rad = [0.0112, 0.0116, 0.0112, 0.0099];
    const fingers = xs.map((x, i) => {
      const s = len[i], r = rad[i];
      const pts = round ? [on(x, 0.0545, 90), on(x * 1.03, 0.0545, 90 + 34 * s), on(x * 1.02, 0.0545, 90 + 70 * s), on(x, 0.0535, 90 + 98 * s)] : [at(x, 0.036, 62), at(x * 1.03, 0.0305, 118), at(x * 1.02, 0.0275, 118 + 72 * s), at(x, 0.0265, 118 + 128 * s)];
      const seg = [0, 1, 2].map(k => capsule(pts[k], pts[k + 1], r * (1.04 - k * 0.05), r * (0.99 - k * 0.05)));
      parts.push(capsule(pts[0], [x * 0.62 + wrist[0], wrist[1] + 0.002, wrist[2] - 0.022], r * 1.16, 0.0145));
      return (px: number, py: number, pz: number) => smin(smin(seg[0](px, py, pz), seg[1](px, py, pz), 0.005), seg[2](px, py, pz), 0.005);
    });
    const thumbP = round ? [[-0.026, 0.018, 0.07], on(-0.041, 0.0585, 4), on(-0.044, 0.0555, -28), on(-0.039, 0.0535, -54)] : [[-0.026, 0.018, 0.07], [-0.047, 0.006, 0.04], [-0.05, -0.017, 0.018], [-0.043, -0.0275, -0.004]];
    const thumb = [0, 1, 2].map(k => capsule(thumbP[k], thumbP[k + 1], [0.018, 0.0138, 0.0122][k], [0.0142, 0.0124, 0.011][k]));
    const heel = capsule([-0.018, 0.012, 0.062], [0.022, 0.012, 0.066], 0.0165);
    const cuff = capsule([0.004, 0.026, 0.088], [0.004, 0.028, 0.108], 0.0265, 0.0285);
    const f: Sdf = (x, y, z) => {
      let palm = heel(x, y, z);
      for (const p of parts) palm = smin(palm, p(x, y, z), 0.012);
      palm = smin(palm, smin(thumb[0](x, y, z), smin(thumb[1](x, y, z), thumb[2](x, y, z), 0.006), 0.008), 0.014);
      let fi = 1; for (const q of fingers) fi = smin(fi, q(x, y, z), 0.0022);
      let d = smin(palm, fi, 0.007);
      const c = cuff(x, y, z) + 0.0009 * Math.sin(Math.atan2(y - 0.028, x) * 26) * Math.min(1, Math.max(0, (z - 0.1) / 0.01));
      d = smin(d, c, 0.012);
      // nabori tkanine na zglobovima
      return d + 0.0011 * lump(x, y, z, 120) + 0.0007 * Math.sin(z * 420 + 3 * Math.sin(x * 90)) * Math.exp(-(((z - 0.09) / 0.02) ** 2));
    };
    const coat: Sdf = (x, y, z) => Math.max(f(x, y, z) - 0.0009, y * 0.62 + z * 0.78 - 0.0285 + 0.0035 * lump(x, y, z, 75));
    const lo = round ? [-0.075, -0.095, -0.06] : [-0.075, -0.05, -0.05], hi = [0.055, 0.075, 0.15], cell = low ? 0.0032 : 0.0021;
    return [meshSdf(f, lo, hi, cell), meshSdf(coat, lo, hi, cell)]; };
    this.glove = shape(false); this.wide = shape(true);
    // raširena šaka: prsti i palac se odmaknu od valjka, što dalje od dlana to više
    const ss = THREE.MathUtils.smoothstep; for (const g of this.wide) { g.translate(0, -C[1], -C[2]); const p = g.attributes.position, m = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { let y = p.getY(i), z = p.getZ(i), r = Math.hypot(y, z); if (r < 0.0396) { y *= 0.0396 / r; z *= 0.0396 / r; r = 0.0396; p.setY(i, y); p.setZ(i, z); } /* rukavica se spljošti o staklo */ const d = Math.atan2(y, z) * 180 / Math.PI, a = d < -110 ? d + 360 : d, k = 0.036 * ss(a, 88, 195) + 0.03 * (1 - ss(a, -50, 22)) * (1 - ss(r, 0.072, 0.09)); m[i * 3 + 1] = y / r * k; m[i * 3 + 2] = z / r * k; } g.morphAttributes.position = [new THREE.BufferAttribute(m, 3)]; g.morphTargetsRelative = true; }
    // ista šaka na dršci koja se zna i otvoriti: prsti se odmotaju, palac se odmakne
    this.loose = this.glove.map(g0 => { const g = g0.clone(), p = g.attributes.position, m = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i), r = Math.hypot(y, z) || 1e-4, d = Math.atan2(y, z) * 180 / Math.PI, a = d < -110 ? d + 360 : d, k = 0.044 * ss(a, 95, 235) + 0.022 * (1 - ss(a, -40, 25)) * (1 - ss(r, 0.045, 0.065)); m[i * 3 + 1] = y / r * k; m[i * 3 + 2] = z / r * k; } g.morphAttributes.position = [new THREE.BufferAttribute(m, 3)]; g.morphTargetsRelative = true; return g; });
    this.mats = [
      new THREE.MeshStandardMaterial({ ...withRepeat(tex.knit, 9), normalScale: new THREE.Vector2(0.8, 0.8) }),
      new THREE.MeshStandardMaterial({ ...withRepeat(tex.rubber, 7) }),
    ];
    this.sleeve = cloth(new THREE.MeshStandardMaterial({ color: 0x8aa4cc, map: withRepeat(tex.jersey, 9, 9).map, normalMap: withRepeat(tex.jersey, 9, 9).normalMap, normalScale: new THREE.Vector2(0.75, 0.75), roughness: 0.95, side: THREE.DoubleSide }), 'majica');
  }
  /** Šaka koja hvata tanke komade: otvorena je u mirovanju, a morfovi zatvaraju kažiprst i srednjak, prstenjak i mali, palac, te skupljaju zadnja dva prsta. */
  pinch(low: boolean): THREE.Group {
    type P3 = [number, number, number]; const xs = [-0.031, -0.0095, 0.0115, 0.031], len = [0.95, 1.04, 0.99, 0.83], rad = [0.0111, 0.0114, 0.0111, 0.0098], M: [number, number] = [0.047, 0.045];
    // lanac u ravnini YZ: smjerovi članaka u stupnjevima, 0 je naprijed, pozitivno gore
    const chain = (i: number, spread: number, deg: number[], back = 0): P3[] => { const L = [0.037, 0.026, 0.0215], out: P3[] = [[xs[i], M[0] - (i === 3 ? 0.004 : 0), M[1] + (i === 3 ? 0.004 : 0) + back]]; deg.forEach((g, k) => { const [, y, z] = out[k], a = g * Math.PI / 180; out.push([xs[i] * (1 + (spread - 1) * (k + 1) / 3), y + L[k] * len[i] * Math.sin(a), z - L[k] * len[i] * Math.cos(a)]); }); return out; };
    const open = [0, 1, 2, 3].map(i => chain(i, 1.2, [20, -14, -40])), shut = [0, 1, 2, 3].map(i => chain(i, 0.86, [3, -47, -93])), curl = [0, 1, 2, 3].map(i => chain(i, 0.95, [-28, -112, -172]));
    const tOpen: P3[] = [[-0.024, 0.026, 0.074], [-0.043, 0.014, 0.05], [-0.05, 0.007, 0.024], [-0.045, 0.003, 0.0]], tShut: P3[] = [[-0.024, 0.026, 0.074], [-0.036, 0.007, 0.051], [-0.029, -0.0075, 0.029], [-0.014, -0.0135, 0.0095]], tr = [0.018, 0.0138, 0.0122, 0.0108];
    interface Bone { f: Sdf; a: P3; b: P3; chain: number; k: number } const bones: Bone[] = [], palmParts: Sdf[] = [];
    open.forEach((p, i) => { const r = rad[i]; for (let k = 0; k < 3; k++) bones.push({ f: capsule(p[k], p[k + 1], r * (1.04 - k * 0.05), r * (0.99 - k * 0.05)), a: p[k], b: p[k + 1], chain: i, k }); palmParts.push(capsule(p[0], [xs[i] * 0.62 + 0.004, 0.03, 0.08], r * 1.18, 0.0145)); });
    for (let k = 0; k < 3; k++) bones.push({ f: capsule(tOpen[k], tOpen[k + 1], tr[k], tr[k + 1]), a: tOpen[k], b: tOpen[k + 1], chain: 4, k });
    const heel = capsule([-0.018, 0.018, 0.074], [0.022, 0.02, 0.076], 0.0165), cuff = capsule([0.004, 0.026, 0.088], [0.004, 0.028, 0.108], 0.0265, 0.0285), still: Sdf = (x, y, z) => { let d = Math.min(heel(x, y, z), cuff(x, y, z)); for (const q of palmParts) d = Math.min(d, q(x, y, z)); return d; };
    const f: Sdf = (x, y, z) => {
      let palm = heel(x, y, z); for (const q of palmParts) palm = smin(palm, q(x, y, z), 0.012); let d = palm;
      for (let c = 0; c < 5; c++) { const o = c * 3, e = smin(smin(bones[o].f(x, y, z), bones[o + 1].f(x, y, z), 0.005), bones[o + 2].f(x, y, z), 0.005); d = smin(d, e, c === 4 ? 0.013 : 0.007); }
      d = smin(d, cuff(x, y, z) + 0.0009 * Math.sin(Math.atan2(y - 0.028, x) * 26) * Math.min(1, Math.max(0, (z - 0.1) / 0.01)), 0.012);
      return d + 0.0011 * lump(x, y, z, 120) + 0.0007 * Math.sin(z * 420 + 3 * Math.sin(x * 90)) * Math.exp(-(((z - 0.09) / 0.02) ** 2));
    };
    // guma je s donje strane prstiju i na jagodicama, a nadlanica ostaje pletena
    const under: Sdf = (x, y, z) => { let best = 9, s = y - 0.024; for (const b of bones) { const d = b.f(x, y, z); if (d > best) continue; best = d; if (b.chain === 4) { s = 0.0015 - (x - b.a[0]) * 0.55 - 0.3 * (b.k + 1) * 0.01; continue; } const uy = b.b[1] - b.a[1], uz = b.b[2] - b.a[2], l = Math.hypot(uy, uz), t = ((y - b.a[1]) * uy + (z - b.a[2]) * uz) / l; s = ((y - b.a[1]) * -uz + (z - b.a[2]) * uy) / l - 0.002 - (b.k === 2 ? Math.max(0, t) * 0.55 : 0); } return best < still(x, y, z) + 0.002 ? s : y - 0.026; };
    const coat: Sdf = (x, y, z) => Math.max(f(x, y, z) - 0.0009, 0.7 * under(x, y, z) + 0.0022 * lump(x, y, z, 75)), lo = [-0.075, -0.03, -0.06], hi = [0.06, 0.085, 0.15], cell = low ? 0.0032 : 0.0021;
    // svaki vrh pločastog modela slijedi najbliže članke, a na zglobovima se dva članka stope
    const V = (p: P3) => new THREE.Vector3(...p), rot = (a: P3, b: P3, c: P3, d: P3) => new THREE.Quaternion().setFromUnitVectors(V(b).sub(V(a)).normalize(), V(d).sub(V(c)).normalize());
    const bend = (geo: THREE.BufferGeometry, to: (c: number) => P3[] | null) => {
      const p = geo.attributes.position, out = new Float32Array(p.count * 3), v = new THREE.Vector3(), w = new THREE.Vector3(), sum = new THREE.Vector3(), Q = bones.map(b => { const t = to(b.chain); return t && { q: rot(b.a, b.b, t[b.k], t[b.k + 1]), a: V(b.a), c: V(t[b.k]) }; });
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const ds = bones.map(b => b.f(v.x, v.y, v.z)), d0 = still(v.x, v.y, v.z), m = Math.min(d0, ...ds); let W = Math.exp(-(d0 - m) / 0.0024); sum.copy(v).multiplyScalar(W); bones.forEach((_, j) => { const e = Math.exp(-(ds[j] - m) / 0.0024); if (e < 1e-3) return; const T = Q[j]; if (T) w.copy(v).sub(T.a).applyQuaternion(T.q).add(T.c); else w.copy(v); sum.addScaledVector(w, e); W += e; }); sum.multiplyScalar(1 / W).sub(v).toArray(out, i * 3); }
      const g = geo.clone(), q = g.attributes.position; for (let i = 0; i < q.count; i++) q.setXYZ(i, p.getX(i) + out[i * 3], p.getY(i) + out[i * 3 + 1], p.getZ(i) + out[i * 3 + 2]); g.computeVertexNormals(); const n0 = geo.attributes.normal, n1 = g.attributes.normal, nd = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { nd[i * 3] = n1.getX(i) - n0.getX(i); nd[i * 3 + 1] = n1.getY(i) - n0.getY(i); nd[i * 3 + 2] = n1.getZ(i) - n0.getZ(i); }
      return [new THREE.BufferAttribute(out, 3), new THREE.BufferAttribute(nd, 3)];
    };
    const G = new THREE.Group(); [f, coat].forEach((s, i) => { const geo = meshSdf(s, lo, hi, cell), T = [(c: number) => c < 2 ? shut[c] : null, (c: number) => c === 2 || c === 3 ? shut[c] : null, (c: number) => c === 4 ? tShut : null, (c: number) => c === 2 || c === 3 ? curl[c] : null].map(t => bend(geo, t)); geo.morphAttributes.position = T.map(t => t[0]); geo.morphAttributes.normal = T.map(t => t[1]); geo.morphTargetsRelative = true; const m = new THREE.Mesh(geo, this.mats[i]); m.frustumCulled = false; G.add(m); });
    return shadow(G);
  }
  make(kind: 'fist' | 'wide' | 'loose' = 'fist'): THREE.Group { const g = new THREE.Group(); (kind === 'wide' ? this.wide : kind === 'loose' ? this.loose : this.glove).forEach((geo, i) => g.add(new THREE.Mesh(geo, this.mats[i]))); return shadow(g); }
}

/** Gola šaka u rukavici, za hvatanje ruba pločice. */
export function makeGrab(hand: Hand): Tool { const root = new THREE.Group(), h = hand.make(); root.add(h); return held(root, h, -0.9, 0.7); }

/** Ruka koja kupi krhotine. `set`: koliko su stisnuti prsti i palac (0 otvoreno, 1 stisnuto) i koliko je komad malen pa zadnja dva prsta miruju skupljena. */
export function makePinch(hand: Hand, low: boolean): Tool & { set: (fingers: number, thumb: number, small: number) => void } {
  const root = new THREE.Group(), h = hand.pinch(low); root.add(h);
  return { ...held(root, h, -0.3, 0.3), set: (a, b, small) => { for (const m of h.children as THREE.Mesh[]) { const q = m.morphTargetInfluences!; q[0] = a; q[1] = a * (1 - small); q[2] = b; q[3] = small * (0.55 + 0.45 * a); } } };
}

export type Tool = Held & { root: THREE.Group };
const held = (root: THREE.Group, glove: THREE.Object3D, lo: number, hi: number): Tool => ({ root, glove, base: glove.quaternion.clone(), range: [lo, hi], turn: 0 });

const steelMat = (tex: Tex) => { const q = withRepeat(tex.steel, 4.3); return new THREE.MeshStandardMaterial({ ...q, metalnessMap: q.roughnessMap, metalness: 1, side: THREE.DoubleSide }); };
export function makeTrowel(tex: Tex, hand: Hand, mortar: THREE.Material, low: boolean): Tool & { lump: THREE.Object3D } {
  const root = new THREE.Group(), shape = new THREE.Shape(), hw = BLADE / 2;
  shape.moveTo(-hw, 0);
  for (let i = 0; i < 14; i++) { const x = -hw + i * 0.02; shape.lineTo(x, 0.01); shape.lineTo(x + 0.01, 0.01); shape.lineTo(x + 0.01, 0); shape.lineTo(x + 0.02, 0); }
  shape.lineTo(hw, 0.118); shape.lineTo(hw - 0.004, 0.122); shape.lineTo(-hw + 0.004, 0.122); shape.closePath();
  const plate = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.0008, bevelEnabled: false }), steelMat(tex)); root.add(plate);
  const alu = new THREE.MeshStandardMaterial({ color: 0xb9bbbb, metalness: 1, roughness: 0.42, normalMap: tex.steel.normalMap });
  const rib = new THREE.Mesh(new RoundedBoxGeometry(0.235, 0.022, 0.007, 2, 0.002), alu); rib.position.set(0, 0.066, 0.004); root.add(rib);
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.082, 0.066, 0.004), new THREE.Vector3(s * 0.082, 0.066, 0.028), new THREE.Vector3(s * 0.077, 0.066, 0.042), new THREE.Vector3(s * 0.062, 0.066, 0.044)]), 20, 0.0052, 10), alu); root.add(post);
    for (const q of [0, 1]) { const rv = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 10, 8), alu); rv.scale.z = 0.4; rv.position.set(s * (0.03 + q * 0.065), 0.066, -0.0004); root.add(rv); }
  }
  const pts = [[0, -0.068], [0.011, -0.068], [0.0135, -0.064], [0.0145, -0.045], [0.0168, -0.01], [0.0165, 0.02], [0.0142, 0.05], [0.0128, 0.064], [0.0105, 0.068], [0, 0.068]].map(p => new THREE.Vector2(p[0], p[1]));
  const handle = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), new THREE.MeshStandardMaterial({ ...withRepeat(tex.wood, 1, 1, 0, 0, Math.PI / 2) }));
  handle.rotation.z = Math.PI / 2; handle.position.set(0, 0.066, 0.044); root.add(handle);
  // masa na gleteru
  const lumpMesh = new THREE.Mesh(meshSdf((x, y, z) => {
    const q = Math.hypot(x / 0.125, (y - 0.03) / 0.034, z / 0.026);
    return Math.max((q - 1) * 0.024 + 0.0055 * lump(x, y, z, 58) + 0.0022 * lump(x, y, z, 150), z - 0.001);
  }, [-0.15, -0.012, -0.04], [0.15, 0.08, 0.004], low ? 0.005 : 0.0031), mortar);
  root.add(lumpMesh);
  const h = hand.make(); h.position.set(0, 0.066, 0.046);
  // desna šaka: nadlanica gore, prsti između drške i lima, palac lijevo
  h.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0))); root.add(h); shadow(root);
  return { ...held(root, h, -1.1, 0.57), slack: 0.5, lump: lumpMesh };
}

/** Gumeni čekić; ishodište je točka udarca. `swing` se okreće oko šake. */
export function makeHammer(tex: Tex, hand: Hand): Tool & { swing: THREE.Group } {
  const root = new THREE.Group(), swing = new THREE.Group(); root.add(swing);
  const grip = new THREE.Vector3(0, 0.05, 0.255); swing.position.copy(grip);
  const inner = new THREE.Group(); inner.position.copy(grip).negate(); swing.add(inner);
  const rub = new THREE.MeshStandardMaterial({ color: 0x1d1c1b, roughness: 0.78, normalMap: tex.rubber.normalMap, normalScale: new THREE.Vector2(0.18, 0.18) });
  const prof = [[0, 0], [0.026, 0], [0.0285, 0.0025], [0.029, 0.02], [0.0265, 0.036], [0.0265, 0.064], [0.029, 0.08], [0.0285, 0.0975], [0.026, 0.1], [0, 0.1]].map(p => new THREE.Vector2(p[0], p[1]));
  inner.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 48), rub));
  const hp = [[0, 0], [0.0115, 0], [0.0125, 0.03], [0.0118, 0.12], [0.0145, 0.2], [0.0158, 0.26], [0.0135, 0.31], [0, 0.314]].map(p => new THREE.Vector2(p[0], p[1]));
  const wood = new THREE.Mesh(new THREE.LatheGeometry(hp, 28), new THREE.MeshStandardMaterial({ ...withRepeat(tex.wood, 1, 1, 0, 0, Math.PI / 2) }));
  wood.rotation.x = Math.PI / 2; wood.scale.x = 0.82; wood.position.y = 0.05; wood.position.z = -0.018; inner.add(wood);
  const h = hand.make(); h.position.copy(grip);
  h.rotation.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0.94, -0.34, 0).normalize(), new THREE.Vector3(0.34, 0.94, 0).normalize()));
  inner.add(h); shadow(root);
  return { ...held(root, h, -1.5, 1.2), swing };
}

/** Vakuumska hvataljka: ishodište je na gornjoj plohi pločice. */
export function makeSucker(hand: Hand): Tool {
  const root = new THREE.Group();
  const rub = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.42 }), body = new THREE.MeshStandardMaterial({ color: 0xc23a12, roughness: 0.4 });
  for (const s of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.012], [0.03, 0.011], [0.05, 0.004], [0.058, 0], [0.058, 0.002], [0.05, 0.009], [0.034, 0.018], [0.02, 0.021], [0, 0.021]].map(p => new THREE.Vector2(p[0], p[1])), 48), rub);
    c.position.x = s * 0.072; root.add(c);
    const post = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.044, 0.032, 3, 0.006), body); post.position.set(s * 0.072, 0.042, 0); root.add(post);
  }
  const bar = new THREE.Mesh(cyl(0.0145, 0.0145, 0.12), body); bar.rotation.z = Math.PI / 2; bar.position.y = 0.055; root.add(bar);
  const h = hand.make(); h.position.y = 0.055; h.rotation.x = -0.18; root.add(h); shadow(root);
  return held(root, h, -1.0, 0.45);
}

/** Libela: `tilt` je nagib u m po m duž njezine osi X. */
/** Udubina na libeli: mjesto po dužini i dubina od 0 do 1. */
export interface Dent { x: number; d: number }
export function makeLevel(tex: Tex): { root: THREE.Group; setTilt: (t: number) => void; setBroken: (b: boolean) => void; bend: (dents: Dent[], caps: number) => void; shatter: (to: Debris, x: number, z: number, power: number) => void } {
  const root = new THREE.Group(), L = 0.38, W = 0.024, H = 0.052;
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd9a106, roughness: 0.38, normalMap: tex.steel.normalMap, normalScale: new THREE.Vector2(0.3, 0.3) });
  const black = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.6 });
  // I-profil s otvorom za libelu u sredini
  for (const y of [0.004, H - 0.004]) { const m = new THREE.Mesh(new RoundedBoxGeometry(L, 0.008, W, 2, 0.0015), yellow); m.position.y = y; if (y > 0.02) { for (const s of [-1, 1]) { const q = m.clone(); q.geometry = new RoundedBoxGeometry(L / 2 - 0.034, 0.008, W, 2, 0.0015); q.position.x = s * (L / 4 + 0.017); root.add(q); } } else root.add(m); }
  for (const s of [-1, 1]) {
    const web = new THREE.Mesh(new THREE.BoxGeometry(L / 2 - 0.036, H - 0.012, 0.009), yellow); web.position.set(s * (L / 4 + 0.016), H / 2, 0); root.add(web);
    const cap = new THREE.Mesh(new RoundedBoxGeometry(0.01, H + 0.002, W + 0.002, 2, 0.003), black); cap.position.set(s * L / 2, H / 2, 0); root.add(cap);
  }
  const block = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.02, W - 0.002, 2, 0.003), black); block.position.y = 0.02; root.add(block);
  const vial = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.046, 8, 24), new THREE.MeshPhysicalMaterial({ color: 0xb8e000, emissive: 0x4a5c00, roughness: 0.04, transparent: true, opacity: 0.72 }));
  vial.rotation.z = Math.PI / 2; vial.position.y = 0.041; root.add(vial);
  for (const s of [-1, 1]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0087, 0.00045, 6, 32), black); ring.rotation.y = Math.PI / 2; ring.position.set(s * 0.0088, 0.041, 0); root.add(ring); }
  const bub = new THREE.Mesh(new THREE.CapsuleGeometry(0.0046, 0.0085, 6, 16), new THREE.MeshPhysicalMaterial({ color: 0xf4ffd0, emissive: 0x9ab030, emissiveIntensity: 0.7, roughness: 0.05 }));
  bub.rotation.z = Math.PI / 2; bub.position.y = 0.0445; bub.renderOrder = 2; root.add(bub); shadow(root); vial.castShadow = false;
  // razbijena ampula: krhotine i prolivena tekućina
  const wreck = new THREE.Group(), glass = new THREE.MeshPhysicalMaterial({ color: 0xe4f2c0, roughness: 0.05, transparent: true, opacity: 0.6, side: THREE.DoubleSide });
  for (let i = 0; i < 16; i++) { const q = new THREE.Mesh(new THREE.TetrahedronGeometry(0.0022 + (i * 7 % 5) * 0.0009), glass), a = i * 2.4; q.position.set(Math.cos(a) * (0.012 + i * 0.0021), i % 3 ? 0.0015 : 0.034, Math.sin(a) * (0.008 + i * 0.0017)); q.rotation.set(i, i * 2, i * 3); q.scale.y = 0.35; wreck.add(q); }
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshPhysicalMaterial({ color: 0xa7cf10, roughness: 0.04, transparent: true, opacity: 0.55, depthWrite: false })), pp = pool.geometry.attributes.position;
  for (let i = 1; i < pp.count; i++) { const a = Math.atan2(pp.getY(i), pp.getX(i)), r = 0.027 + 0.008 * Math.sin(a * 3 + 1) + 0.004 * Math.sin(a * 7); pp.setXY(i, Math.cos(a) * r * 1.5, Math.sin(a) * r); }
  pool.rotation.x = -Math.PI / 2; pool.position.set(0.012, 0.0006, 0.018); wreck.add(pool); wreck.visible = false; root.add(wreck);
  // iskrivljeni profil: isti dijelovi, ali gusto podijeljeni po dužini da se mogu saviti
  const whole = root.children.filter(o => o !== wreck && o !== bub && o !== vial) as THREE.Mesh[], capsOf = whole.filter(o => o.material === black && Math.abs(o.position.x) > 0.1), bent = new THREE.Group(); bent.visible = false; root.add(bent);
  const bars: { x: number; y: number; w: number; h: number; d: number; mat: THREE.Material }[] = [{ x: 0, y: 0.004, w: L, h: 0.008, d: W, mat: yellow }]; for (const q of [-1, 1]) bars.push({ x: q * (L / 4 + 0.017), y: H - 0.004, w: L / 2 - 0.034, h: 0.008, d: W, mat: yellow }, { x: q * (L / 4 + 0.016), y: H / 2, w: L / 2 - 0.036, h: H - 0.012, d: 0.009, mat: yellow }); bars.push({ x: 0, y: 0.02, w: 0.07, h: 0.02, d: W - 0.002, mat: black });
  const warp = (p: THREE.Vector3, dents: Dent[]) => { let crush = 0, lift = 0, side = 0, low = 9; for (const { x, d } of dents) { const u = p.x - x, g = Math.exp(-((u / 0.026) ** 2)); crush += d * g; lift += 0.17 * d * Math.max(0, Math.sqrt(u * u + 0.0002) - 0.014); side += d * 0.012 * Math.exp(-((u / 0.05) ** 2)) * Math.sin(x * 90 + 1); } for (let i = 0; i <= 20; i++) { let l = 0; for (const { x, d } of dents) { const u = (i / 20 - 0.5) * L - x; l += 0.17 * d * Math.max(0, Math.sqrt(u * u + 0.0002) - 0.014); } low = Math.min(low, l); } const k = Math.min(0.78, crush); p.z += side * (p.y / H) + (p.z > 0 ? 1 : -1) * 0.004 * k * (Math.abs(p.z) > 0.006 ? 1 : 0.4); p.y = p.y * (1 - k) + lift - low; return p; };
  const setBent = (dents: Dent[], caps: number) => {
    const on = dents.length > 0; bent.visible = on; for (const o of whole) o.visible = !on; for (const o of bent.children) (o as THREE.Mesh).geometry.dispose(); bent.clear(); if (!on) return; const v = new THREE.Vector3();
    for (const b of bars) { const g = new THREE.BoxGeometry(b.w, b.h, b.d, Math.ceil(b.w / 0.005), b.h > 0.02 ? 8 : 1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { warp(v.fromBufferAttribute(p, i).add(new THREE.Vector3(b.x, b.y, 0)), dents); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); bent.add(new THREE.Mesh(g, b.mat)); }
    capsOf.forEach((c, i) => { if (i >= caps) return; const m = new THREE.Mesh(c.geometry.clone(), black), a = warp(new THREE.Vector3(c.position.x, 0, 0), dents), b2 = warp(new THREE.Vector3(c.position.x, H, 0), dents); m.position.set(c.position.x, (a.y + b2.y) / 2, 0); let sl = 0; for (const { x, d } of dents) sl += 0.17 * d * Math.sign(c.position.x - x); m.rotation.z = sl; bent.add(m); }); shadow(bent);
  };
  const steelCut = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, metalness: 0.9, roughness: 0.42 });
  const shatterTo = (to: Debris, hx: number, hz: number, power: number) => {
    bent.visible = false; for (const o of whole) o.visible = false; root.updateMatrixWorld(true); const hit = root.worldToLocal(new THREE.Vector3(hx, 0, hz)), rnd = Math.random, fling = (p: THREE.Vector3, k = 1) => { const a = p.clone().sub(hit).setY(0); if (a.lengthSq() < 1e-6) a.set(rnd() - 0.5, 0, rnd() - 0.5); return [a.normalize().applyQuaternion(root.quaternion).multiplyScalar((0.15 + 0.55 * rnd()) * (0.5 + power) * k).setY((0.3 + 0.9 * rnd()) * k), new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(18 * k)] as const; };
    const slab = (x: number, y: number, w: number, d: number, t: number, flat: boolean, mat: THREE.Material, core: THREE.Material, n: number) => { const e = flat ? new THREE.Euler(-Math.PI / 2, 0, 0) : new THREE.Euler(), m = new THREE.Matrix4().makeRotationFromEuler(e); for (const poly of crack(rect(w, d), n, [Math.max(-w / 2, Math.min(w / 2, hit.x - x)), 0], rnd)) { const at = new THREE.Vector3(); const b = to.addPlate(poly, [0, 0], t, { skin: mat, core }, (o, c) => { at.set(c[0], c[1], 0).applyMatrix4(m).add(new THREE.Vector3(x, y, 0)); o.position.copy(at).applyMatrix4(root.matrixWorld); o.quaternion.setFromEuler(e).premultiply(root.quaternion); }, new THREE.Vector3(), new THREE.Vector3()); const [v, w2] = fling(at); b.v.copy(v); b.w.copy(w2); } };
    slab(0, 0.004, L, W, 0.006, true, yellow, steelCut, 4); for (const q of [-1, 1]) { slab(q * (L / 4 + 0.017), H * 0.5, L / 2 - 0.034, W, 0.006, true, yellow, steelCut, 2); slab(q * (L / 4 + 0.016), H * 0.35, L / 2 - 0.036, H * 0.6, 0.005, false, yellow, steelCut, 3); }
    slab(0, 0.02, 0.07, 0.02, 0.012, true, black, black, 2); capsOf.forEach(c => { const m = c.clone(); m.visible = true; const p = new THREE.Vector3(c.position.x, 0.02, 0), [v, w2] = fling(p, 1.2); m.position.copy(p).applyMatrix4(root.matrixWorld); m.quaternion.copy(root.quaternion); to.add(m, [0.005, (H + 0.002) / 2, (W + 0.002) / 2], v, w2); });
    for (let i = 0; i < 9; i++) { const p = new THREE.Vector3((rnd() - 0.5) * 0.05, 0.03, (rnd() - 0.5) * 0.03), [v, w2] = fling(p, 1.3); to.addPlate(crack(rect(0.009, 0.006), 2, [0, 0], rnd)[0], [0, 0], 0.0009, { skin: glass, core: glass }, o => { o.position.copy(p).applyMatrix4(root.matrixWorld); o.rotation.set(rnd() * 3, rnd() * 3, 0); }, v, w2); }
  };
  return { root, bend: setBent, shatter: shatterTo, setBroken: v => { wreck.visible = v; bub.visible = vial.visible = !v; }, setTilt: t => { bub.position.x = Math.max(-0.021, Math.min(0.021, t * 2.6)); } };
}

/** Gumena gladilica za fugiranje; ishodište je sredina donjeg ruba. */
export function makeFloat(tex: Tex, hand: Hand, paste: THREE.Material): Tool & { mass: (l: number, tilt: number, turn: number, bias: number) => void } {
  const root = new THREE.Group();
  const rub = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.012, 0.095, 3, 0.002), new THREE.MeshStandardMaterial({ color: 0x3f7a4b, roughness: 0.7, normalMap: tex.rubber.normalMap, normalScale: new THREE.Vector2(0.2, 0.2) })); rub.position.y = 0.0062;
  const back = new THREE.Mesh(new RoundedBoxGeometry(0.236, 0.005, 0.09, 2, 0.0015), new THREE.MeshStandardMaterial({ color: 0xbfc0bd, roughness: 0.45 })); back.position.y = 0.0145; root.add(rub, back);
  const plastic = new THREE.MeshStandardMaterial({ color: 0x20242a, roughness: 0.5 });
  const bar = new THREE.Mesh(cyl(0.0145, 0.0145, 0.13), plastic); bar.rotation.z = Math.PI / 2; bar.position.y = 0.058; root.add(bar);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new RoundedBoxGeometry(0.016, 0.048, 0.028, 2, 0.005), plastic); p.position.set(s * 0.062, 0.038, 0); root.add(p); }
  // klin mase između gume i pločice: presjek raste s količinom, prednja strana je valovita i kotrlja se
  const NX = 44, NP = 11, W = 0.114, pos = new THREE.BufferAttribute(new Float32Array((NX + 1) * NP * 3), 3), uv = new Float32Array((NX + 1) * NP * 2), idx: number[] = [], geo = new THREE.BufferGeometry(), wedge = new THREE.Mesh(geo, paste);
  for (let i = 0; i <= NX; i++) for (let j = 0; j < NP; j++) { const k = i * NP + j; uv[k * 2] = i / NX * 1.1; uv[k * 2 + 1] = j / NP * 0.3; if (i < NX && j < NP - 1) idx.push(k, k + 1, k + NP, k + 1, k + NP + 1, k + NP); }
  geo.setAttribute('position', pos); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx); wedge.frustumCulled = false; const both = paste.clone(); both.onBeforeCompile = paste.onBeforeCompile; both.customProgramCacheKey = paste.customProgramCacheKey; both.side = THREE.DoubleSide; wedge.material = both; root.add(wedge); let key = '';
  /** `l` litre, `tilt` nagib oko osi X, `roll` prijeđeni put, `bias` koliko je masa na lijevom kraju. */
  const mass = (l: number, tilt: number, turn: number, bias: number) => {
    const a = Math.max(0.16, Math.abs(tilt)), s = tilt > 0 ? -1 : 1, k2 = [l.toFixed(4), tilt.toFixed(3), turn.toFixed(3), bias.toFixed(2)].join(); wedge.visible = l > 0.0015; if (k2 === key || !wedge.visible) return; key = k2;
    const L0 = Math.min(0.088, Math.sqrt(2 * l / 1000 / (2 * W) / Math.tan(Math.min(1.1, a)) * 2.3)) * Math.min(1, Math.abs(tilt) / 0.12);
    for (let i = 0; i <= NX; i++) {
      const x = (i / NX * 2 - 1) * W, e = Math.abs(x) / W, end = Math.sqrt(Math.max(0, 1 - ((e - 0.72) / 0.28) ** 2 * (e > 0.72 ? 1 : 0))), b = Math.max(0, 1 - bias * x / W * 1.1), L = L0 * Math.sqrt(b) * (0.25 + 0.75 * end) * (1 + 0.2 * lump(x, turn * 0.35, 0.1, 30));
      for (let j = 0; j < NP; j++) {
        // od ruba po pločici naprijed, pa u luku gore do gume
        const q = j / (NP - 1), g = q * a, r = L * (1 + 0.16 * Math.sin(Math.PI * q) + 0.2 * lump(x, q * 0.07 + turn, 0.2, 62) + 0.08 * lump(x, q * 0.09 + turn, 0.6, 170)), py = -r * Math.sin(a - g), pz = s * (r * Math.cos(a - g) - 0.0475);
        pos.setXYZ(i * NP + j, x, py + 0.0004, pz);
      }
    }
    pos.needsUpdate = true; geo.computeVertexNormals();
  };
  const h = hand.make(); h.position.y = 0.058; h.rotation.x = -0.15; root.add(h); shadow(root);
  return { ...held(root, h, -1.25, 0.8), mass };
}

export function makeSponge(hand: Hand, tex: Tex, low: boolean): Tool & { skin: SpongeSkin } {
  const root = new THREE.Group();
  const g = meshSdf((x, y, z) => {
    const q = [Math.abs(x) - 0.072, Math.abs(y - 0.026) - 0.018, Math.abs(z) - 0.045];
    const pinch = 0.008 * Math.exp(-(x * x) / 0.0016) * Math.max(0, y - 0.02) / 0.02;
    return Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) + Math.min(0, Math.max(...q)) - 0.008 + pinch + 0.0016 * lump(x, y, z, 260);
  }, [-0.09, -0.004, -0.06], [0.09, 0.06, 0.06], low ? 0.0045 : 0.0028);
const mat = new THREE.MeshStandardMaterial({ color: 0xe0a83a, roughness: 0.95, normalMap: withRepeat(tex.mortar, 7).normalMap, normalScale: new THREE.Vector2(2.4, 2.4) }), skin = new SpongeSkin(mat); root.add(new THREE.Mesh(g, mat));
  const h = hand.make(); h.position.set(0, 0.068, 0.004); h.rotation.x = -0.12; root.add(h); shadow(root);
  return Object.assign(held(root, h, -1.0, 0.45), { skin });
}

/** Krpa skupljena u šaci; ponaša se kao spužva, samo je platno. */
export function makeRag(hand: Hand, g: THREE.BufferGeometry, m: THREE.Material, skin: SpongeSkin): ReturnType<typeof makeSponge> {
  const root = new THREE.Group(), o = new THREE.Mesh(g, m); o.frustumCulled = false; root.add(o); const h = hand.make(); h.position.set(0, 0.066, 0.004); h.rotation.x = -0.12; root.add(h); shadow(root); return Object.assign(held(root, h, -1.0, 0.45), { skin });
}

/** Šaka na uspravnoj dršci: palac gore, zapešće prema igraču. */
const pole = (h: THREE.Object3D) => h.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)));
/** Obujam vrča (l) i nagib pri kojem voda dođe točno do izljeva kad je u njemu `l` litara. */
export const JUG = 1.85, jugTilt = (l: number) => { const half = JUG / 2, k = 0.17 / (2 * 0.062); return l >= half ? Math.atan((JUG - l) / half * k) : Math.atan(k) + (1.72 - Math.atan(k)) * Math.pow(1 - l / half, 1.3); };
/** Mjerni vrč od 2 l; ishodište je u šaci, izljev lijevo. */
export function makeJug(hand: Hand): Tool & { lip: THREE.Object3D; fill: (l: number) => void } {
  const root = new THREE.Group(), R = 0.062, H = 0.17, cx = -R - 0.032, clear = new THREE.MeshPhysicalMaterial({ color: 0xe8f0f2, roughness: 0.12, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }), prof = [[0, -H / 2], [R * 0.86, -H / 2], [R * 0.9, -H / 2 + 0.005], [R, H / 2], [R * 1.05, H / 2 + 0.003]].map(p => new THREE.Vector2(p[0], p[1]));
  const g = new THREE.LatheGeometry(prof, 48), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, -x), k = Math.max(0, (y - 0.04) / (H / 2 - 0.04)); p.setX(i, x - 0.018 * Math.exp(-((a / 0.3) ** 2)) * k); } g.computeVertexNormals(); const jug = new THREE.Mesh(g, clear); jug.position.x = cx; root.add(jug);
  // voda u vrču: stupci od dna do vodoravne ravnine, koliko god vrč bio nagnut
  const NR = 9, NA = 40, M = NR * NA + 1, wg = new THREE.BufferGeometry(), wp = new THREE.BufferAttribute(new Float32Array(M * 2 * 3), 3), ix: number[] = [], cols: [number, number, number][] = [[0, 0, 0.0001]];
  for (let i = 1; i <= NR; i++) for (let j = 0; j < NA; j++) { const r = i / NR * R * 0.93, a = j / NA * Math.PI * 2; cols.push([Math.cos(a) * r, Math.sin(a) * r, i / NR * (i === NR ? 0.5 : 1)]); }
  const id = (i: number, j: number) => i === 0 ? 0 : 1 + (i - 1) * NA + j % NA; for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = id(i, j), b = id(i, j + 1), c = id(i + 1, j), d = id(i + 1, j + 1); ix.push(a, d, c, a + M, c + M, d + M); if (i) ix.push(a, b, d, a + M, d + M, b + M); else continue; } for (let j = 0; j < NA; j++) { const a = id(NR, j), b = id(NR, j + 1); ix.push(a, b, b + M, a, b + M, a + M); }
  wg.setAttribute('position', wp); wg.setIndex(ix); const wat = new THREE.Mesh(wg, new THREE.MeshPhysicalMaterial({ color: 0xa6c9d2, roughness: 0.03, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide })); wat.position.x = cx; wat.frustumCulled = false; root.add(wat); const wsum = cols.reduce((q, c) => q + c[2], 0), up = new THREE.Vector3(), wq = new THREE.Quaternion();
  const level = (l: number) => {
    wat.visible = l > 0.01; if (!wat.visible) return; root.getWorldQuaternion(wq).invert(); up.set(0, 1, 0).applyQuaternion(wq); const lo = -H / 2 + 0.003, hi = H / 2 - 0.001, ny = Math.abs(up.y) < 0.02 ? 0.02 * (Math.sign(up.y) || 1) : up.y, want = Math.min(0.99, l / JUG), at = (d: number, c: [number, number, number]) => Math.min(hi, Math.max(lo, (d - up.x * c[0] - up.z * c[1]) / ny));
    let a = -0.2, b = 0.2; for (let k = 0; k < 22; k++) { const d = (a + b) / 2; let v = 0; for (const c of cols) { const y = at(d, c); v += c[2] * (ny > 0 ? y - lo : hi - y); } if (v / wsum / (hi - lo) > want) b = d; else a = d; }
    cols.forEach((c, k) => { const y = at((a + b) / 2, c); wp.setXYZ(k, c[0], ny > 0 ? y : hi, c[1]); wp.setXYZ(k + M, c[0], ny > 0 ? lo : y, c[1]); }); wp.needsUpdate = true; wg.computeVertexNormals();
  };
  // crvena mjerna skala, crtica svaka 0,1 l
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const q = c.getContext('2d')!; q.strokeStyle = q.fillStyle = '#c4261a'; q.font = '700 34px Arial'; for (let i = 1; i <= 18; i++) { const y = 512 - i / 18 * 480, big = i % 5 === 0; q.lineWidth = big ? 7 : 4; q.beginPath(); q.moveTo(20, y); q.lineTo(big ? 110 : 68, y); q.stroke(); if (big) q.fillText((i / 10).toFixed(1), 122, y + 12); }
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; const sc = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.985, R * 0.9, H * 0.94, 24, 1, true, -0.5, 1), new THREE.MeshStandardMaterial({ map: tx, transparent: true, side: THREE.DoubleSide, roughness: 0.6 })); sc.position.x = cx; root.add(sc);
  const grip = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[cx + R, 0.062, 0], [-0.008, 0.066, 0], [0.004, 0.045, 0], [0.004, -0.045, 0], [-0.008, -0.06, 0], [cx + R * 0.92, -0.056, 0]].map(v => new THREE.Vector3(...v as [number, number, number]))), 40, 0.0095, 12), new THREE.MeshStandardMaterial({ color: 0xd8e2e4, roughness: 0.3 })); root.add(grip);
  const h = hand.make(); pole(h); root.add(h); shadow(root); wat.castShadow = sc.castShadow = false; const lip = new THREE.Object3D(); lip.position.set(cx - R - 0.02, H / 2, 0); root.add(lip);
  return { ...held(root, h, -0.7, 0.7), lip, fill: level };
}
/** Limena lopatica za prah, do 1 kg; drška duž osi X, žlica lijevo. */
export function makeScoop(tex: Tex, hand: Hand): Tool & { heap: THREE.Object3D } {
  const root = new THREE.Group(), pts = 26, g = new THREE.PlaneGeometry(1, 1, 22, pts), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5, v = p.getY(i) * 2, r = 0.05 * (u > 0.88 ? 1 - ((u - 0.88) / 0.12) ** 2 * 0.75 : 1), a = v * (1.75 - 0.35 * (1 - u)); p.setXYZ(i, -0.21 + u * 0.15, -Math.cos(a) * r, Math.sin(a) * r); } g.computeVertexNormals();
  const tin = steelMat(tex), body = new THREE.Mesh(g, tin); root.add(body); const neck = new THREE.Mesh(cyl(0.009, 0.013, 0.03, 20), tin); neck.rotation.z = Math.PI / 2; neck.position.x = -0.052; root.add(neck);
  const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.0135, 0.1, 8, 24), new THREE.MeshStandardMaterial({ ...withRepeat(tex.wood, 1) })); bar.rotation.z = Math.PI / 2; bar.position.x = 0.015; root.add(bar);
  const heap = new THREE.Mesh(meshSdf((x, y, z) => Math.max((Math.hypot(x / 0.074, y / 0.046, z / 0.046) - 1) * 0.045 + 0.0035 * lump(x, y, z, 80), y - 0.02), [-0.085, -0.055, -0.055], [0.085, 0.03, 0.055], 0.0042), new THREE.MeshStandardMaterial({ color: 0xb4b1a8, roughness: 1 })); heap.position.set(-0.137, 0.001, 0); root.add(heap);
  const h = hand.make(); h.position.x = 0.02; root.add(h); shadow(root); return { ...held(root, h, -1.2, 1.2), heap };
}
/** Električna mješalica s dvije ručke; ishodište je dno pužnice. */
export function makeMixer(tex: Tex, hand: Hand): Tool & { shaft: THREE.Object3D; leftGrip: THREE.Object3D } {
  const root = new THREE.Group(), shaft = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0xa9adae, metalness: 1, roughness: 0.4, normalMap: tex.steel.normalMap }), dark = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.55 }), shell = new THREE.MeshStandardMaterial({ color: 0xe06a12, roughness: 0.42 });
  const rod = new THREE.Mesh(cyl(0.0055, 0.0055, 0.44, 16), steel); rod.position.y = 0.23; shaft.add(rod); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.003, 8, 48), steel); ring.rotation.x = Math.PI / 2; ring.position.y = 0.004; shaft.add(ring);
  for (let k = 0; k < 3; k++) { const c = new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, i) => { const f = i / 11, a = k * 2.094 + f * 2.5, r = 0.042 * Math.sin(Math.PI * Math.min(1, 0.5 + f * 0.5)) + 0.004; return new THREE.Vector3(Math.cos(a) * r, 0.004 + f * 0.1, Math.sin(a) * r); })), blade = new THREE.Mesh(new THREE.TubeGeometry(c, 40, 0.0042, 6), steel); blade.scale.set(1, 1, 1); shaft.add(blade); } root.add(shaft);
  const chuck = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.43], [0.013, 0.43], [0.02, 0.445], [0.021, 0.475], [0, 0.475]].map(q => new THREE.Vector2(q[0], q[1])), 28), steel); root.add(chuck);
  const body = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.472], [0.03, 0.472], [0.043, 0.49], [0.046, 0.52], [0.046, 0.59], [0.042, 0.605], [0.036, 0.612], [0, 0.614]].map(q => new THREE.Vector2(q[0], q[1])), 40), shell); root.add(body);
  for (const y of [0.592, 0.597, 0.602]) { const v = new THREE.Mesh(new THREE.TorusGeometry(0.0425, 0.0011, 6, 48), dark); v.rotation.x = Math.PI / 2; v.position.y = y; root.add(v); } const band = new THREE.Mesh(cyl(0.0467, 0.0467, 0.018, 40), dark); band.position.y = 0.535; root.add(band);
  for (const s of [-1, 1]) { const arm = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.024, 0.03, 3, 0.006), dark); arm.position.set(s * 0.055, 0.55, 0); root.add(arm); const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.0145, 0.1, 8, 24), dark); bar.rotation.z = Math.PI / 2; bar.position.set(s * 0.12, 0.55, 0); root.add(bar); }
  const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.0, 0.612, 0.01], [0.02, 0.64, 0.05], [0.1, 0.6, 0.13], [0.2, 0.42, 0.24]].map(v => new THREE.Vector3(...v as [number, number, number]))), 40, 0.0036, 8), dark); root.add(cable);
  const h = hand.make(); h.position.set(0.118, 0.55, 0); root.add(h); shadow(root); const leftGrip = new THREE.Object3D(); leftGrip.position.set(-0.118, 0.55, 0); root.add(leftGrip); return { ...held(root, h, -0.8, 0.6), shaft, leftGrip };
}
/** Koliko su prsti skupljeni i koliko je dlan odmaknut da staklo legne točno u šaku: izmjereno za svaki predmet. */
export const FITS = { btl: [0.1, 0.004, 0.001], beer: [-0.15, -0.005, 0.001], glass: [-0.05, 0, 0], none: [0, 0, 0] };
/** Šaka za bocu: `open` 1 raširena, 0 prsti uz staklo. Os Y je os boce, a `fit` je namjesti prema debljini predmeta. */
/** Ovako raširena šaka može se odozgo spustiti oko boce, a da je ne takne. */
const WIDE_OPEN = 1.3;
export function makeGrasp(hand: Hand): Tool & { open: number; fit: (k: keyof typeof FITS) => void } {
  const root = new THREE.Group(), h = hand.make('wide'), ms = h.children as THREE.Mesh[]; let shut = 0, v = 0; pole(h); root.add(h); const set = () => { for (const m of ms) m.morphTargetInfluences![0] = shut + (WIDE_OPEN - shut) * v; };
  return { ...held(root, h, -0.35, 0.35), wrist: new THREE.Vector3(0.004, 0.0495, 0.0907), get open() { return v; }, set open(q: number) { v = q; set(); }, fit(k) { const [o, x, z] = FITS[k]; shut = o; h.position.set(x, 0, z); set(); } };
}
/** Šaka na uspravnoj ručki vrča: `open` 1 otvorena, 0 stisnuta. */
export function makeHook(hand: Hand): Tool & { open: number } { const root = new THREE.Group(), h = hand.make('loose'), ms = h.children as THREE.Mesh[]; pole(h); root.add(h); return { ...held(root, h, -0.7, 0.7), get open() { return ms[0].morphTargetInfluences![0]; }, set open(v: number) { for (const m of ms) m.morphTargetInfluences![0] = v; } }; }
export function makeBottleHand(hand: Hand): Tool { const root = new THREE.Group(), h = hand.make(); pole(h); root.add(h); return held(root, h, -0.8, 0.8); }
