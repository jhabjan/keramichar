import * as THREE from 'three';
import { PROPS } from './layout.ts';

const B = PROPS.bucket, TURN = 0.5, FLOOR = 0.013, N = 52, RINGS = 26, SEG = 72, NN = N * N, GRAINS = 420;
/** Propisani omjer s vreće: 6,5 l na 25 kg. Litra vode zauzme litru, a kilogram praha u gotovoj masi POWDER litara; rasuti prah zauzima LOOSE više. */
export const POWDER = 0.5275, LOOSE = 0.19, IDEAL = 0.26, FULL = 6.6;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Unutarnji polumjer kante na visini y. */
const wall = (y: number) => B.r * (y < B.h * 0.6 ? 0.78 + 0.12 * (y - 0.012) / (B.h * 0.6 - 0.012) : 0.9 + 0.05 * (y - B.h * 0.6) / (B.h * 0.4));
const DY = 0.002, TABLE = (() => { const a = [0]; for (let y = FLOOR; y < B.h; y += DY) a.push(a[a.length - 1] + Math.PI * wall(y + DY / 2) ** 2 * DY * 1000); return a; })();
/** Visina mase za zadane litre. */
const levelOf = (l: number) => { let i = 1; while (i < TABLE.length - 1 && TABLE[i] < l) i++; return FLOOR + (i - 1 + (l - TABLE[i - 1]) / (TABLE[i] - TABLE[i - 1])) * DY; };

