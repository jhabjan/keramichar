import * as THREE from 'three';
import { PROPS } from './layout.ts';
import { floorLit } from './lighting.ts';
import { list, t } from './i18n/index.ts';
import { lump } from './sdf.ts';
import { canvasTex } from './textures.ts';

/** Koliko praha stane u vreću (kg); piše 25, ali ne važi se. */
export const SACK = 24.3;
const TAU = Math.PI * 2, clamp = THREE.MathUtils.clamp, tri = (v: number) => Math.abs((v - Math.floor(v)) * 2 - 1);
const hash = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
/** Zbroj oštrih nabora u raznim smjerovima: tako se gužva papir, a ne tkanina. */
const FOLDS = Array.from({ length: 16 }, (_, i) => { const a = hash(i) * TAU, f = 1.6 + 5.5 * hash(i + 40) ** 1.5; return [Math.cos(a) * f, Math.sin(a) * f, hash(i + 80), 1 / f, hash(i + 120) * 5, hash(i + 160) * 5]; });
const crease = (u: number, v: number) => { let h = 0; for (const [x, y, p, a, m, n] of FOLDS) h += a * tri(u * x + v * y + p) * (0.25 + 0.75 * tri(u * 0.8 + m) * tri(v * 0.9 + n)); return h; };

/** Papirnata vreća: tri sloja papira, rasparan vrh i prah kojeg je sve manje. */
export class Sack {
  readonly root = new THREE.Group(); private powder: THREE.Mesh; private kg = SACK; private dent = { x: 0.02, z: 0.01, k: 0.4 }; private low: boolean; private floor: THREE.Mesh;

