import * as THREE from 'three';
import { Debris } from './debris.ts';
import { lump, meshSdf } from './sdf.ts';
import type { Sdf } from './sdf.ts';
import { parizerMat } from './parizer.ts';
import { canvasTex } from './textures.ts';

const TAU = Math.PI * 2, clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), step = (a: number, b: number, v: number) => { const q = clamp((v - a) / (b - a), 0, 1); return q * q * (3 - 2 * q); };
/** Pola kruha: dužina ide po osi X, odrezana strana je na +X, a donja kora na y = 0. */
const HALF = 0.11, MID = 0.037, WIDE = 0.043;
/** Koliko deblji nadjev od parizera digne gornju polovicu. */
const FAT = 0.0046;
/** Što je u kruhu. */
export type Filling = 0 | 1;
export const PODRIGUSA: Filling = 0, PARIZER: Filling = 1;
/** Zagriza u pola kruha. */
export const BITES = 12;
/** Zadnji redni zagriz ide preko cijele širine, a nakon njega ostaje samo okrajak. */
const WHOLE = BITES - 2, DEEP = 0.031;

/** Kosi rezovi na kori: 0 je dno reza, 1 njegov rub. Isto računa i shader. */
const slash = (x: number, z: number) => { const u = (x + z * 0.62 + 0.0016 * Math.sin(z * 95 + 1.3) + 0.4) % 0.046 - 0.023, w = 0.0058 * Math.sqrt(Math.max(0, 1 - (z / 0.037) ** 2)); return w > 0.0004 ? u / w : 9; };
/** Vanjska kora, bez zagriza. */
const crust: Sdf = (x, y, z) => {
  const v = (y - MID) / MID, heel = Math.max(0, (0.04 - HALF - x) / 0.04), side = Math.abs(z / WIDE), up = Math.abs(v);
  const q = Math.pow(side ** 2.5 + up ** (v < 0 ? 4.2 : 2.3) + heel ** 2.5, 0.4), s = slash(x, z), cuts = step(0.15, 0.5, v) * (0.0031 * Math.exp(-1.5 * s * s) - 0.0015 * Math.exp(-(((s - 1.3) / 0.3) ** 2)));
  return (q - 1) * MID + cuts + 0.0013 * lump(x, y, z, 52) + 0.0006 * lump(x, y, z, 150);
};
/** Svaki zagriz je elipsoid koji prema odrezanoj strani odnese sve pred sobom. */
const mouth = (n: number): [number, number] => n < WHOLE ? [HALF - 0.004 + 0.001 * (n & 1) - 0.032 * (n >> 1), n & 1 ? -0.02 : 0.02] : [HALF - 0.004 - 0.032 * (WHOLE >> 1), 0];
const jawAt = (i: number, meat = false): Sdf => { const [cx, cz] = mouth(i), side = Math.sign(cz), wide = i === WHOLE ? 0.075 : 0.0285; return (x, y, z) => {
  const dx = Math.min(0, x - cx) / DEEP, dy = (y - MID) / 0.056, o = (z - cz) * side, dz = (meat && o > 0 ? o * 0.4 * side /* zubi povuku i ono što viri iz kruha */ : z - cz) / wide; return (1 - Math.hypot(dx, dy, dz)) * DEEP + 0.0011 * Math.abs(Math.sin(Math.atan2(dz, -dx + 1e-6) * 5.5 + i));
}; };
const bitten = (n: number, meat = false): Sdf => { const all = Array.from({ length: n }, (_, i) => jawAt(i, meat)); return (x, y, z) => { let d = -1; for (const f of all) d = Math.max(d, f(x, y, z)); return d; }; };
/** Gdje usta sad zagrizu, u mjerama kruha. */
export const biteAt = (n: number, out: THREE.Vector3) => { const [x, z] = mouth(Math.min(n, WHOLE)); return out.set(n <= WHOLE ? Math.min(HALF, x + 0.012) : 0.034 - HALF, MID, z); };
/** Gdje ga šaka drži; kad ga ostane malo, primi ga za sam kraj. */
export const holdAt = (n: number) => Math.max(-0.002 - HALF, HALF - 0.075 - 0.032 * (Math.min(n, WHOLE) >> 1));

