import * as THREE from 'three';
import { canvasTex } from './textures.ts';

const TAU = Math.PI * 2, jerk = (k: number) => { const q = Math.min(1, Math.max(0, k)); return q * q * (3 - 2 * q); };

/** Prerez parizera: glatka svijetloružičasta masa sa sasvim sitnim, rijetkim točkicama. */
const pic = (g: CanvasRenderingContext2D, bump: boolean) => {
  const S = 1024; let q = 31; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, any = () => { const a = rnd() * TAU, d = Math.sqrt(rnd()) * S * 0.495; return [S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d]; };
  g.fillStyle = bump ? '#808080' : '#f8d9d6'; g.fillRect(0, 0, S, S);
  if (!bump) for (let i = 0; i < 60; i++) { const [x, y] = any(), r = 80 + 150 * rnd(), c = rnd() < 0.5 ? '253,228,225' : '242,198,197', gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${c},.13)`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  for (let i = 0; i < 9000; i++) { const [x, y] = any(), l = rnd() < 0.6, s = 1 + 1.4 * rnd(); g.fillStyle = bump ? l ? 'rgba(146,146,146,.3)' : 'rgba(104,104,104,.3)' : l ? 'rgba(255,236,236,.22)' : 'rgba(222,164,164,.18)'; g.fillRect(x, y, s, s); }
  for (let i = 0; i < 330; i++) { const [x, y] = any(); g.fillStyle = bump ? 'rgba(84,84,84,.5)' : rnd() < 0.7 ? 'rgba(186,112,122,.5)' : 'rgba(140,84,88,.5)'; g.beginPath(); g.ellipse(x, y, 0.9 + 1.5 * rnd() ** 2, 0.8 + 0.8 * rnd(), rnd() * 3, 0, TAU); g.fill(); }
  for (let i = 0; i < 16; i++) { const [x, y] = any(), r = 1.8 + 2 * rnd(); g.fillStyle = bump ? '#404040' : 'rgba(208,146,154,.8)'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
};
/** Malo vlažna površina; svjetlo plitko ulazi u meso. */
export const parizerMat = () => {
  const map = canvasTex(1024, 1024, g => pic(g, false)), bump = canvasTex(1024, 1024, g => pic(g, true)); bump.colorSpace = THREE.NoColorSpace;
  return new THREE.MeshPhysicalMaterial({ map, bumpMap: bump, bumpScale: 0.35, roughness: 0.52, clearcoat: 0.14, clearcoatRoughness: 0.4, side: THREE.DoubleSide, emissive: 0xffb0b4, emissiveMap: map, emissiveIntensity: 0.035 });
};

/** Polumjer i pola debljine šnite. */
const R = 0.044, TH = 0.00165, NA = 96, NR = 24;
/** Kako su složene: gotovo ravno jedna na drugu, svaka pomaknuta koji milimetar. */
const AT = [[0.0022, 0.0016], [-0.0012, 0.0021], [0.0014, -0.0005], [-0.0006, -0.0018], [0.0019, 0.0009], [-0.0021, 0.0004], [0.0008, -0.0023], [0.0004, 0.0012]];
/** Okrugla šnita iz rezača: ravna gornja i donja strana te oštar, tek malo zaobljen rub. */
const sheet = (k: number) => {
  const W = NA + 1, n = (NR + 1) * W, pos: number[] = [], uv: number[] = [], idx: number[] = [], [ax, az] = AT[k], y0 = TH + k * (2 * TH + 0.00012), w = k * 2.1, put = (r: number, an: number, y: number) => { const x = Math.cos(an) * r, z = Math.sin(an) * r; pos.push(x + ax, y0 + y + 0.00012 * (r / R) ** 4 * Math.sin(an * 2 + k * 1.7), z + az); uv.push(0.5 + (Math.cos(w) * x - Math.sin(w) * z) / (2.06 * R), 0.5 + (Math.sin(w) * x + Math.cos(w) * z) / (2.06 * R)); };
  const B = 0.0004; for (const y of [TH, -TH]) for (let i = 0; i <= NR; i++) for (let j = 0; j < W; j++) put((R - B) * i / NR, j / NA * TAU, y);
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const p = i * W + j, q = p + W; idx.push(p, p + 1, q, p + 1, q + 1, q, p + n, q + n, p + 1 + n, p + 1 + n, q + n, q + 1 + n); }
  const rim: [number, number][] = [[R - B, TH], [R - B * 0.3, TH - B * 0.3], [R, TH - B], [R, 0], [R, B - TH], [R - B * 0.3, B * 0.3 - TH], [R - B, -TH]]; rim.forEach(([r, y]) => { for (let j = 0; j < W; j++) put(r, j / NA * TAU, y); });
  for (let i = 0; i < rim.length - 1; i++) for (let j = 0; j < NA; j++) { const p = 2 * n + i * W + j, q = p + W; idx.push(p, p + 1, q, p + 1, q + 1, q); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
};

/** Zagrizi u šnitu: koliko daleko prema ustima, koliko ustranu i polumjer. */
const BITE = [[0.045, 0.014, 0.021], [0.041, -0.019, 0.022], [0.02, 0.004, 0.026]];
export const SLICES = 8, SLICE_EDGE = 0.036;
/** Par šnita parizera na pločicama. Mekane su: objese se kad ih šaka podigne za rub. */
export class Slices {
  readonly group = new THREE.Group(); private mesh: THREE.Mesh[]; private flat: Float32Array[]; /** Cijele šnite, prije zagriza. */ private raw: Float32Array[]; private bitten = 0; private held = new THREE.Vector3(); private bent = AT.map(() => 0); private n = SLICES; private inv = new THREE.Quaternion(); private at = new THREE.Vector3();
  constructor(m: THREE.Material) { this.mesh = AT.map((_, k) => { const o = new THREE.Mesh(sheet(k), m); o.castShadow = o.receiveShadow = true; this.group.add(o); return o; }); this.flat = this.mesh.map(o => (o.geometry.attributes.position.array as Float32Array).slice()); this.raw = this.flat.map(s => s.slice()); }
  get left() { return this.n; }
  set(n: number) { if (this.bitten) { this.bite(0, 0); this.bitten = 0; } this.n = Math.min(SLICES, Math.max(0, Math.round(n))); this.group.scale.setScalar(1); this.mesh.forEach((o, i) => { o.visible = i < this.n; o.position.set(0, 0, 0); o.quaternion.identity(); this.bend(i, 0, 0); }); }
  /** Mjesto na šniti `i` gdje je prsti uhvate: uz rub koji gleda u smjeru `rel`. */
  private pin(i: number, rel: number) { const s = this.flat[i], dx = Math.sin(rel), dz = Math.cos(rel), row = (NR - 4) * (NA + 1) * 3; let best = -9, at = row; for (let j = row; j < row + NA * 3; j += 3) { const q = s[j] * dx + s[j + 2] * dz - 0.6 * Math.abs(s[j] * dz - s[j + 2] * dx); if (q > best) { best = q; at = j; } } return this.at.set(s[at], s[at + 1] - TH, s[at + 2]); }
  /** Isto za gornju šnitu, u prostoru. */
  grip(rel: number, out: THREE.Vector3) { this.group.updateMatrixWorld(true); return out.copy(this.pin(this.n - 1, rel)).applyMatrix4(this.group.matrixWorld); }
  /** Šnita `i` visi s točke `a` prema suprotnoj strani; k = 0 leži, 1 visi. */
  private bend(i: number, rel: number, k: number, a = this.pin(0, rel), front = 0, mix = 1) {
    if (k === 0 && this.bent[i] === 0 && mix === 1) return; this.bent[i] = k || 1 - mix; const F = mix < 1 ? this.curl(0, 0, front) : [0, 0]; const s = this.flat[i], g = this.mesh[i].geometry, p = g.attributes.position as THREE.BufferAttribute, out = p.array as Float32Array, dx = -Math.sin(rel), dz = -Math.cos(rel), cur = Math.max(1e-3, 17 * k);
    for (let j = 0; j < s.length; j += 3) {
      const x = s[j] - a.x, z = s[j + 2] - a.z, d = x * dx + z * dz, y = s[j + 1] - a.y; let ox = 0, oy = 0; if (mix < 1) { const [q, h] = this.curl(d, y, front); ox = q - F[0]; oy = h - F[1]; } if (cur < 0.01 && mix === 1) { out[j] = s[j]; out[j + 1] = s[j + 1]; out[j + 2] = s[j + 2]; continue; }
      const side = x * dz - z * dx, m = Math.abs(d), an = Math.min(1.2, cur * m), rest = m - an / cur, c = Math.cos(an), q = Math.sin(an), D = (q / cur + rest * c + y * q) * Math.sign(d || 1), w = side * (1 - 0.08 * k * mix * jerk(m / 0.05)), H = y * c - (1 - c) / cur - rest * q - 5 * k * w * w, E = ox + (D - ox) * mix; out[j] = a.x + dx * E + dz * w; out[j + 1] = a.y + oy + (H - oy) * mix; out[j + 2] = a.z + dz * E - dx * w;
    } p.needsUpdate = true; g.computeVertexNormals();
  }
  /** Presjek šnite koja se odljepljuje: do `front` je već u zraku i savija se uvis, a dalje još leži. */
  private curl(d: number, y: number, front: number): [number, number] {
    const s = front - d; if (s <= 0) return [d, y]; const K = 1 / 0.015, an = Math.min(1.7, K * s), l = s - an / K; return [front - Math.sin(an) / K - l * Math.cos(an) + y * Math.sin(an), (1 - Math.cos(an)) / K + l * Math.sin(an) + y * Math.cos(an)];
  }
  /** Gdje su prsti dok se gornja šnita odljepljuje, u prostoru. */
  peelAt(rel: number, front: number, out: THREE.Vector3) { this.group.updateMatrixWorld(true); const [d, y] = this.curl(0, 0, front); out.copy(this.pin(this.n - 1, rel)); out.x -= Math.sin(rel) * d; out.z -= Math.cos(rel) * d; out.y += y; return out.applyMatrix4(this.group.matrixWorld); }
  /** Šnita ispod se malo zalijepi i podigne rub, pa padne natrag. */
  cling(rel: number, h: number) {
    const i = this.n - 2; if (i < 0 || h === 0 && this.bent[i] === 0) return; this.bent[i] = h; const s = this.flat[i], g = this.mesh[i].geometry, p = g.attributes.position as THREE.BufferAttribute, out = p.array as Float32Array, a = this.pin(i, rel), dx = -Math.sin(rel), dz = -Math.cos(rel);
    for (let j = 0; j < s.length; j += 3) { const q = Math.max(0, 1 - Math.max(0, (s[j] - a.x) * dx + (s[j + 2] - a.z) * dz) / 0.034); out[j] = s[j]; out[j + 1] = s[j + 1] + h * q * q; out[j + 2] = s[j + 2]; } p.needsUpdate = true; g.computeVertexNormals();
  }
  /** Cijela hrpica u šaci. */
  sag(rel: number, k: number) { for (let i = 0; i < this.n; i++) this.bend(i, rel, k); }
  /** Gornja šnita u prostoru: prsti je drže u točki `p`, a okrenuta je za `yaw`. */
  hold(p: THREE.Vector3, yaw: number, rel: number, k: number, front = 0, mix = 1) {
    const i = this.n - 1, o = this.mesh[i]; if (!o) return; const a = this.bitten ? this.at.copy(this.held) : this.held.copy(this.pin(i, rel)); this.bend(i, rel, k, a, front, mix); this.group.updateMatrixWorld(true); o.quaternion.setFromAxisAngle(o.up, yaw - rel); o.position.copy(a).applyQuaternion(o.quaternion).negate().add(p); this.group.worldToLocal(o.position); o.quaternion.premultiply(this.inv.copy(this.group.quaternion).invert());
  }
  /** Gornja šnita nakon `k` zagriza; zubi dolaze sa strane suprotne od prstiju. */
  bite(rel: number, k: number) {
    const i = this.n - 1, o = this.mesh[i]; if (!o) return; const s = this.flat[i], b = this.raw[i], uv = o.geometry.attributes.uv, [ax, az] = AT[i], w = i * 2.1, gx = Math.sin(rel), gz = Math.cos(rel), qk = [0, 0.012, 0.014, 0.024][k] ?? 0.024, qx = gx * qk, qz = gz * qk, B = 0.0004;
    const cs = BITE.slice(0, k).map(([m, l, r]) => [-gx * m + gz * l, -gz * m - gx * l, r]);
    for (let j = 0; j < s.length; j += 3) {
      const x = b[j] - ax, z = b[j + 2] - az, r = Math.hypot(x, z), a = Math.atan2(z, x), dx = Math.cos(a), dz = Math.sin(a), qd = qx * dx + qz * dz; let L = -qd + Math.sqrt(qd * qd + R * R - qk * qk);
      for (const [cx, cz, cr] of cs) { const ex = cx - qx, ez = cz - qz, m = ex * dx + ez * dz, h = ex * ex + ez * ez - m * m, q = cr * cr - h; if (m > 0 && q > 0) { const t = m - Math.sqrt(q), an = Math.atan2(qz + dz * t - cz, qx + dx * t - cx); L = Math.min(L, t - 0.0009 * Math.abs(Math.sin(an * 6))); } }
      const d = r > R - B - 1e-6 ? L - (R - r) : r / (R - B) * (L - B), X = qx + dx * d, Z = qz + dz * d; s[j] = X + ax; s[j + 1] = b[j + 1]; s[j + 2] = Z + az; uv.setXY(j / 3, 0.5 + (Math.cos(w) * X - Math.sin(w) * Z) / (2.06 * R), 0.5 + (Math.sin(w) * X + Math.cos(w) * Z) / (2.06 * R));
    } uv.needsUpdate = true; this.bent[i] = 1; this.bitten = k;
  }
  /** Rub gornje šnite koji ide u usta, u prostoru. */
  tip(rel: number, out: THREE.Vector3) { const i = this.n - 1, o = this.mesh[i], s = this.flat[i], p = o.geometry.attributes.position, dx = Math.sin(rel), dz = Math.cos(rel), W = NA + 1; let best = 9, at = 0; for (let v = NR * W; v < NR * W + NA; v++) { const q = s[v * 3] * dx + s[v * 3 + 2] * dz + 0.5 * Math.abs(s[v * 3] * dz - s[v * 3 + 2] * dx); if (q < best) { best = q; at = v; } } o.updateWorldMatrix(true, false); return out.fromBufferAttribute(p, at).applyMatrix4(o.matrixWorld); }
  eat() { this.set(this.n - 1); }
  /** Pod čekićem se samo razvuku. */
  mash(p: number) { const s = Math.min(1.16, this.group.scale.x + 0.1 * p); this.group.scale.set(s, Math.max(0.45, this.group.scale.y - 0.4 * p), s); }
}

/** Masna fleka: sjajan, malo tamniji trag koji šnite ostave na pločici. Briše se spužvom. */
const spot = (g: CanvasRenderingContext2D) => {
  const S = 512; let q = 77; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, ring = (r: number, w: number) => { g.beginPath(); for (let i = 0; i <= 120; i++) { const a = i / 120 * TAU, d = r * (1 + w * (0.5 * Math.sin(a * 3 + 1) + 0.3 * Math.sin(a * 7 + 2) + 0.2 * Math.sin(a * 17))); g[i ? 'lineTo' : 'moveTo'](S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d); } g.closePath(); };
  g.clearRect(0, 0, S, S); g.filter = 'blur(5px)'; g.fillStyle = 'rgba(255,255,255,.62)'; ring(214, 0.03); g.fill(); g.filter = 'blur(2px)'; g.lineWidth = 9; g.strokeStyle = 'rgba(255,255,255,.5)'; ring(210, 0.03); g.stroke(); g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.3)'; ring(188, 0.05); g.stroke();
  for (let i = 0; i < 90; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * 205; g.fillStyle = `rgba(255,255,255,${0.1 + 0.3 * rnd()})`; g.beginPath(); g.arc(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, 2 + 11 * rnd() ** 2, 0, TAU); g.fill(); }
  for (let i = 0; i < 9; i++) { const a = rnd() * TAU; g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.arc(S / 2 + Math.cos(a) * (226 + 18 * rnd()), S / 2 + Math.sin(a) * (226 + 18 * rnd()), 1.5 + 3 * rnd(), 0, TAU); g.fill(); } g.filter = 'none';
};
interface Stain { soot: boolean; on: boolean; x: number; z: number; k: number; o: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshPhysicalMaterial> }
export class Grease {
  readonly group = new THREE.Group(); private list: Stain[] = []; private map = canvasTex(512, 512, spot);
  private add(on: boolean, x: number, z: number, k: number, soot = false) {
    if (this.list.length > 9) this.drop(this.list[0]); const o = new THREE.Mesh(new THREE.PlaneGeometry(0.105, 0.105).rotateX(-Math.PI / 2).rotateY(x * 50 + z * 90), soot ? new THREE.MeshPhysicalMaterial({ color: 0x0b0a09, map: this.map, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }) : new THREE.MeshPhysicalMaterial({ color: 0x3d2c17, map: this.map, transparent: true, depthWrite: false, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    o.receiveShadow = true; this.group.add(o); if (soot) o.scale.setScalar(1.45); const s = { soot, on, x, z, k, o }; this.list.push(s); return s;
  }
  private drop(s: Stain) { s.o.removeFromParent(); s.o.geometry.dispose(); s.o.material.dispose(); this.list.splice(this.list.indexOf(s), 1); }
  private look(s: Stain) { s.o.material.opacity = (s.soot ? 0.95 : 0.6) * s.k; }
  /** Čađa ispod izgorjele krpe. */
  scorch(on: boolean, x: number, z: number, p: THREE.Vector3, k: number) { const s = this.list.find(q => q.soot && q.on === on && Math.hypot(q.x - x, q.z - z) < 0.03) ?? this.add(on, x, z, 0, true); s.k = Math.max(s.k, k); s.o.position.set(p.x, p.y + 0.0005, p.z); this.look(s); }
  /** Dok šnite leže, mast polako prelazi na pločicu. */
  soak(on: boolean, x: number, z: number, p: THREE.Vector3, dt: number) { const s = this.list.find(q => !q.soot && q.on === on && Math.hypot(q.x - x, q.z - z) < 0.006) ?? this.add(on, x, z, 0.55); s.k = Math.min(1, s.k + dt / 25); s.o.position.set(p.x, p.y + 0.0004, p.z); this.look(s); }
  /** Fleke na hrpi idu s hrpom, a ostale ostaju na podu. */
  place(sx: number, sz: number, top: number, floor: (x: number, z: number) => number) { for (const s of this.list) { const x = s.on ? sx + s.x : s.x, z = s.on ? sz + s.z : s.z; s.o.position.set(x, (s.on ? top : floor(x, z)) + 0.0004, z); this.look(s); } }
  /** Prelazak spužvom; vraća koliko je masti pokupila. */
  wipe(p: THREE.Vector3, amount: number) { let got = 0; for (const s of [...this.list]) if (Math.abs(s.o.position.y - p.y) < 0.09 && Math.hypot(s.o.position.x - p.x, s.o.position.z - p.z) < 0.085) { const q = Math.min(s.k, amount); s.k -= q; got += q; this.look(s); if (s.k < 0.03) this.drop(s); } return got; }
  clear() { for (const s of [...this.list]) this.drop(s); }
  save() { return this.list.map(s => [s.on ? 1 : 0, +s.x.toFixed(4), +s.z.toFixed(4), +s.k.toFixed(2), s.soot ? 1 : 0]); }
  load(a: number[][] = []) { this.clear(); for (const [on, x, z, k, soot] of a) this.add(!!on, x, z, k, !!soot); }
}
