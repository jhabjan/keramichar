import * as THREE from 'three';
import { SpongeSkin } from './sponge.ts';
import { canvasTex } from './textures.ts';

const TAU = Math.PI * 2, W = 0.5, L = 0.7, rnd = Math.random, clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), ease = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
/** Međimurska kuhinjska krpa 50 × 70 cm: bijelo platno, tanke crvene kocke i uz kraj pet zbijenih pruga. */
const weave = (g: CanvasRenderingContext2D) => {
  const w = 1024, h = 1434, px = w / W; g.fillStyle = '#efece6'; g.fillRect(0, 0, w, h); let q = 91; const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
  // niti platna: svaka malo drukčije debljine i bjeline
  for (let x = 0; x < w; x += 2) { g.fillStyle = `rgba(${r() < 0.5 ? '120,112,100' : '255,255,255'},${0.03 + 0.07 * r()})`; g.fillRect(x, 0, 1, h); } for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(${r() < 0.5 ? '120,112,100' : '255,255,255'},${0.03 + 0.07 * r()})`; g.fillRect(0, y, w, 1); }
  // crvena nit ide ispod i iznad bijele, pa je rub pruge sitno nazubljen
  const line = (at: number, t: number, across: boolean) => { const len = across ? w : h; for (let k = -Math.ceil(t / 2); k <= Math.ceil(t / 2); k++) for (let i = 0; i < len; i += 3) { const edge = Math.abs(k) >= t / 2 - 0.5; if (edge && ((i / 3 + k) & 1)) continue; g.fillStyle = `rgba(${186 + 22 * r()},${20 + 22 * r()},${34 + 20 * r()},${edge ? 0.72 : 0.9})`; if (across) g.fillRect(i, at + k, 3, 1); else g.fillRect(at + k, i, 1, 3); } };
  for (let x = 0.03; x < W; x += 0.055) line(x * px, 4, false); for (const e of [0, 1]) for (let k = 0; k < 5; k++) { const y = 0.05 + k * 0.0088; line((e ? L - y : y) * px, 6, true); } for (let y = 0.137; y < L - 0.12; y += 0.0533) line(y * px, 4, true);
  // porub
  g.fillStyle = 'rgba(120,112,100,.28)'; for (const y of [9, h - 11]) g.fillRect(0, y, w, 2); for (const x of [9, w - 11]) g.fillRect(x, 0, 2, h);
};

interface Fold { nx: number; nz: number; c: number; w: number; h: number; m: number; l: number }
const NS = 50, NT = 72, SN = (NS + 1) * (NT + 1);
/** Rub hrpe: koliko je sredina krpe udaljena od sredine hrpe i kako je krpa zakrenuta. */
export interface Ledge { x: number; z: number; rot: number }

/** Krpa koja leži: jednom presavijena i zgužvana, svaki put drukčije. Kad je prsti dignu, visi s tog nabora. */
export class Rag {
  readonly group = new THREE.Group(); readonly mat: THREE.MeshStandardMaterial; readonly skin: SpongeSkin; /** Zgužvana krpa u šaci. */ readonly wad = new THREE.BufferGeometry(); readonly fire = new Fire();
  /** Visina nabora za koji se hvata. */
  peak = 0.02; /** Polumjer izgorjelog dijela (m), jačina plamena i koliko dugo tinja. */ char = 0; flame = 0; smolder = 0; burning = false;
  private geo = new THREE.BufferGeometry(); private cur = new Float32Array(SN * 3); private to = new Float32Array(SN * 3); private pos: THREE.BufferAttribute; private uv: THREE.BufferAttribute; private last = ''; private settle = 0; private mix = 0;
  constructor(knit: THREE.Texture | null) {
    this.mat = new THREE.MeshStandardMaterial({ map: canvasTex(1024, 1434, weave), roughness: 0.96, side: THREE.DoubleSide, normalMap: knit, normalScale: new THREE.Vector2(0.35, 0.35) }); this.mat.map!.wrapS = this.mat.map!.wrapT = THREE.MirroredRepeatWrapping; this.skin = new SpongeSkin(this.mat, true);
    const idx: number[] = [], M = NS + 1; for (let j = 0; j < NT; j++) for (let i = 0; i < NS; i++) { const a = j * M + i; idx.push(a, a + M, a + 1, a + 1, a + M, a + M + 1); }
    this.pos = new THREE.BufferAttribute(new Float32Array(SN * 3), 3); this.uv = new THREE.BufferAttribute(new Float32Array(SN * 2), 2); this.geo.setAttribute('position', this.pos); this.geo.setAttribute('uv', this.uv); this.geo.setIndex(idx); this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.3);
    for (let j = 0; j <= NT; j++) for (let i = 0; i <= NS; i++) this.uv.setXY(j * M + i, (0.13 + i / NS * 0.21) / W, 1 - (0.018 + j / NT * 0.3) / L);
    const o = new THREE.Mesh(this.geo, this.mat); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; this.group.add(o); this.crumple(); this.cur.set(this.to); this.bunch(); this.pose(0);
  }
  /** Novi nabori. `wet` ih polegne, a `tight` (tek iscijeđena) ih usitni i usmjeri. */
  crumple(wet = 0, tight = false) {
    const F: Fold[] = [], lie = rnd() * TAU, n = tight ? 19 : 11 + Math.floor(rnd() * 5); for (let i = 0; i < n; i++) { const a = tight ? lie + (rnd() - 0.5) * 0.8 : rnd() * TAU, big = !tight && i < 4; F.push({ nx: Math.cos(a), nz: Math.sin(a), c: (rnd() - 0.5) * 0.13, w: (big ? 0.0085 : 0.0042) + 0.004 * rnd(), h: ((big ? 0.013 : 0.0055) + 0.007 * rnd()) * (1 - 0.45 * wet), m: (rnd() - 0.5) * 0.1, l: 0.035 + 0.05 * rnd() }); }
    // jedan nabor uvijek prolazi sredinom: za njega se krpa hvata
    F[0].c = 0; F[0].m = 0; F[0].h = 0.017 * (1 - 0.3 * wet); F[0].l = 0.06; const D = 0.15, wide = 0.21, turn = (rnd() - 0.5) * 0.5, slip = [(rnd() - 0.5) * 0.022, (rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.22], cn = [rnd(), rnd(), rnd(), rnd()], ph = Array.from({ length: 6 }, () => rnd() * TAU), M = NS + 1; let mx = 0, mz = 0;
    for (let j = 0; j <= NT; j++) for (let i = 0; i <= NS; i++) {
      const s = i / NS * 2 - 1, arc = j / NT * 2 * D, up = arc > D, k = (up ? arc - D : D - arc) / D, over = ease((arc - D + 0.008) / 0.016); let x = s * wide / 2, z = -D / 2 + k * D;
      const pull = Math.abs(s) ** 3 * Math.abs(2 * k - 1) ** 3 * (0.1 + 0.24 * cn[(s > 0 ? 1 : 0) + (k > 0.5 ? 2 : 0)]); x *= 1 - pull; z *= 1 - pull; if (!up) { const c = Math.cos(slip[2]), q = Math.sin(slip[2]), a = x + slip[0] * k; z += slip[1] * k; x = a * c - z * q * k; z = z + a * q * k; }
      let h = 0, dx = 0, dz = 0; for (const f of F) { const d = x * f.nx + z * f.nz - f.c, l = (-x * f.nz + z * f.nx - f.m) / f.l, e = Math.exp(-(l ** 4)); h += f.h * Math.exp(-((d / f.w) ** 2)) * e; const t = Math.tanh(d / f.w) * f.h * 0.85 * e; dx -= f.nx * t; dz -= f.nz * t; }
      const edge = Math.max(Math.abs(s), Math.abs(2 * k - 1)), fine = 0.0009 * (tight ? 2 : 1) * (Math.sin(x * 260 + z * 130 + ph[0]) + Math.sin(z * 310 - x * 90 + ph[1])), lift = 0.006 * (1 - 0.7 * wet) * ease((edge - 0.72) / 0.28) * Math.max(0, Math.sin(s * 5 + k * 6 + ph[2]) + 0.25);
      h = 0.032 * Math.tanh((h + lift) / 0.032) * (0.42 + 0.58 * over) + 0.0016 + 0.0042 * over + Math.abs(fine) * 0.8; const X = x + dx, Z = z + dz, c = Math.cos(turn), q = Math.sin(turn), v = (j * M + i) * 3; this.to[v] = X * c + Z * q; this.to[v + 1] = h; this.to[v + 2] = -X * q + Z * c; mx += this.to[v]; mz += this.to[v + 2];
    }
    mx /= SN; mz /= SN; let top = 0; for (let v = 0; v < SN * 3; v += 3) { this.to[v] -= mx; this.to[v + 2] -= mz; if (Math.hypot(this.to[v], this.to[v + 2]) < 0.018) top = Math.max(top, this.to[v + 1]); } this.next = top; this.mix = 1;
  }
  private next = 0.02;
  /** Udarac čekićem: nabori se spljošte. */
  mash(p: number) { for (let v = 1; v < SN * 3; v += 3) this.to[v] = 0.0014 + (this.to[v] - 0.0014) * (1 - 0.7 * p); this.next *= 1 - 0.6 * p; this.mix = 1; }
  /** Oblik se polako promijeni u novi. */
  ease(dt: number, rate = 9) { if (!this.mix) return; const k = 1 - Math.exp(-dt * rate); this.mix *= 1 - k; if (this.mix < 0.004) this.mix = 0; const q = this.mix ? k : 1; for (let v = 0; v < this.cur.length; v++) this.cur[v] += (this.to[v] - this.cur[v]) * q; this.peak += (this.next - this.peak) * q; this.last = ''; }
  /** Padne iz šake: prvo je skupljena, a pri dodiru se raširi. */
  drop() { for (let v = 0; v < SN * 3; v += 3) { this.cur[v] = this.to[v] * 0.62; this.cur[v + 1] = this.to[v + 1] * 1.5 + 0.006; this.cur[v + 2] = this.to[v + 2] * 0.62; } this.mix = 1; this.last = ''; }
  /** `lift` je koliko je uhvaćeni nabor iznad mjesta na kojem leži; `edge` je rub hrpe preko kojeg krpa visi. */
  pose(lift: number, edge: Ledge | null = null) {
    const key = `${lift.toFixed(4)}|${edge ? `${edge.x.toFixed(4)}|${edge.z.toFixed(4)}|${edge.rot.toFixed(3)}` : ''}`; if (key === this.last) return; this.last = key; const o = this.pos.array as Float32Array, s = this.cur, rise = ease(lift / 0.03), hang = 1 - ease(lift / 0.05), c = edge ? Math.cos(edge.rot) : 1, q = edge ? Math.sin(edge.rot) : 0, H = 0.2;
    for (let v = 0; v < s.length; v += 3) {
      let x = s[v], y = s[v + 1], z = s[v + 2]; if (lift > 1e-4) { const d = Math.hypot(x, z), a = Math.atan2(x, z), t = Math.min(d, lift), out = d - t + t * 0.17 * (1 + 0.4 * Math.sin(a * 5 + d * 30)), f = d > 1e-5 ? out / d : 0; x += (x * f - x) * rise; z += (z * f - z) * rise; y = Math.max(y * (1 - 0.6 * rise), lift - t * 0.985 + (this.peak * rise + (y - this.peak * 0) * (1 - rise)) * 1 - (d > lift ? 0 : 0)); }
      if (edge && hang > 0) { let wx = edge.x + c * x + q * z, wz = edge.z - q * x + c * z; const sx = Math.abs(wx) - H, sz = Math.abs(wz) - H, m = Math.max(sx, sz); if (m > 0) { const outward = 0.002 + y * 0.75 + 0.004 * ease(m / 0.012); const tx = sx >= sz ? Math.sign(wx) * (H + outward) : wx, tz = sx >= sz ? wz : Math.sign(wz) * (H + outward), r = Math.min(1, m / 0.006); wx += (tx - wx) * hang * r; wz += (tz - wz) * hang * r; y += (-m - y) * hang * r; const lx = wx - edge.x, lz = wz - edge.z; x = c * lx - q * lz; z = q * lx + c * lz; } }
      o[v] = x; o[v + 1] = y; o[v + 2] = z;
    } this.pos.needsUpdate = true; this.geo.computeVertexNormals();
  }
  /** Krpa skupljena pod dlanom: puna nabora, uz pod joj vire skuti. Svaki put drukčija. */
  bunch(tight = false) {
    const A = 72, B = 34, n = A * (B - 1) + 2, p = new Float32Array(n * 3), uv = new Float32Array(n * 2), F: { a: number; b: number; f: number; h: number }[] = Array.from({ length: tight ? 9 : 6 }, () => ({ a: rnd() * TAU, b: rnd() * TAU, f: (tight ? 95 : 55) + 60 * rnd(), h: 0.0011 + 0.0017 * rnd() })), sk = [3 + Math.floor(rnd() * 3), rnd() * TAU, rnd() * TAU], u0 = 0.1 + 0.2 * rnd(), v0 = 0.12 + 0.35 * rnd(), tn = rnd() * TAU, idx: number[] = [], at = (j: number, i: number) => j === 0 ? 0 : j === B ? n - 1 : 1 + (j - 1) * A + i % A;
    const put = (j: number, i: number) => {
      const th = j / B * Math.PI, ph = i / A * TAU, st = Math.sin(th) ** 0.62, ct = Math.cos(th), r8 = (Math.abs(Math.cos(ph)) ** 5 + Math.abs(Math.sin(ph)) ** 5) ** -0.2; let x = Math.cos(ph) * r8 * st, z = Math.sin(ph) * r8 * st, y = 0.0245 + 0.0245 * Math.sign(ct) * Math.abs(ct) ** 0.7; const hem = Math.exp(-(((y - 0.007) / 0.007) ** 2)) * st, wave = Math.max(0, Math.sin(ph * sk[0] + sk[1]) * 0.6 + Math.sin(ph * 7 + sk[2]) * 0.4); x *= 0.074 * (1 + 0.17 * hem * wave); z *= 0.049 * (1 + 0.24 * hem * wave);
      let d = 0, su = 0, sv = 0; for (const f of F) { const s = Math.sin((x * Math.cos(f.a) + z * Math.sin(f.a) + y * 0.8) * f.f + f.b), e = 1 - Math.abs(s); d += f.h * (e ** 3 - 0.3); su += Math.cos(f.a) * s * 0.006; sv += Math.sin(f.a) * s * 0.006; } const l = Math.hypot(x, z) || 1, low = ease(y / 0.012); x += x / l * d * st * 0.9 * low; z += z / l * d * st * 0.9 * low; y = Math.max(0.0006, y + d * Math.max(0, ct) * 1.1); const v = at(j, i); p[v * 3] = x; p[v * 3 + 1] = y; p[v * 3 + 2] = z;
      const wrapY = 0.052 - y, U = x * 1.15 + x / l * wrapY + su, V = z * 1.15 + z / l * wrapY + sv; uv[v * 2] = (u0 + U * Math.cos(tn) + V * Math.sin(tn)) / W; uv[v * 2 + 1] = (v0 - U * Math.sin(tn) + V * Math.cos(tn)) / L;
    };
    put(0, 0); put(B, 0); for (let j = 1; j < B; j++) for (let i = 0; i < A; i++) put(j, i); for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const a = at(j, i), b = at(j, i + 1), c = at(j + 1, i), d = at(j + 1, i + 1); if (j) idx.push(a, b, c); if (j < B - 1) idx.push(b, d, c); }
    this.wad.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.wad.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); this.wad.setIndex(idx); this.wad.computeVertexNormals(); this.wad.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.4);
  }
  /** Čik je ostao na suhoj krpi. */
  light() { this.burning = true; this.smolder = 0; this.flame = 0; this.char = Math.max(this.char, 0.004); }
  quench() { this.burning = false; this.flame = 0; this.smolder = 0; }
  /** Nova, čista krpa. */
  renew() { this.quench(); this.char = 0; this.skin.clear(); this.crumple(); this.cur.set(this.to); this.peak = this.next; this.mix = 0; this.last = ''; this.bunch(); }
  /** Vatra se širi od čika prema rubu; vraća je li krpa upravo do kraja izgorjela. */
  burn(dt: number, now: number, cam: THREE.Camera, low: boolean) {
    if (this.burning) { this.smolder += dt; if (this.smolder > 3.2) this.flame = Math.min(1, this.flame + dt / 5); this.char += dt * (0.0032 + 0.0036 * this.flame); } this.skin.burn(this.char, this.burning ? 0.55 + 0.45 * this.flame : 0);
    this.fire.update(this.flame * (this.char > 0.11 ? clamp((0.142 - this.char) / 0.032, 0, 1) : 1), this.char, this.group, this.peak, now, cam, low); if (this.burning && this.char > 0.142) { this.quench(); return true; } return false;
  }
}

/** Plamen: jezici koji ližu uz rub izgorjelog kruga, uvijek okrenuti prema kameri. */
export class Fire {
  readonly root = new THREE.Group(); readonly lamp = new THREE.PointLight(0xff8a3a, 0, 2.6, 1.9); private mesh: THREE.InstancedMesh; private look: THREE.InstancedBufferAttribute; private u = { uT: { value: 0 } }; private m = new THREE.Matrix4(); private v = new THREE.Vector3(); private s = new THREE.Vector3(); private q = new THREE.Quaternion(); private c = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0);
  private bits = Array.from({ length: 15 }, (_, i) => ({ a: i / 15 * TAU + 0.6 * rnd(), r: i < 5 ? 0.35 * rnd() : 0.6 + 0.5 * rnd(), h: 0.65 + 0.6 * rnd(), s: rnd() * 40, f: 2.4 + 2.4 * rnd() }));
  constructor() {
    const g = new THREE.PlaneGeometry(1, 1, 1, 6); g.translate(0, 0.5, 0); this.look = new THREE.InstancedBufferAttribute(new Float32Array(30), 2); g.setAttribute('aLook', this.look);
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: this.u, vertexShader: 'attribute vec2 aLook; varying vec2 vQ,vL; void main(){ vQ=uv; vL=aLook; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
      fragmentShader: `uniform float uT; varying vec2 vQ,vL; float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.)),f.x),f.y); }
        void main(){ float y=vQ.y, t=uT*1.9+vL.x; float w=n(vec2(vQ.x*3.+vL.x,y*2.6-t))*.62+n(vec2(vQ.x*7.-vL.x,y*6.-t*2.1))*.38; float x=(vQ.x-.5)*2.+(w-.5)*1.15*y; float body=1.-abs(x)/max(.02,(.78-.72*pow(y,.8))*(.5+.5*smoothstep(0.,.16,y))); float a=clamp(body+(w-.5)*.75*(.3+y),0.,1.)*smoothstep(1.,.55,y+.45*(1.-w)); a*=smoothstep(0.,.07,y)*vL.y; if(a<.01) discard;
          vec3 c=mix(vec3(1.7,.2,.015),mix(vec3(2.9,.95,.12),vec3(3.2,2.1,.75),smoothstep(.45,.95,a)),smoothstep(.08,.5,a)); c=mix(c,vec3(.12,.3,1.5),.55*smoothstep(.12,0.,y)); gl_FragColor=vec4(c*a*.8,1.); }` }), 15); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.visible = false; this.root.add(this.mesh, this.lamp);
  }
  update(k: number, r: number, at: THREE.Object3D, peak: number, now: number, cam: THREE.Camera, low: boolean) {
    this.mesh.visible = k > 0.01; if (!this.mesh.visible) { this.lamp.intensity = 0; return; } this.u.uT.value = now % 1000; const R = Math.min(0.075, 0.012 + r * 0.72), p = at.position;
    this.bits.forEach((b, i) => { const on = clamp(k * 1.7 - i / 15 * 0.7, 0, 1), d = R * b.r, H = (0.055 + 0.13 * k) * b.h * (1.08 - 0.45 * b.r) * (0.86 + 0.14 * Math.sin(now * b.f * 3 + b.s)) * on; this.v.set(p.x + Math.cos(b.a) * d, p.y + 0.004 + peak * 0.35 * (1 - b.r), p.z + Math.sin(b.a) * d); this.c.copy(cam.position).sub(this.v); this.q.setFromAxisAngle(this.up, Math.atan2(this.c.x, this.c.z)); this.s.set(H * 0.62 + 0.012, Math.max(0.001, H), 1); this.mesh.setMatrixAt(i, this.m.compose(this.v, this.q, this.s)); this.look.setXY(i, b.s + Math.floor(now * 0.4 + b.a) * 0.0, on); });
    this.mesh.instanceMatrix.needsUpdate = this.look.needsUpdate = true; this.lamp.position.set(p.x, p.y + 0.1 + 0.05 * k, p.z); this.lamp.intensity = low ? 0 : k * (0.5 + 0.1 * Math.sin(now * 17) + 0.08 * Math.sin(now * 29 + 1) + 0.05 * Math.sin(now * 43));
  }
}