const RND = Float32Array.from({ length: NN }, (_, i) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); });
const RN = 22, SN = 16;
const tube = () => { const g = new THREE.BufferGeometry(), idx: number[] = [], uv = new Float32Array((RN + 1) * (SN + 1) * 2); for (let i = 0; i <= RN; i++) for (let j = 0; j <= SN; j++) { const k = i * (SN + 1) + j; uv[k * 2] = j / SN; if (i < RN && j < SN) idx.push(k, k + 1, k + SN + 1, k + 1, k + SN + 2, k + SN + 1); } g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(uv.length / 2 * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); return g; };
/** Cijev koja pada u luku: `size` vraća polumjere (u smjeru pada, poprijeko) za t od 0 do 1. */
const shape = (m: THREE.Mesh, from: THREE.Vector3, dir: THREE.Vector3, floor: number, v0: number, size: (t: number) => [number, number], time: number, wob: number) => {
  const p = m.geometry.attributes.position as THREE.BufferAttribute, uv = m.geometry.attributes.uv as THREE.BufferAttribute, H = Math.max(0.01, from.y - floor), T = (-0.25 + Math.sqrt(0.0625 + 19.62 * H)) / 9.81, n = Math.hypot(dir.x, dir.z) || 1, dx = dir.x / n, dz = dir.z / n;
  for (let i = 0; i <= RN; i++) { const q = i / RN, t = q * T, y = from.y - 0.25 * t - 4.905 * t * t, o = v0 * t, [a, b] = size(q), k = 1 + wob * Math.sin(y * 95 + time * 41) * q, sx = wob * 0.012 * Math.sin(y * 40 + time * 23) * q; for (let j = 0; j <= SN; j++) { const h = j / SN * Math.PI * 2, u = Math.cos(h) * a * k + o + sx, v = Math.sin(h) * b * (2 - k) + sx, c = i * (SN + 1) + j; p.setXYZ(c, from.x + dx * u - dz * v, y, from.z + dz * u + dx * v); uv.setXY(c, j / SN, from.y - y); } }
  p.needsUpdate = uv.needsUpdate = true; m.geometry.computeVertexNormals(); return v0 * T;
};
/** Voda koja pada: proziran, sjajan mlaz. Prah koji pada: gusta zrnata zavjesa s poderanim rubom. */
const falling = (time: { value: number }, water: boolean) => {
  const m = new THREE.MeshStandardMaterial({ color: water ? 0xc4d8dd : 0xd2cdc0, roughness: water ? 0.04 : 1, transparent: true, depthWrite: !water, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    s.uniforms.uTime = time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vF; uniform float uTime; float fh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float fn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); float w=24.; return mix(mix(fh(vec2(mod(i.x,w),i.y)),fh(vec2(mod(i.x+1.,w),i.y)),f.x),mix(fh(vec2(mod(i.x,w),i.y+1.)),fh(vec2(mod(i.x+1.,w),i.y+1.)),f.x),f.y); }`)
      .replace('#include <color_fragment>', water ? `#include <color_fragment>
        float fr=1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),st=fn(vec2(vF.x*24.,(vF.y-uTime*1.5)*26.)); diffuseColor.a=clamp(mix(.2,.88,fr*fr)+smoothstep(.6,.95,st)*.45,0.,.95);`
      : `#include <color_fragment>
        float g1=fn(vec2(vF.x*24.,(vF.y-uTime*1.2)*34.)),g2=fn(vec2(vF.x*24.*4.,(vF.y-uTime*1.25)*210.)),k=g1*.6+g2*.4; float nv=abs(dot(normalize(vNormal),normalize(vViewPosition))); diffuseColor.rgb*=.86+.26*g2; diffuseColor.a=smoothstep(.12+.9*vF.y,.5+.9*vF.y,k+.12)*smoothstep(.05,.7,nv)*.92;`);
  }; m.customProgramCacheKey = () => water ? 'fallW' : 'fallP'; return m;
};

/** Tanak mlaz iz vrča ili boce, u boji onoga što se toči. */
export class Jet {
  readonly mesh: THREE.Mesh; private time = { value: 0 };
  constructor(color: number) { const m = falling(this.time, true); m.color.setHex(color); this.mesh = new THREE.Mesh(tube(), m); this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; }
  /** Vraća koliko daleko od izljeva mlaz padne. */
  pour(from: THREE.Vector3 | null, r = 0, dir?: THREE.Vector3, floor = 0, dt = 0): number { this.mesh.visible = !!from; if (!from || !dir) return 0; this.time.value = (this.time.value + dt) % 1000; return shape(this.mesh, from, dir, floor, 0.13, t => [r * (0.7 + 0.3 * Math.min(1, t * 4)) / Math.sqrt(1 + t * 1.4), r * (1.5 - 0.5 * Math.min(1, t * 4)) / Math.sqrt(1 + t * 1.4)], this.time.value, 0.08); }
}

/** Ljepilo u kanti: prah i voda se važu, a površina pamti svaki zahvat gleterom. */
export class Mortar {
  readonly mesh: THREE.Mesh; readonly grains: THREE.InstancedMesh; readonly puffs: THREE.InstancedMesh; readonly stream: THREE.Mesh; readonly powder: THREE.Mesh;
  /** Prah (kg), voda (l), koliko je zamiješano (0 do 1) i voda koja još slobodno pliva (l). */
  p = 0; w = 0; mixed = 1; free = 0; level = FLOOR;
  /** Prah koji još nije umiješan (kg). */
  loose = 0; private rip = { value: new THREE.Vector4(0, 0, 0, 0) }; private time = { value: 0 }; private hit = 0;
  private d = new Float32Array(NN); private pw = new Float32Array(NN); private lu = new Float32Array(NN); private t0 = new Float32Array(NN); private inn: number[] = []; private awake = 1;
  private pos: THREE.BufferAttribute; private look: THREE.BufferAttribute; private tone = { value: 1 }; private wet = { value: 0 };
  private g: { p: THREE.Vector3; v: THREE.Vector3; live: boolean; s: number }[] = []; private u: { p: THREE.Vector3; t: number; s: number }[] = []; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private s = new THREE.Vector3();

  constructor(base: THREE.MeshStandardMaterial) {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (Math.hypot(this.un(i), this.un(j)) <= 1) this.inn.push(j * N + i);
    const n = (RINGS + 1) * SEG, geo = new THREE.BufferGeometry(), idx: number[] = []; this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.look = new THREE.BufferAttribute(new Float32Array(n * 4), 4);
    for (let i = 0; i < RINGS; i++) for (let j = 0; j < SEG; j++) { const a = i * SEG + j, b = i * SEG + (j + 1) % SEG; idx.push(a, b, a + SEG, b, b + SEG, a + SEG); }
    geo.setAttribute('position', this.pos); geo.setAttribute('aLook', this.look); geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); geo.setIndex(idx); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0).map((_, k) => k % 3 === 1 ? 1 : 0), 3));
    const mat = base.clone(); mat.onBeforeCompile = s => {
      s.uniforms.uRip = this.rip; s.uniforms.uTime = this.time; s.uniforms.uTone = this.tone; s.uniforms.uWet = this.wet; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aLook; varying vec4 vLook; varying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook=aLook; vL=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vLook; varying vec3 vL; uniform float uTone,uWet,uTime; uniform vec4 uRip; float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x),mix(h21(i+vec2(0.,1.)),h21(i+vec2(1.,1.)),f.x),f.y); } float powd,watr;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          { float n1=vn(vL.xz*210.),n2=vn(vL.xz*70.+7.),n3=vn(vL.xz*900.);
            // suho zrno u još nezamiješanoj masi viri kao svijetle grudice
            float gr=smoothstep(.10,.0,(n1*.6+n2*.4)-vLook.z*.72+.04); powd=clamp(max(smoothstep(.12,.55,vLook.x+.25*(n2-.5)),gr*.85),0.,1.); watr=clamp(vLook.y,0.,1.)*(1.-powd);
            diffuseColor.rgb*=uTone*(.86+.28*n2); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.60,.585,.545)*(.74+.3*n3+.2*n2)*(.8+.2*smoothstep(.3,.9,vLook.x)),powd); // voda je mutna od starog ljepila; ispod mlaza je pjena
            float rd=distance(vL.xz,uRip.xy),fo=uRip.z*smoothstep(.055,.012,rd)*smoothstep(.42,.7,vn(vL.xz*620.+vec2(uTime*3.,-uTime*2.))+.25*vn(vL.xz*1500.-uTime*4.)); diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.25,.31,.32)*(.9+.2*n2),diffuseColor.rgb*.8,.22),watr); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.86,.87),fo*watr); }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(clamp(roughnessFactor-uWet,.16,1.),.97,powd),.05,watr);')
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=vLook.w; reflectedLight.indirectSpecular*=vLook.w*vLook.w;').replace('#include <normal_fragment_maps>', 'vec3 nFlat=normal;\n#include <normal_fragment_maps>\nnormal=normalize(mix(normal,nFlat,max(watr,uWet*.8)));\nif(watr>.01){ vec2 q=vL.xz-uRip.xy; float l=length(q)+1e-4,am=uRip.z*exp(-l*14.); vec2 g=q/l*cos(l*330.-uTime*26.)*am*.55; g+=uRip.w*vec2(vn(vL.xz*85.+uTime*1.7)-.5,vn(vL.zx*85.-uTime*1.9)-.5)*.6; normal=normalize(normal+(viewMatrix*vec4(g.x,0.,g.y,0.)).xyz*watr); }');
    }; mat.customProgramCacheKey = () => 'mortar'; mat.side = THREE.DoubleSide;
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.receiveShadow = true; this.mesh.castShadow = false; this.mesh.frustumCulled = false;
    const powder = new THREE.MeshStandardMaterial({ color: 0xb4b1a8, roughness: 1 }), z = new THREE.Matrix4().makeScale(0, 0, 0);
    this.grains = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), powder, GRAINS); for (let i = 0; i < GRAINS; i++) { this.g.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), live: false, s: 0 }); this.grains.setMatrixAt(i, z); } this.grains.frustumCulled = false; this.grains.castShadow = true;
    // oblačić prašine iz kante: rijedak i neravan, da se kroz njega vidi prah
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!; for (let i = 0; i < 46; i++) { const a = Math.random() * 6.28, q = 34 * Math.sqrt(Math.random()), px = 64 + Math.cos(a) * q, py = 64 + Math.sin(a) * q, R = 8 + Math.random() * 20, r = x.createRadialGradient(px, py, 0, px, py, R); r.addColorStop(0, 'rgba(120,117,109,.03)'); r.addColorStop(1, 'rgba(150,146,136,0)'); x.fillStyle = r; x.fillRect(0, 0, 128, 128); }
    this.puffs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 1, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }), 26); for (let i = 0; i < 26; i++) { this.u.push({ p: new THREE.Vector3(), t: 9, s: 0 }); this.puffs.setMatrixAt(i, z); } this.puffs.frustumCulled = false; this.puffs.renderOrder = 3; this.puffs.receiveShadow = this.grains.receiveShadow = true;
    this.stream = new THREE.Mesh(tube(), falling(this.time, true)); this.powder = new THREE.Mesh(tube(), falling(this.time, false)); for (const m of [this.stream, this.powder]) { m.visible = false; m.frustumCulled = false; m.renderOrder = 2; m.receiveShadow = true; } this.powder.castShadow = true; this.reset();
  }
  private un(i: number) { return i / (N - 1) * 2 - 1; }
  get litres() { return this.w + this.p * POWDER; }
  /** Stvarni obujam u kanti: rasuti prah je pun zraka pa razina pri miješanju malo padne. */
  private get bulk() { return this.litres + this.loose * LOOSE; }
  /** Voda prema prahu u odnosu na propisano: 1 je točno, više je rjeđe. */
  get ratio() { return this.p < 0.01 ? (this.w > 0.01 ? 9 : 1) : this.w / this.p / IDEAL; }
  get runny() { return clamp((this.ratio - 1.1) / 0.35, 0, 1); }
  get dry() { return clamp((0.9 - this.ratio) / 0.3, 0, 1); }
  get radius() { return wall(this.level); }
  /** Štefov ostatak na dnu: dovoljno za početak, a možda i za kraj. */
  reset() { this.set(1.3, 1, IDEAL); }
  set(litres: number, mixed: number, wpk: number) { this.p = litres / (wpk + POWDER); this.w = this.p * wpk; this.mixed = mixed; this.free = 0; this.loose = this.p * (1 - mixed) * 0.6; this.pw.fill(0); this.lu.fill(1 - mixed); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = this.un(i), z = this.un(j), r = Math.hypot(x, z), a = Math.atan2(z, x); this.d[j * N + i] = 0.0045 * Math.sin(r * 15 - a * 2) * Math.min(1, r * 4) + 0.003 * Math.sin(x * 9 + 2) * Math.sin(z * 7) + 0.006 * Math.exp(-((x + 0.4) ** 2 + (z - 0.2) ** 2) * 16); } this.awake = 1; }
  load(s: { p: number; w: number; mixed: number }) { this.set(1, s.mixed, IDEAL); this.p = s.p; this.w = s.w; this.awake = 1; }
  /** Iz prostorije u kantu, u jedinicama polumjera. */
  private loc(x: number, z: number): [number, number] { const c = Math.cos(TURN), s = Math.sin(TURN), dx = x - B.x, dz = z - B.z, R = this.radius; return [(c * dx - s * dz) / R, (s * dx + c * dz) / R]; }

  /**
   * Gleter prođe kroz masu od (x0, z0) do (x1, z1) i odnese najviše `vol` litara. Iza sebe ostavi udubinu s nasipom sa strane.
   * Vraća koliko je stvarno zahvatio.
   */
  carve(x0: number, z0: number, x1: number, z1: number, vol: number): number {
    const got = Math.min(vol, Math.max(0, this.litres - 0.06)); if (got <= 0) return 0; const [ax, az] = this.loc(x0, z0), [bx, bz] = this.loc(x1, z1), R = this.radius; let ux = bx - ax, uz = bz - az; const len = Math.hypot(ux, uz) || 1; ux /= len; uz /= len;
    const dep = FLOOR - this.level, cut: number[] = []; let sum = 0; for (const k of this.inn) { const x = this.un(k % N), z = this.un(Math.floor(k / N)), t = clamp((x - ax) * ux + (z - az) * uz, 0, len), px = x - ax - ux * t, pz = z - az - uz * t, along = px * ux + pz * uz, side = -px * uz + pz * ux, w = Math.exp(-((side / 0.47) ** 4) - (along / 0.24) ** 2) * clamp((this.d[k] - dep) / 0.004, 0, 1); cut.push(w); sum += w; const rim = Math.exp(-(((Math.abs(side) - 0.6) / 0.1) ** 2) - (along / 0.3) ** 2); this.d[k] += rim * got * 0.006; }
    const cell = (2 * R / (N - 1)) ** 2 * 1000, A = sum > 0 ? got * 1.15 / (sum * cell) : 0; this.inn.forEach((k, i) => { this.d[k] -= Math.min(A, 0.012) * cut[i]; });
    const f = got / this.litres; this.p *= 1 - f; this.w *= 1 - f; this.awake = 2; return got;
  }
  /** Višak s gletera vrati se u kantu kao gruda. */
  giveBack(l: number, ratio: number) { const r = ratio * IDEAL, p = l / (r + POWDER); this.p += p; this.w += p * r; this.heap(B.x, B.z, l, 0.3); }
  private heap(x: number, z: number, l: number, s: number) { const [cx, cz] = this.loc(x, z), R = this.radius, A = l / 1000 / (Math.PI * (s * R) ** 2); for (const k of this.inn) { const dx = this.un(k % N) - cx, dz = this.un(Math.floor(k / N)) - cz; this.d[k] += Math.min(A, 0.04) * Math.exp(-(dx * dx + dz * dz) / (s * s)); } this.awake = 2; }
  addPowder(kg: number, x: number, z: number) { this.p += kg; this.loose += kg; this.mixed = Math.min(this.mixed, Math.max(0, 1 - this.loose / this.p)); const [cx, cz] = this.loc(x, z); for (const k of this.inn) { const dx = this.un(k % N) - cx, dz = this.un(Math.floor(k / N)) - cz; this.pw[k] = Math.min(1, this.pw[k] + kg * 9 * Math.exp(-(dx * dx + dz * dz) / 0.2)); } this.heap(x, z, kg * 0.72, 0.36); }
  addWater(l: number, x: number, z: number) { this.w += l; this.free += l; this.hit = 0.25; { const [qx, qz] = this.loc(x, z); this.rip.value.x = qx * this.radius; this.rip.value.y = qz * this.radius; } this.mixed = Math.min(this.mixed, 0.95 * Math.max(0, 1 - this.free / this.w)); const [cx, cz] = this.loc(x, z); for (const k of this.inn) { const dx = this.un(k % N) - cx, dz = this.un(Math.floor(k / N)) - cz, e = Math.exp(-(dx * dx + dz * dz) / 0.03); this.d[k] -= l * 0.05 * e; this.pw[k] *= 1 - 0.5 * e * Math.min(1, l * 20); } this.awake = 2; }
  /** Mješalica u točki (x, z): vrti, guta prah i vodu te razbija grudice. Vraća otpor 0 do 1. */
  stir(x: number, z: number, speed: number, dt: number, now: number): number {
    const [cx, cz] = this.loc(x, z), R = this.radius, stiff = clamp(1.25 - this.ratio * 0.5, 0.25, 1.1); if (speed < 0.02 || this.litres < 0.05) return 0; const at = (f: Float32Array, u: number, v: number) => { const a = clamp((u + 1) / 2 * (N - 1), 0, N - 1.001), b = clamp((v + 1) / 2 * (N - 1), 0, N - 1.001), i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, k = j * N + i; return (f[k] * (1 - s) + f[k + 1] * s) * (1 - t) + (f[k + N] * (1 - s) + f[k + N + 1] * s) * t; };
    // vrtlog nosi sve sa sobom
    for (const f of [this.d, this.pw, this.lu]) { this.t0.set(f); for (const k of this.inn) { const u = this.un(k % N) - cx, v = this.un(Math.floor(k / N)) - cz, r2 = u * u + v * v, a = -9 * speed * dt * Math.exp(-r2 / 0.2), c = Math.cos(a), s = Math.sin(a), qx = cx + c * u - s * v, qz = cz + s * u + c * v, l = Math.max(1, Math.hypot(qx, qz) / (1 - 3 / N)); /* uz stijenku se ne uzima iz ćelija izvan kante, ondje bi grudice ostale zauvijek */ f[k] = at(this.t0, qx / l, qz / l); } }
    const hasWater = clamp(this.ratio * 1.4, 0.15, 1), hasPowder = this.p > 0.02 ? 1 : 0, ease = clamp(dt * 7 * speed, 0, 1); let sp = 0, sl = 0;
    for (const k of this.inn) { const u = this.un(k % N) - cx, v = this.un(Math.floor(k / N)) - cz, r = Math.hypot(u, v), w = (Math.exp(-((r / 0.48) ** 2)) + 0.1) * speed * dt; const eat = Math.min(this.pw[k], this.pw[k] * 2.6 * w * hasWater + 0.02 * w); this.pw[k] -= eat; this.lu[k] = clamp(this.lu[k] + eat * 0.7 - this.lu[k] * 1.15 * w * hasWater - 0.03 * w, 0, 1); const near = Math.exp(-((r / 0.62) ** 2)), form = -0.02 * Math.exp(-((r / 0.17) ** 2)) + 0.007 * Math.exp(-(((r - 0.42) / 0.16) ** 2)) + 0.0022 * Math.sin(r * 26 - Math.atan2(v, u) * 2 + now * 26) * near; this.d[k] += (form * (0.6 + 0.4 * stiff) - this.d[k]) * ease * near; sp += this.pw[k]; sl += this.lu[k]; }
    this.loose *= Math.exp(-dt * 0.9 * speed * hasWater); if (hasPowder) this.free *= Math.exp(-dt * 1.3 * speed); const n = this.inn.length; sp /= n; sl /= n; this.mixed = hasPowder ? clamp(1 - Math.max(sp * 1.2, sl * 1.6, this.free / 0.22), 0, 1) : 0; if (this.mixed > 0.965) { this.mixed = 1; this.free = this.loose = 0; this.pw.fill(0); this.lu.fill(0); /* glatka masa zadrži spiralu koju je ostavila mješalica */ const amp = 0.0034 * (1 - this.runny); for (const k of this.inn) { const u = this.un(k % N), v = this.un(Math.floor(k / N)), r = Math.hypot(u, v), a = Math.atan2(v, u); this.d[k] = this.d[k] * 0.3 + amp * (Math.sin(r * 15 + a * 2 + 1.3 * Math.sin(u * 4.1 + 1) * Math.sin(v * 3.3)) * (0.55 + 0.45 * Math.sin(a + r * 5)) + 0.7 * Math.sin(u * 9 + 2 * v) * Math.sin(v * 8 - u * 3)) * Math.min(1, r * 4); } } this.awake = 2; return clamp(stiff * (0.35 + 0.65 * Math.min(1, this.litres / 3)) + 0.25 * sp, 0, 1);
  }
  /** Smjer od sredine prema mjestu gdje je ostalo najviše praha i grudica, u udjelu polumjera. */
  lumps(): [number, number] { let best = -1, at: [number, number] = [0, 0]; for (let i = 0; i < 17; i++) { const r = i ? i < 7 ? 0.45 : 0.85 : 0, a = i * (i < 7 ? Math.PI / 3 : Math.PI / 5), cu = Math.cos(a) * r, cv = Math.sin(a) * r; let s = 0; for (const k of this.inn) { const u = this.un(k % N) - cu, v = this.un(Math.floor(k / N)) - cv; if (u * u + v * v < 0.12) s += this.pw[k] * 1.2 + this.lu[k] * 1.6; } if (s > best) { best = s; at = [cu, cv]; } } return at; }
  /** Prah padne kao zrnca, a nad kantom ostane oblačić. */
  dust(x: number, y: number, z: number, n: number) { for (let i = 0; i < n; i++) { const f = this.g.find(q => !q.live); if (!f) break; f.live = true; f.s = 0.0008 + 0.0022 * Math.random() ** 2; f.p.set(x + (Math.random() - 0.5) * 0.075, y - Math.random() * 0.03, z + (Math.random() - 0.5) * 0.05); f.v.set((Math.random() - 0.5) * 0.12, -0.3 - Math.random() * 0.5, (Math.random() - 0.5) * 0.12); } }
  puff(x: number, y: number, z: number, s: number) { const f = this.u.find(q => q.t > 1.7); if (!f) return; f.t = Math.random() * 0.2; f.s = s; f.p.set(x + (Math.random() - 0.5) * 0.1, y, z + (Math.random() - 0.5) * 0.1); }
  /** Mlaz vode od izljeva u luku do površine; null ga ugasi. `dir` je smjer u kojem istječe. */
  pour(from: THREE.Vector3 | null, r: number, dir?: THREE.Vector3, floor = this.level): number { this.stream.visible = !!from; if (!from || !dir) return 0; return shape(this.stream, from, dir, floor, 0.3, t => [r * (0.55 + 0.45 * Math.min(1, t * 4)) / Math.sqrt(1 + t * 1.2), r * (1.7 - 0.7 * Math.min(1, t * 4)) / Math.sqrt(1 + t * 1.2)], this.time.value, 0.12); }
  /** Zavjesa praha s ruba lopatice; `across` je smjer duž lopatice, `len` njezina poluduljina. */
  fall(from: THREE.Vector3 | null, across?: THREE.Vector3, len = 0.05, floor = this.level) { this.powder.visible = !!from; if (!from || !across) return; shape(this.powder, from, new THREE.Vector3(-across.z, 0, across.x), floor, 0.02, t => [0.008 + 0.02 * t, len * (1 - 0.12 * t)], this.time.value, 0.05); }

  update(dt: number, cam: THREE.Camera, y0: number) {
    this.time.value = (this.time.value + dt) % 1000; this.hit = Math.max(0, this.hit - dt); const R4 = this.rip.value; R4.z += ((this.hit > 0 ? 1 : 0) - R4.z) * (1 - Math.exp(-dt * (this.hit > 0 ? 8 : 2.2))); R4.w += (R4.z * 0.55 - R4.w) * (1 - Math.exp(-dt * 1.6));
    // prah koji pliva polako upija vodu i tone u grudicama
    if (this.loose > 0.01 && this.free > 0.05 && this.mixed < 1) { const e = 1 - Math.exp(-dt * 0.055); for (const k of this.inn) { const q = this.pw[k] * e * (this.pw[k] < 0.55 ? 3 : 0.5); this.pw[k] -= q; this.lu[k] = clamp(this.lu[k] + q, 0, 1); } this.awake = Math.max(this.awake, 0.3); }
    // zrnca i prašina
    for (let i = 0; i < GRAINS; i++) { const f = this.g[i]; if (!f.live) continue; f.v.y -= 9.81 * dt; f.p.addScaledVector(f.v, dt); if (f.p.y < this.level + y0) { f.live = false; this.grains.setMatrixAt(i, this.m.makeScale(0, 0, 0)); } else this.grains.setMatrixAt(i, this.m.compose(f.p, this.q.identity(), this.s.setScalar(f.s))); } this.grains.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.u.length; i++) { const f = this.u[i]; if (f.t > 1.7) { this.puffs.setMatrixAt(i, this.m.makeScale(0, 0, 0)); continue; } f.t += dt; f.p.y += dt * 0.07 * (1 - f.t / 2); const k = f.t / 1.7; this.puffs.setMatrixAt(i, this.m.compose(f.p, cam.quaternion, this.s.setScalar(f.s * (0.5 + 1.6 * Math.sqrt(k)) * Math.max(0, Math.min(1, (1 - k) * 2.5))))); } this.puffs.instanceMatrix.needsUpdate = true;
    if (this.awake <= 0) return; this.awake -= dt; const { d, inn } = this; this.level = levelOf(this.bulk); const R = this.radius, cell = 2 * R / (N - 1), dep = FLOOR - this.level;
    // gusta masa drži oblik dok nagib ne postane prestrm, rijetka se sama poravna
    const wetK = clamp((this.free - 0.27 * this.loose) / 0.15, 0, 1), T = (0.62 * (1 - this.runny) * (1 + 0.9 * this.dry) + 0.03) * (1 - 0.95 * wetK) * cell, rate = clamp(dt * (2.6 + 22 * this.runny + 30 * wetK) * (1 - 0.6 * this.dry), 0, 0.22);
    for (let it = 0; it < (this.mixed < 1 ? 5 : 2); it++) for (const k of inn) for (const [o, far] of [[k + 1, 1], [k + N, 1], [k + N + 1, 1.41], [k + N - 1, 1.41]]) { const x = this.un(o % N), z = this.un(Math.floor(o / N)); if (o >= NN || x * x + z * z > 1) continue; const loose = this.pw[k] > 0.3 && wetK < 0.5 && this.mixed < 1, heapT = (loose ? 0.5 * cell * (0.75 + 0.5 * RND[k]) : T) * far, e = d[k] - d[o], q = Math.abs(e) - heapT; if (q > 0) { const m = Math.sign(e) * q * (loose ? 0.22 : rate); d[k] -= m; d[o] += m; } }
    // prosjek ostaje na razini koju daje volumen; ispod dna nema mase
    for (let it = 0; it < 2; it++) { let s = 0, n = 0; for (const k of inn) { s += d[k]; if (d[k] > dep) n++; } const c = s / Math.max(1, n); for (const k of inn) d[k] = Math.max(dep, d[k] - (d[k] > dep ? c : 0)); }
    this.tone.value = 1 - 0.28 * this.runny + 0.35 * this.dry; this.wet.value = 0.14 + 0.24 * this.runny - 0.3 * this.dry;
    const uv = this.mesh.geometry.attributes.uv as THREE.BufferAttribute; for (let i = 0; i <= RINGS; i++) for (let j = 0; j < SEG; j++) {
      const r = i / RINGS, a = j / SEG * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a), u = clamp((cx * r * 0.985 + 1) / 2 * (N - 1), 0, N - 1.001), v = clamp((cz * r * 0.985 + 1) / 2 * (N - 1), 0, N - 1.001), ii = Math.floor(u), jj = Math.floor(v), s = u - ii, t = v - jj, k0 = jj * N + ii, at = (f: Float32Array) => { const w = [(1 - s) * (1 - t), s * (1 - t), (1 - s) * t, s * t], ks = [k0, k0 + 1, k0 + N, k0 + N + 1]; let q = 0, n = 0; for (let m = 0; m < 4; m++) if (this.ok(ks[m])) { q += w[m] * f[ks[m]]; n += w[m]; } return n > 0 ? q / n : 0; };
      const h = at(d), y = this.level + h, bare = y < FLOOR + 0.0004 + 0.0034 * (0.5 + 0.5 * Math.sin(cx * r * 11 + 2) * Math.cos(cz * r * 9 + cx * r * 4)) * clamp(1.4 - this.litres * 3, 0, 1), pw = at(this.pw), k = i * SEG + j, rr = wall(Math.max(FLOOR, y)) * 0.997 * r; this.pos.setXYZ(k, cx * rr, bare ? FLOOR - 0.007 : y + (i === RINGS ? 0.0016 * (1 - wetK) : 0), cz * rr); uv.setXY(k, cx * rr, cz * rr); this.look.setXYZW(k, pw, wetK * clamp((0.0045 - h) / 0.006, 0, 1), at(this.lu), clamp(0.72 + this.hollow(u, v, h) * 95, 0.22, 1.25) * (0.82 + 0.18 * this.level / B.h));
    }
    this.pos.needsUpdate = this.look.needsUpdate = uv.needsUpdate = true; this.mesh.geometry.computeVertexNormals();
  }
  /** Koliko točka strši iznad okoline (udubine su tamnije). */
  private hollow(u: number, v: number, h: number) { let s = 0, n = 0; for (const [a, b] of [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, 2], [2, -2], [-2, -2]]) { const i = Math.round(u) + a, j = Math.round(v) + b, k = j * N + i; if (i < 0 || j < 0 || i >= N || j >= N || !this.ok(k)) continue; s += this.d[k]; n++; } return n ? h - s / n : 0; }
  private mask: Uint8Array | null = null;
  private ok(k: number) { if (!this.mask) { this.mask = new Uint8Array(NN); for (const q of this.inn) this.mask[q] = 1; } return this.mask[k] === 1; }
}