/** Zrnasti šum u prostoru predmeta: rupice u sredini kruha i brašno na kori, bez šavova. */
const breadMat = (jaw: { value: THREE.Vector4 }) => {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.86 }); m.onBeforeCompile = s => {
    s.uniforms.uJaw = jaw; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uJaw; attribute float crust; varying float vCr; varying vec3 vOp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCr=crust; vOp=position;\n{ vec2 jd=(position.xz-uJaw.xy)/vec2(.03,.034); float jy=position.y-.037, ja=max(0.,abs(jy)-.0105); transformed.y-=sign(jy)*ja*uJaw.z*exp(-dot(jd,jd)); }');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying float vCr; varying vec3 vOp;
float h3(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return .5*n3(p)+.27*n3(p*2.1+3.)+.15*n3(p*4.3+7.)+.08*n3(p*8.7+1.); }
float pores(vec3 p){ p+=.0016*vec3(n3(p*160.),n3(p*160.+5.),n3(p*160.+9.)); float a=n3(p*vec3(520.,760.,600.)), b=n3(p*1300.+7.), c=n3(p*vec3(260.,390.,300.)+3.); return smoothstep(.5,.95,a)*.7+smoothstep(.5,.95,b)*.45+smoothstep(.62,.95,c)*1.1; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float cr=smoothstep(.35,.75,vCr), po=pores(vOp), big=fbm(vOp*46.), mid=fbm(vOp*165.+5.), fine=n3(vOp*950.);
vec3 crumbC=mix(vec3(.90,.72,.46),vec3(.97,.85,.63),smoothstep(.25,.7,big*.6+mid*.4)); crumbC=mix(crumbC,vec3(.66,.44,.22),min(1.,po)*.55)*(.92+.16*fine);
float top=smoothstep(.02,.066,vOp.y), up=smoothstep(.043,.054,vOp.y), w=.0058*sqrt(max(0.,1.-pow(vOp.z/.037,2.)))+.00001;
float sl=abs(mod(vOp.x+vOp.z*.62+.0016*sin(vOp.z*95.+1.3)+.4,.046)-.023)/w+(mid-.5)*1.5, open=smoothstep(1.25,.6,sl)*up, lip=smoothstep(.45,.0,abs(sl-1.35))*up;
float bake=big*1.15+top*.24+(mid-.5)*.75-.13;
vec3 crustC=mix(vec3(.60,.33,.115),vec3(.37,.155,.043),smoothstep(.22,.55,bake)); crustC=mix(crustC,vec3(.15,.052,.016),smoothstep(.52,.86,bake)*.85);
crustC*=.84+.32*fine; crustC=mix(crustC,vec3(.62,.37,.15),smoothstep(.6,.74,n3(vOp*250.+2.))*.28); crustC=mix(crustC,vec3(.13,.045,.014),lip*.6);
crustC=mix(crustC,mix(vec3(.78,.55,.28),vec3(.52,.27,.09),smoothstep(.3,.7,mid)),open*.88); crustC*=mix(.62,1.,smoothstep(.0,.012,vOp.y));
float dust=smoothstep(.40,.72,fbm(vOp*28.+11.))*smoothstep(.42,.72,fine*.45+mid*.6)*(.3+.7*top); crustC=mix(crustC,vec3(.84,.76,.64),dust*.5);
diffuseColor.rgb=mix(crumbC,crustC,cr); float hgt=mix(-.00055*po+.00035*mid+.00008*fine,.0016*mid+.0011*big+.00016*fine,cr);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(.96,mix(.56,.88,clamp(dust+open,0.,1.)),cr);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 px=dFdx(-vViewPosition), py=dFdy(-vViewPosition), r1=cross(py,normal), r2=cross(normal,px); float dt=dot(px,r1); normal=normalize(abs(dt)*normal-sign(dt)*(dFdx(hgt)*r1+dFdy(hgt)*r2)); }`);
  }; m.customProgramCacheKey = () => 'kruh'; return m;
};

/** Podriguša je tamna i gruba, s komadima masnoće i ovitkom. */
const slicePic = (g: CanvasRenderingContext2D) => {
  const S = 512; let q = 31; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, blob = (x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); const k = 7 + Math.floor(rnd() * 4), a0 = rnd() * TAU; for (let i = 0; i < k; i++) { const a = a0 + i / k * TAU, d = r * (0.62 + 0.55 * rnd()); g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * d, y + Math.sin(a) * d); } g.closePath(); g.fill(); }, any = () => { const a = rnd() * TAU, d = Math.sqrt(rnd()) * S * 0.5; return [S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d]; };
  g.fillStyle = '#8c3420'; g.fillRect(0, 0, S, S); for (let i = 0; i < 460; i++) { const [x, y] = any(); blob(x, y, 6 + 16 * rnd(), ['#9c3e28', '#7a2a1a', '#a84c32', '#853522', '#672114'][Math.floor(rnd() * 5)]); }
  for (let i = 0; i < 190; i++) { const [x, y] = any(), r = 4 + 17 * rnd() ** 2; blob(x, y, r + 1.5, 'rgba(190,120,100,.8)'); blob(x, y, r, ['#ecd9c4', '#e3c9b2', '#f3e6d6'][Math.floor(rnd() * 3)]); }
  for (let i = 0; i < 70; i++) { const [x, y] = any(); blob(x, y, 1.6 + 2 * rnd(), rnd() < 0.5 ? '#2a1712' : '#c46a2c'); }
  g.strokeStyle = '#4a1a14'; g.lineWidth = 15; g.beginPath(); g.arc(S / 2, S / 2, S * 0.487, 0, TAU); g.stroke(); g.strokeStyle = 'rgba(214,170,140,.55)'; g.lineWidth = 3; g.beginPath(); g.arc(S / 2, S / 2, S * 0.468, 0, TAU); g.stroke();
};

/** Gablec na masnom papiru. Na kraju ostanu samo mrvice. */
export class Gablec {
  /** Papir s kruhom; premješta se kao i ostale stvari na hrpi. */
  readonly plate = new THREE.Group(); readonly loaf = new THREE.Group(); readonly crumbs = new Debris();
  filling: Filling = PARIZER; bites = 0; /** spljošten čekićem, 0 do 1 */ squash = 0;
  private paper: THREE.Mesh; private halves: THREE.Mesh[]; private slices: { mesh: THREE.Mesh; kind: Filling; x: number; z: number; y: number; r: number; rot: number }[] = []; /** Isti parizer je u kruhu i na pločicama. */ readonly pink = parizerMat(); /** Pritisak zubi na kruh: mjesto po X i Z te jačina. */ readonly jaw = { value: new THREE.Vector4() }; private bread = breadMat(this.jaw); /** Otkinuti zalogaj na putu u usta. */ readonly piece = new THREE.Group(); private cell: number; private crumbM = new THREE.MeshStandardMaterial({ color: 0xc79a5c }); private inv = new THREE.Quaternion();
  constructor(low: boolean) {
    this.cell = low ? 0.0039 : 0.0027; const shade = (o: THREE.Object3D) => o.traverse(c => { if ((c as THREE.Mesh).isMesh) c.castShadow = c.receiveShadow = true; });
    // masni papir: nepravilno otrgnut, zgužvan, s podignutim kutovima
    const N = 34, pg = new THREE.PlaneGeometry(0.27, 0.142, N + 16, N).rotateX(-Math.PI / 2), p = pg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), u = Math.abs(x) / 0.135, w = Math.abs(z) / 0.071, e = Math.max(u, w), under = step(1.05, 0.7, Math.hypot(x / 0.118, z / 0.05)); p.setXYZ(i, x * (1 + (0.012 * Math.sin(z * 74 + 2) + 0.006 * Math.sin(z * 310)) * step(0.9, 1, u)), 0.0007 + (0.0024 * Math.abs(lump(x, 0.31, z, 78)) + 0.0014 * Math.abs(lump(x, 0.7, z, 170))) * (1 - 0.85 * under) + 0.013 * step(0.72, 1, u) * step(0.6, 1, w) + 0.0035 * step(0.82, 1, e), z * (1 + (0.014 * Math.sin(x * 58) + 0.007 * Math.sin(x * 270 + 1)) * step(0.9, 1, w))); } pg.computeVertexNormals();
    const paper = this.paper = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.62, map: canvasTex(724, 380, g => { g.fillStyle = '#d9d0ba'; g.fillRect(0, 0, 724, 380); for (let i = 0; i < 1000; i++) { g.strokeStyle = `rgba(${i % 2 ? '120,104,78' : '255,250,236'},.10)`; g.beginPath(); const x = (i * 97.3) % 724, y = (i * 61.7) % 380, a = i * 2.4; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 22, y + Math.sin(a) * 22); g.stroke(); } for (const [x, y, r] of [[290, 195, 118], [455, 175, 96], [180, 235, 70], [560, 240, 30], [120, 130, 20]]) { const q = g.createRadialGradient(x, y, r * 0.3, x, y, r); q.addColorStop(0, 'rgba(150,116,62,.40)'); q.addColorStop(0.86, 'rgba(150,116,62,.30)'); q.addColorStop(1, 'rgba(150,116,62,0)'); g.fillStyle = q; g.fillRect(0, 0, 724, 380); } }) }));
    this.plate.add(paper, this.loaf, this.piece); this.piece.visible = false;
    this.halves = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.BufferGeometry(), this.bread); this.loaf.add(m); return m; });
    const mats = [PODRIGUSA, PARIZER].map(k => { if (k) return this.pink; const m = new THREE.MeshPhysicalMaterial({ map: canvasTex(512, 512, slicePic), roughness: 0.44, clearcoat: 0.3, clearcoatRoughness: 0.35, side: THREE.DoubleSide }); m.emissive.setHex(0x3a100c); m.emissiveIntensity = 0.1; /* tanka šnita propušta malo svjetla */ return m; });
    const put = (kind: Filling, x: number, z: number, y: number, r: number, rot: number) => { const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mats[kind]); this.loaf.add(mesh); this.slices.push({ mesh, kind, x, z, y, r, rot }); };
    [[0.09, 0.021], [0.086, -0.02], [0.058, 0.02], [0.06, -0.022], [0.027, 0.021], [0.03, -0.02], [-0.004, 0.02], [-0.001, -0.021], [-0.035, 0.021], [-0.032, -0.02], [-0.066, 0.018], [-0.063, -0.019], [-0.08, 0.002]].forEach(([x, z], i) => put(PODRIGUSA, x, z, 0.0284 + 0.0037 * ((i * 3 + (i >> 1)) % 4), 0.029, i * 1.9));
    // devet slojeva s po dvije šnite: naslagane su ko crepovi, pa ih ima do samog okrajka
    [0.077, 0.044, 0.064, 0.03, 0.071, 0.05, 0.036, 0.058, 0.026].forEach((x, i) => { for (const k of [0, 1]) put(PARIZER, x - 0.089 * k, [0.009, -0.011, 0.002, 0.012, -0.006, 0.007, -0.012, 0.004, -0.003][(i + 4 * k) % 9], 0.0276 + 0.00228 * i, 0.044, (i + 9 * k) * 2.3); });
    shade(this.plate); this.build();
  }
  /** Nova porcija; `kind` je što je u kruhu. */
  /** Papir ostane gdje je bio, a kruh ide dalje bez njega. */
  leavePaper() { const home = this.plate.parent; if (home && this.paper.parent === this.plate) { this.plate.updateMatrixWorld(true); home.attach(this.paper); } }
  private wrapUp() { if (this.paper.parent !== this.plate) { this.plate.add(this.paper); this.paper.position.set(0, 0, 0); this.paper.quaternion.identity(); } }
  freshLoaf(kind = this.filling) { this.wrapUp(); this.swallow(); this.jaw.value.z = 0; this.filling = kind; this.bites = this.squash = 0; this.crumbs.clear(); this.build(); }
  /** Pojedeno i spljošteno zamijeni se novim s parizerom, a načeto ostaje. */
  fresh() { if (this.eaten || this.squash) this.freshLoaf(PARIZER); this.crumbs.clear(); }
  get eaten() { return this.bites >= BITES; }
  save() { return [this.filling, this.bites, +this.squash.toFixed(3)]; }
  load(a: number[]) { this.bites = clamp(Math.round(a[1]), 0, BITES); this.filling = a[0] || !this.bites ? PARIZER : PODRIGUSA; /* nenačet kruh je uvijek s parizerom */ this.squash = a[2]; this.build(); }

  /** Složi kruh i šnite onako kako su sada izgriženi. */
  build() {
    this.loaf.visible = !this.eaten; const key = this.key(this.bites), ready = this.next.key === key ? this.next.g : []; if (!this.eaten) this.parts().forEach((m, i) => { m.geometry.dispose(); m.geometry = ready[i] ?? this.shape(i, this.bites); });
    if (this.next.key !== key) this.next.g.forEach(g => g?.dispose()); this.next = { key: '', g: [] }; if (this.chunk.key !== key) this.chunk = { key: '', g: [] }; for (const s of this.slices) s.mesh.visible = s.kind === this.filling; this.press();
  }
  private next: { key: string; g: THREE.BufferGeometry[] } = { key: '', g: [] }; private chunk: { key: string; g: THREE.BufferGeometry[] } = { key: '', g: [] };
  private key(n: number) { return `${this.filling} ${n}`; }
  private parts() { return [...this.halves, ...this.slices.filter(s => s.kind === this.filling).map(s => s.mesh)]; }
  /** Sljedeći zagriz se slaže komad po komad dok majstor žvače, da slika ne zapne. */
  prepare() {
    const n = this.bites + 1, N = this.parts().length; if (n >= BITES) return; const key = this.key(n), was = this.key(this.bites); if (this.next.key !== key) { this.next.g.forEach(g => g.dispose()); this.next = { key, g: [] }; } if (this.chunk.key !== was) this.chunk = { key: was, g: [] };
    const { g } = this.next, c = this.chunk.g; if (g.length < N) g.push(this.shape(g.length, n)); else if (c.length < N) c.push(this.shape(c.length, this.bites, true));
  }
  /** Zubi otkinu zalogaj: on postane zaseban komad, a u kruhu ostane trag. */
  tear() {
    const parts = this.parts(), last = this.bites === BITES - 1, ready = this.chunk.key === this.key(this.bites) ? this.chunk.g : []; this.swallow(); this.chunk = { key: '', g: [] };
    parts.forEach((m, i) => { const o = new THREE.Mesh(last ? m.geometry.clone() : ready[i] ?? this.shape(i, this.bites, true), m.material); o.castShadow = o.receiveShadow = true; o.scale.copy(m.scale); o.position.copy(m.position); this.piece.add(o); });
    this.piece.position.copy(this.loaf.position); this.piece.quaternion.copy(this.loaf.quaternion); this.piece.visible = true; this.bites++; this.build();
  }
  swallow() { for (const o of [...this.piece.children]) { (o as THREE.Mesh).geometry.dispose(); o.removeFromParent(); } this.piece.visible = false; }
  /** Jedan komad (0 i 1 su kruh, a dalje šnite) nakon `n` zagriza. */
  private shape(i: number, n: number, chunk = false): THREE.BufferGeometry {
    const gone = bitten(n, i > 1), own = jawAt(Math.min(n, WHOLE), i > 1), eat: Sdf = chunk ? (x, y, z) => Math.max(gone(x, y, z), -own(x, y, z)) : gone, [mx, mz] = mouth(Math.min(n, WHOLE)), wide = chunk && n < WHOLE ? 0.032 : 9, near = chunk ? mx - DEEP - 0.004 : -9, { cell } = this, far = n ? Math.min(HALF + 0.004, (n > WHOLE ? 0.04 - HALF : HALF) + 0.004) : HALF + 0.004;
    if (i < 2) { const top = i;
      const cut: Sdf = (x, y, z) => { const gap = 0.0007 * lump(x, 0.2, z, 90); return Math.max(crust(x, y, z), x - HALF - 0.0006 * lump(0.1, y, z, 130), top ? 0.0428 + gap - y : y - 0.0262 - gap - 0.0212 * step(0.036 - HALF, 0.022 - HALF, x) /* okrajak nije prerezan do kraja */, eat(x, y, z)); };
      const g = meshSdf(cut, [Math.max(near, -HALF - 0.006), top ? 0.033 : -0.005, Math.max(mz - wide, -WIDE - 0.005)], [far + cell, top ? 0.082 : 0.053, Math.min(mz + wide, WIDE + 0.005)], cell), p = g.attributes.position, c = new Float32Array(p.count); for (let i = 0; i < p.count; i++) c[i] = step(-0.0036, -0.0008, crust(p.getX(i), p.getY(i), p.getZ(i))) * (eat(p.getX(i), p.getY(i), p.getZ(i)) > -0.0006 && (n || chunk) ? 0.25 : 1) * (p.getX(i) > HALF - 0.0009 ? 0.35 : 1); g.setAttribute('crust', new THREE.BufferAttribute(c, 1)); return g;
    }
    const s = this.slices.filter(q => q.kind === this.filling)[i - 2], { r } = s, FL = s.kind ? 4 : 4.2, th = s.kind ? 0.0022 : 0.0021, soft = s.kind ? 1 : 0.3;
      // tanka šnita se računa razvučena po visini, pa se vrati na svoju debljinu
      const f: Sdf = (x, y, z) => { const X = x + s.x, Z = z + s.z, w = Math.hypot(x, z) - r - (s.kind ? 0.0002 : 0.0008) * lump(x + s.rot, 0.4, z, 60); return Math.max(w, Math.abs(y) - th * FL / 2, eat(X, MID, Z)); }, g = meshSdf(f, [-r - 0.004, -th * FL / 2 - 0.004, -r - 0.004], [r + 0.004, th * FL / 2 + 0.004, r + 0.004], cell), p = g.attributes.position, uv = new Float32Array(p.count * 2), co = Math.cos(s.rot), si = Math.sin(s.rot);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), X = x + s.x, Z = z + s.z, out = Math.max(0, Math.abs(Z) - WIDE + 0.004, X - HALF + 0.004), wave = s.kind ? Math.min(1, out / 0.007) * (0.62 * Math.sin((X + 0.4 * Z) * 170 + s.rot * 5) + 0.38 * Math.sin((X - Z) * 290 + s.rot * 9)) : soft * Math.sin(X * 95 + s.rot * 3) * Math.min(1, out / 0.006); uv[i * 2] = 0.5 + (co * x - si * z) / (2 * r + 0.001); uv[i * 2 + 1] = 0.5 + (si * x + co * z) / (2 * r + 0.001);
        p.setXYZ(i, X, s.y + p.getY(i) / FL + 0.0005 * lump(X, s.y * 9, Z, 55) + wave * (s.kind ? 0.0004 : 0.0032) - out * out * (s.kind ? 11 : 9) - out * (s.kind ? 0.2 : 0.1), Z);
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
  }
  /** Kruh pod čekićem popusti, a salama izviri sa strane. */
  private press() { const k = 1 - 0.62 * this.squash; this.halves.forEach((m, i) => { m.scale.set(1 + 0.08 * this.squash, k, 1 + 0.16 * this.squash); m.position.y = i && this.filling ? FAT * k : 0; }); for (const s of this.slices) s.mesh.scale.set(1 + 0.1 * this.squash, k, 1 + 0.22 * this.squash); }
  flatten(p: number) { this.squash = Math.min(1, this.squash + p); this.press(); }
  get tall() { return this.eaten ? 0.012 : (this.filling ? 0.074 + FAT : 0.074) * (1 - 0.62 * this.squash); }
  /** Kruh u prostoru, dok ga drži ruka; inače stoji na papiru. */
  carry(p: THREE.Vector3, q: THREE.Quaternion) { this.loaf.position.copy(p); this.plate.updateMatrixWorld(true); this.plate.worldToLocal(this.loaf.position); this.loaf.quaternion.copy(q).premultiply(this.inv.copy(this.plate.quaternion).invert()); }
  carryPiece(p: THREE.Vector3, q: THREE.Quaternion) { this.plate.updateMatrixWorld(true); this.plate.worldToLocal(this.piece.position.copy(p)); this.piece.quaternion.copy(q).premultiply(this.inv.copy(this.plate.quaternion).invert()); }
  rest() { this.loaf.position.set(0, 0.0014, 0); this.loaf.quaternion.identity(); }
  /** Mrvice kore i sredine. */
  crumb(p: THREE.Vector3, n: number, power: number, r = 0.02) { this.crumbM.color.setHex(Math.random() < 0.5 ? 0xb07a3a : 0xe2c48e); this.crumbs.crumb(p, n, this.crumbM, power, r); }
}