  constructor(lm: THREE.Texture, low: boolean) {
    this.low = low; const G = PROPS.bag;
    const print = canvasTex(1024, 1280, g => {
      g.fillStyle = '#ded7c8'; g.fillRect(0, 0, 1024, 1280); for (let i = 0; i < 5200; i++) { const v = 170 + Math.random() * 70; g.fillStyle = `rgba(${v},${v * 0.95},${v * 0.85},.22)`; g.fillRect(Math.random() * 1024, Math.random() * 1280, 2 + Math.random() * 26, 1 + Math.random() * 1.5); }
      g.fillStyle = '#a92c1b'; g.fillRect(0, 250, 1024, 390); g.fillStyle = '#1d2a35'; g.fillRect(0, 640, 1024, 104); g.fillStyle = '#a92c1b'; g.fillRect(0, 1236, 1024, 44);
      g.textAlign = 'center'; g.fillStyle = '#f0e9da'; g.font = '900 172px "Arial Black",Arial,sans-serif'; g.fillText(t('w.bag'), 512, 440, 800); g.font = '700 66px Arial,sans-serif'; g.fillText(t('w.bag1'), 512, 558, 770); g.font = 'italic 700 58px Georgia,serif'; g.fillText(t('w.bag2'), 512, 712, 770);
      g.fillStyle = '#2b2620'; g.font = '700 50px Arial,sans-serif'; g.fillText(t('w.bag3'), 512, 836, 770); g.font = '38px Arial,sans-serif'; g.textAlign = 'left'; list('w.bagL').forEach((q, i) => g.fillText(q, 132, 918 + i * 56, 530));
      g.strokeStyle = '#2b2620'; g.lineWidth = 5; g.strokeRect(700, 878, 232, 108); g.textAlign = 'center'; g.font = '900 60px Arial,sans-serif'; g.fillText('C2TE', 816, 954); g.fillStyle = '#f4f0e6'; g.fillRect(700, 1010, 232, 118); g.fillStyle = '#1c1916'; for (let x = 712, i = 0; x < 920; i++) { const w = 2 + Math.floor(hash(i + 300) * 4) * 2; g.fillRect(x, 1020, w, 78); x += w + 3 + Math.floor(hash(i + 400) * 3) * 2; } g.font = '20px monospace'; g.fillText('3 850000 202700', 816, 1120);
      // boja se na pregibima izliže, a oko otvora je sve bijelo od praha
      for (let i = 0; i < 80; i++) { let x = Math.random() * 1024, y = Math.random() * 1280, a = Math.random() * TAU; g.strokeStyle = `rgba(238,232,218,${0.16 + Math.random() * 0.38})`; g.lineWidth = 0.8 + Math.random() * 2.2; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { a += (Math.random() - 0.5) * 0.7; x += Math.cos(a) * (14 + Math.random() * 46); y += Math.sin(a) * (14 + Math.random() * 46); g.lineTo(x, y); } g.stroke(); }
      const top = g.createLinearGradient(0, 0, 0, 420); top.addColorStop(0, 'rgba(196,191,180,.85)'); top.addColorStop(0.4, 'rgba(198,193,182,.4)'); top.addColorStop(1, 'rgba(198,193,182,0)'); g.fillStyle = top; g.fillRect(0, 0, 1024, 420);
      for (let i = 0; i < 46; i++) { const x = Math.random() * 1024, y = Math.random() ** 2 * 1200, r = 20 + Math.random() * 90, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(200,195,184,${0.12 + 0.3 * Math.random()})`); q.addColorStop(1, 'rgba(200,195,184,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
      // trag rukavice: četiri prsta i dlan
      g.save(); g.translate(270, 330); g.rotate(-0.35); for (let i = 0; i < 4; i++) for (let k = 0; k < 90; k++) { g.fillStyle = `rgba(206,201,190,${Math.random() * 0.3})`; g.beginPath(); g.ellipse(i * 34 + (Math.random() - 0.5) * 22, (Math.random() - 0.5) * (92 - Math.abs(i - 1.5) * 16), 5, 4, 0, 0, TAU); g.fill(); } g.restore();
      for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${200 + Math.random() * 40},${196 + Math.random() * 40},184,${Math.random() * 0.24})`; g.fillRect(Math.random() * 1024, Math.random() * 1280, 1 + Math.random() * 4, 1 + Math.random() * 3); }
    });
    // zgužvani papir kao reljef
    const S = low ? 256 : 512, h = new Float32Array(S * S), px = new Uint8Array(S * S * 4); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) h[j * S + i] = crease(i / S * 2.6, j / S * 2.6) + 0.35 * crease(i / S * 7 + 3, j / S * 7 + 1);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const dx = (h[j * S + Math.min(S - 1, i + 1)] - h[j * S + Math.max(0, i - 1)]) * S * 0.055, dy = (h[Math.min(S - 1, j + 1) * S + i] - h[Math.max(0, j - 1) * S + i]) * S * 0.055, l = Math.hypot(dx, dy, 1), o = (j * S + i) * 4; px[o] = 127.5 - 127.5 * dx / l; px[o + 1] = 127.5 - 127.5 * dy / l; px[o + 2] = 127.5 + 127.5 / l; px[o + 3] = 255; }
    const bump = new THREE.DataTexture(px, S, S); bump.wrapS = bump.wrapT = THREE.MirroredRepeatWrapping; bump.magFilter = THREE.LinearFilter; bump.minFilter = THREE.LinearMipmapLinearFilter; bump.generateMipmaps = true; bump.anisotropy = 4; bump.channel = 1; bump.needsUpdate = true;
    const paper = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.88, normalMap: bump, normalScale: new THREE.Vector2(0.75, 0.75), ...o });
    const N = low ? 96 : 176, add = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; this.root.add(o); return o; };
    add(this.sheet(0, 0, N, low ? 40 : 72, false), paper({ map: print })); add(this.sheet(0.0011, 0.5, N, 26, true), paper({ color: 0xa98a62, side: THREE.BackSide }));
    // srednji sloj viri iz poderotine tu i tamo, a vanjski rub je raščihan
    add(this.sheet(0.0006, 0.72, N, 16, false, 5), paper({ color: 0xb79a72, side: THREE.DoubleSide })); add(this.rim(N), new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 1, side: THREE.DoubleSide }));
    const pg = new THREE.PlaneGeometry(1, 1, low ? 28 : 56, low ? 14 : 24); this.powder = add(pg, new THREE.MeshStandardMaterial({ color: 0xaeaaa0, roughness: 1 })); this.powder.castShadow = false; this.heap();
    // prosuti prah oko vreće
    const spill = canvasTex(512, 512, g => { for (let i = 0; i < 26; i++) { const a = Math.random() * TAU, d = 70 + Math.random() * 120, x = 256 + Math.cos(a) * d * 1.25, y = 256 + Math.sin(a) * d * 0.8, r = 16 + Math.random() * 60, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(190,186,176,${0.2 + Math.random() * 0.4})`); q.addColorStop(1, 'rgba(190,186,176,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); } for (let i = 0; i < 2600; i++) { const a = Math.random() * TAU, d = 90 + Math.random() ** 1.6 * 160; g.fillStyle = `rgba(196,192,182,${Math.random() * 0.7})`; g.beginPath(); g.arc(256 + Math.cos(a) * d * 1.2, 256 + Math.sin(a) * d * 0.85, 0.5 + Math.random() * 1.6, 0, TAU); g.fill(); } });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.62).rotateX(-Math.PI / 2), floorLit(new THREE.MeshStandardMaterial({ map: spill, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }), lm, { key: 'spill' })); this.floor.position.y = 0.0009; this.floor.receiveShadow = true; this.root.add(this.floor);
    this.root.rotation.y = -Math.PI / 2 + 0.38; this.root.position.set(G.x - 0.02, 0, G.z);
  }

  /** Presjek vreće na visini `v` (0 do 1): dno je kockasto, sredina trbušasta, vrh mekan. */
  private wall(a: number, v: number, o: THREE.Vector3) {
    const G = PROPS.bag, e = 2 / (2.5 + 3.5 * (1 - v) ** 1.5), c = Math.cos(a), s = Math.sin(a), belly = Math.sin(Math.PI * clamp(v * 1.05, 0, 1)), hx = G.d * (0.445 + 0.018 * belly - 0.055 * v ** 2), hz = G.w * (0.43 + 0.085 * belly - 0.07 * v ** 2);
    let x = Math.sign(c) * Math.abs(c) ** e * hx, z = Math.sign(s) * Math.abs(s) ** e * hz; const y = G.h * v;
    // bočni pregib se gore uvuče, a papir se slegne u nabore
    const side = Math.max(0, Math.abs(c) - 0.86) / 0.14; x -= Math.sign(c) * 0.03 * side * THREE.MathUtils.smoothstep(v, 0.35, 0.95);
    const u = a / TAU * 3.4, k = (crease(u, v * 1.7) - 1.9) * 0.0085 + 0.0035 * lump(x, y, z, 15) + 0.0042 * (tri(v * 7.5 + 0.35 * Math.sin(a * 2 + 1)) - 0.5) * (0.35 + 0.65 * tri(a * 0.7)) * THREE.MathUtils.smoothstep(v, 0.02, 0.12), l = Math.hypot(x / hx, z / hz) || 1, nx = x / hx / hx, nz = z / hz / hz, nl = Math.hypot(nx, nz) || 1; void l; const f = THREE.MathUtils.smoothstep(v, 0, 0.05);
    return o.set(x + nx / nl * k * f, y + 0.006 * Math.sin(a * 3 + 2) * v, z + nz / nl * k * f);
  }
  /** Dokle seže papir iznad pregiba: poderano je nepravilno, s jednim velikim jezikom prema van. */
  private torn(a: number, ply: number) { const q = a / TAU, s = ply * 17.3, saw = (f: number, k: number) => { const x = q * f, i = Math.floor(x), r = x - i, m = (n: number) => hash(((n % f) + f) % f + k + s); return m(i) + (m(i + 1) - m(i)) * r; }; return 0.012 + 0.028 * saw(7, 11) + 0.02 * saw(19, 31) ** 2 + 0.007 * saw(61, 51) + 0.004 * saw(173, 71) + 0.03 * this.flap(a); }
  private flap(a: number) { const d = Math.atan2(Math.sin(a - 1.95), Math.cos(a - 1.95)); return Math.exp(-((d / 0.62) ** 4)); }
  private point(a: number, v: number, l: number, ply: number, o: THREE.Vector3) {
    if (l <= 0) return this.wall(a, v, o); this.wall(a, 0.9, o); const b = this.wall(a + 0.02, 0.9, new THREE.Vector3()), nx = b.z - o.z, nz = -(b.x - o.x), n = Math.hypot(nx, nz) || 1;
    // savijanje: jezik se prevrne van i visi, drugdje se rub samo malo uvije
    const F = this.flap(a), bend = 38 * F + (1 - F) * (16 * (tri(a * 0.9 + 0.2) - 0.42)) + 5 * Math.sin(a * 5) * (1 - F), th = clamp(bend * l, -1.2, 2.75), out = Math.abs(bend) < 0.01 ? 0 : (1 - Math.cos(th)) / bend + Math.max(0, l - Math.abs(th / bend)) * Math.sin(th), up = Math.abs(bend) < 0.01 ? l : Math.sin(th) / bend + Math.max(0, l - Math.abs(th / bend)) * Math.cos(th), wob = 0.0022 * (tri(l * 60 + a * 3) - 0.5) + 0.0006 * ply; return o.set(o.x + nx / n * (out + wob), o.y + up, o.z + nz / n * (out + wob));
  }
  private sheet(inset: number, from: number, N: number, M: number, inner: boolean, ply = inner ? 2 : 0) {
    const G = PROPS.bag, pos: number[] = [], uv: number[] = [], uv1: number[] = [], idx: number[] = [], p = new THREE.Vector3(), T = 0.74;
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
      const a = i / N * TAU, k = j / M, v = from + (0.9 - from) * Math.min(1, k / T), l = k > T ? (k - T) / (1 - T) * this.torn(a, ply) : 0; this.point(a, v, l, ply, p); const r = Math.hypot(p.x, p.z) || 1; pos.push(p.x - p.x / r * inset, p.y, p.z - p.z / r * inset);
      const y = G.h * v + l; uv.push(0.5 + (Math.sin(a) < 0 ? -1 : 1) * p.x / (G.d * 0.94), clamp(y / (G.h * 1.02), 0, 1)); uv1.push(a / TAU * 3.4, y / G.h * 1.7);
      if (i < N && j < M) { const o = j * (N + 1) + i; idx.push(o, o + N + 1, o + 1, o + 1, o + N + 1, o + N + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2)); g.setIndex(idx); g.computeVertexNormals();
    // šav: prva i zadnja točka dijele normalu
    const n = g.attributes.normal; for (let j = 0; j <= M; j++) { const a = j * (N + 1), b = a + N; p.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, p.x, p.y, p.z); n.setXYZ(b, p.x, p.y, p.z); } return g;
  }
  /** Raščihan svijetli rub papira, s vlaknima. */
  private rim(N: number) {
    const pos: number[] = [], idx: number[] = [], p = new THREE.Vector3(), q = new THREE.Vector3(), K = N * 3; for (let i = 0; i <= K; i++) { const a = i / K * TAU, L = this.torn(a, 0); this.point(a, 0.9, L - 0.0012, 0, p); this.point(a, 0.9, L + 0.0004 + 0.0022 * hash(i * 1.7) ** 2, 0, q); pos.push(p.x, p.y, p.z, q.x, q.y, q.z); if (i < K) { const o = i * 2; idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }

  /** Visina praha usred vreće. */
  get level() { return PROPS.bag.h * (0.5 + 0.4 * clamp(this.kg / SACK, 0, 1)); }
  get left() { return this.kg; }
  set left(kg: number) { this.kg = clamp(kg, 0, SACK); this.heap(); }
  /** Lopatica zagrabi: ostane udubina. */
  dig(kg: number) { this.dent = { x: (Math.random() - 0.5) * 0.12, z: (Math.random() - 0.5) * 0.03, k: 0.7 + 0.3 * Math.random() }; this.left = this.kg - kg; }
  private heap() {
    const g = this.powder.geometry, p = g.attributes.position, W = this.low ? 29 : 57, H = this.low ? 15 : 25, y0 = this.level, o = new THREE.Vector3(), D = this.dent;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      // mreža u polarnim koordinatama: rub prati papir
      const a = i / (W - 1) * TAU, r = j / (H - 1); this.wall(a, y0 / PROPS.bag.h, o); const x = o.x * r * 0.996, z = o.z * r * 0.996, d = Math.hypot((x - D.x) / 0.062, (z - D.z) / 0.045); p.setXYZ(j * W + i, x, y0 + 0.007 * (1 - r * r) + 0.0035 * lump(x, y0, z, 42) + 0.0012 * lump(x, z, y0, 160) - 0.026 * D.k * Math.exp(-d * d * 1.3) + 0.007 * D.k * Math.exp(-((d - 1.5) ** 2) * 4) + 0.006 * r ** 5, z);
    }
    if (!this.powder.userData.ix) { const idx: number[] = []; for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { const q = j * W + i; idx.push(q, q + 1, q + W, q + 1, q + W + 1, q + W); } g.setIndex(idx); this.powder.userData.ix = 1; } p.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere();
  }
}
