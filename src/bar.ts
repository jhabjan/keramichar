import * as THREE from 'three';
import { Debris, crack, rect } from './debris.ts';
import type { Look, P2 } from './debris.ts';
import { Gablec, PARIZER } from './gablec.ts';
import { Rag } from './krpa.ts';
import { Grease, SLICES, Slices } from './parizer.ts';
import { BELLY, KAJ_H, KAJ_IN, KAJ_S, TAG, makeKaj } from './kaj.ts';

const V = THREE.Vector3, UP = new V(0, 1, 0), TAU = Math.PI * 2, clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
type Prof = [number, number][];
/** Zaobljeni obris iz nekoliko točaka [polumjer, visina]. */
const smooth = (p: Prof, n = 40): Prof => new THREE.SplineCurve(p.map(q => new THREE.Vector2(...q))).getPoints(n).map(q => [Math.max(0, q.x), q.y]);

/**
 * Tekućina u okrugloj posudi. Površina je uvijek vodoravna, koliko god posuda bila nagnuta, a zapljusne kad posuda krene ili stane.
 * Mreža je cijela unutrašnjost; sve iznad površine se odreže u shaderu.
 */
export class Liquid {
  readonly mesh: THREE.Mesh; readonly cap: number; litres = 0;
  private P: number[] = []; private W: number[] = []; private sum = 0; private plane = { value: new THREE.Vector4(0, 1, 0, 0) }; private bins = new Float32Array(160);
  private at = new V(); private vel = new V(); private acc = new V(); private s = new THREE.Vector2(); private sv = new THREE.Vector2(); private fresh = true; private key = ''; private m: THREE.MeshStandardMaterial;
  /** `room` je obujam u litrama ako se razlikuje od nacrtanog. */
  constructor(prof: Prof, color: number, opacity: number, room = 0) {
    const y0 = prof[0][1], y1 = prof[prof.length - 1][1], NY = 40, dy = (y1 - y0) / NY; let cap = 0;
    const rad = (y: number) => { for (let i = 1; i < prof.length; i++) if (prof[i][1] >= y && prof[i][1] > prof[i - 1][1]) { const [a, b] = [prof[i - 1], prof[i]]; return a[0] + (b[0] - a[0]) * clamp((y - a[1]) / (b[1] - a[1]), 0, 1); } return prof[prof.length - 1][0]; };
    for (let i = 0; i < NY; i++) { const y = y0 + (i + 0.5) * dy, R = rad(y); cap += Math.PI * R * R * dy * 1000; for (let j = 0; j < 5; j++) for (let k = 0; k < 14; k++) { const r = R * Math.sqrt((j + 0.5) / 5), a = (k + (j & 1) * 0.5 + i * 0.31) / 14 * TAU; this.P.push(Math.cos(a) * r, y + (k / 14 - 0.5) * dy, Math.sin(a) * r); this.W.push(R * R); this.sum += R * R; } }
    this.cap = room || cap; const m = this.m = new THREE.MeshStandardMaterial({ color, roughness: 0.04, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }); m.emissive.setHex(color).multiplyScalar(0.11); // svjetlo prolazi kroz tekućinu
    m.onBeforeCompile = s => {
      s.uniforms.uP = this.plane; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform vec4 uP;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat dw=uP.w-dot(uP.xyz,vWp); if(dw<0.) discard; diffuseColor.a=min(1.,diffuseColor.a+.3*smoothstep(.0016,.0002,dw)*float(gl_FrontFacing));')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif(!gl_FrontFacing) normal=normalize((viewMatrix*vec4(uP.xyz,0.)).xyz);'); // stražnja stijenka viđena kroz površinu sjaji kao površina
    }; m.customProgramCacheKey = () => 'tekucina';
    this.mesh = new THREE.Mesh(new THREE.LatheGeometry(prof.map(q => new THREE.Vector2(...q)), 48), m); this.mesh.renderOrder = 1; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
  }
  look(color: THREE.Color, opacity: number) { this.m.color.copy(color); this.m.emissive.copy(color).multiplyScalar(0.11); this.m.opacity = opacity; }
  /** Visina površine nad točkom. */
  surface(x: number, z: number) { const p = this.plane.value; return p.w - p.x * x - p.z * z; }
  stir(k: number) { this.sv.x += (Math.random() - 0.5) * k; this.sv.y += (Math.random() - 0.5) * k; }
  update(dt: number) {
    const { mesh, s, sv, bins, P, W } = this; mesh.visible = this.litres > 0.0008; if (!mesh.visible) { this.fresh = true; return; } mesh.updateWorldMatrix(true, false); const e = mesh.matrixWorld.elements;
    if (this.fresh) { this.fresh = false; this.at.set(e[12], e[13], e[14]); this.vel.set(0, 0, 0); s.set(0, 0); sv.set(0, 0); } else if (dt > 0) {
      const vx = (e[12] - this.at.x) / dt, vz = (e[14] - this.at.z) / dt, k = 1 - Math.exp(-dt * 18); this.acc.lerp(new V((vx - this.vel.x) / dt, 0, (vz - this.vel.z) / dt).clampLength(0, 9), k); this.vel.set(vx, 0, vz); this.at.set(e[12], e[13], e[14]);
      const n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n; for (let i = 0; i < n; i++) { sv.x += ((this.acc.x / 9.81 - s.x) * 420 - sv.x * 7) * h; sv.y += ((this.acc.z / 9.81 - s.y) * 420 - sv.y * 7) * h; s.addScaledVector(sv, h); } s.clampLength(0, 0.3); if (s.length() + sv.length() * 0.02 < 1e-4) { s.set(0, 0); sv.set(0, 0); }
    }
    const key = `${this.litres.toFixed(5)} ${s.x.toFixed(5)} ${s.y.toFixed(5)} ${e[1].toFixed(5)} ${e[5].toFixed(5)} ${e[9].toFixed(5)} ${e[12].toFixed(5)} ${e[13].toFixed(5)} ${e[14].toFixed(5)}`; if (key === this.key) return; this.key = key;
    // koliko visoko seže zadani obujam: točke unutrašnjosti se slože po visini
    const gx = e[1] + s.x * e[0] + s.y * e[2], gy = e[5] + s.x * e[4] + s.y * e[6], gz = e[9] + s.x * e[8] + s.y * e[10], g0 = e[13] + s.x * e[12] + s.y * e[14]; let lo = 1e9, hi = -1e9; const N = W.length, B = bins.length;
    for (let i = 0; i < N; i++) { const v = gx * P[i * 3] + gy * P[i * 3 + 1] + gz * P[i * 3 + 2]; if (v < lo) lo = v; if (v > hi) hi = v; } bins.fill(0); const q = (B - 1e-3) / (hi - lo);
    for (let i = 0; i < N; i++) bins[Math.floor((gx * P[i * 3] + gy * P[i * 3 + 1] + gz * P[i * 3 + 2] - lo) * q)] += W[i];
    let left = Math.min(1, this.litres / this.cap) * this.sum, i = 0; while (i < B - 1 && left > bins[i]) left -= bins[i++]; this.plane.value.set(s.x, 1, s.y, g0 + lo + (i + (bins[i] > 0 ? Math.min(1, left / bins[i]) : 0)) / q);
  }
}

export type Key = 'cigs' | 'btl' | 'glass' | 'jug' | 'gablec' | 'beer' | 'slices' | 'krpa';
/** Nisko i mekano: hvata se prstima za rub i alat prelazi preko. */
export const pinchy = (k: Key) => k === 'cigs' || k === 'slices' || k === 'krpa';
/** Stvar koja se može uzeti i odložiti. Na hrpi su `x` i `z` pomak od njezine sredine, a inače mjesto u prostoriji. */
export interface Thing { key: Key; group: THREE.Group; r: number; h: number; on: boolean; x: number; z: number; rot: number; /** desno, dalje i okret, gledano od majstora */ home: [number, number, number]; gone: boolean; /** gdje sada stoji */ p: THREE.Vector3 }

const JUG_IN = smooth([[0.0001, 0.0075], [0.044, 0.009], [0.0522, 0.03], [0.0562, 0.062], [0.0515, 0.1], [0.0412, 0.135], [0.0372, 0.158], [0.0396, 0.18], [0.0432, 0.196]]);
const JUG_OUT = smooth([[0.0001, 0], [0.043, 0], [0.0505, 0.006], [0.0555, 0.03], [0.059, 0.062], [0.0543, 0.1], [0.044, 0.135], [0.04, 0.158], [0.0424, 0.18], [0.046, 0.197]]);
const BTL_IN: Prof = [[0.0001, 0.004], [0.0366, 0.005], [0.0399, 0.012], [0.0399, 0.168], [0.0348, 0.203], [0.0137, 0.248], [0.0112, 0.284]];
/** Unutrašnjost čaše: 0,39 l do ruba. */
const GLASS_IN: Prof = [[0.0001, 0.0096], [0.0342, 0.011], [0.0374, 0.1068]];
/** Piva u punoj boci (l). */
export const BEER = 0.5;
/** Držanje i izljev, u mjerama predmeta. */
export const GRIP = { btl: 0.14, glass: 0.056, jug: new V(0.0935, 0.112, 0) }, LIP = { btl: [0.0112, 0.285], glass: [0.0376, 0.107], jug: new V(-0.0535, 0.198, 0) } as const;

/** Vrč bijelog vina, čaša i boca mineralne: ono od čega nastane gemišt, i ono što od svega ostane kad u to udari čekić. */
export class Bar {
  readonly things: Record<Key, Thing>; readonly wine: Liquid; readonly soda: Liquid; readonly mixed: Liquid; readonly debris = new Debris(); readonly food: Gablec; readonly slices: Slices;
  /** Pivo KAJ: tekućina u boci, čep i je li otvoreno. */
  readonly beer = new Liquid(KAJ_IN, 0x7a3a0c, 0.74, 0.535); readonly kaj: ReturnType<typeof makeKaj>; opened = false; private brownShard: Look;
  /** Vino i mineralna u čaši (l). */
  w = 0; m = 0; private fizz = 0; private beads: THREE.InstancedMesh; private bp: { a: number; r: number; y: number; v: number; s: number }[] = [];
  readonly grease = new Grease(); readonly rag: Rag; private blobs: { o: THREE.Mesh; k: Key; r: number }[] = []; private glassM: THREE.MeshPhysicalMaterial; private shard: Look; private greenShard: Look; private label: THREE.Material; private mt = new THREE.Matrix4(); private q = new THREE.Quaternion(); private c0 = new THREE.Color(0xffe39a); private c1 = new THREE.Color(0xdcecea); private c = new THREE.Color(); private cap: THREE.Object3D;
  constructor(scene: THREE.Object3D, btl: { group: THREE.Group; cap: THREE.Object3D; glass: THREE.Material; label: THREE.Material }, cigs: THREE.Group, low: boolean, knit: THREE.Texture | null = null) {
    const clear = this.glassM = new THREE.MeshPhysicalMaterial({ color: 0xa3aeab, roughness: 0.03, transparent: true, opacity: 0.16, specularIntensity: 1, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false, emissive: 0xc8d6d2, emissiveIntensity: 0.05 }), lathe = (p: Prof, seg = 64) => new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), seg); this.label = btl.label; this.cap = btl.cap;
    this.wine = new Liquid(JUG_IN, 0xffe39a, 0.4); this.soda = new Liquid(BTL_IN, 0xa9c4b6, 0.26); this.mixed = new Liquid(GLASS_IN, 0xffe39a, 0.3); btl.group.add(this.soda.mesh); btl.group.traverse(o => { if (o !== this.soda.mesh) o.renderOrder = 2; });
    // staklo se vidi po rubovima: gdje ga pogled samo okrzne, gušće je i svjetlije
    const edge = (m: THREE.Material) => { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float rim=pow(1.-abs(dot(normalize(normal),normalize(vViewPosition))),2.6); diffuseColor.a=min(.9,diffuseColor.a*(.55+3.6*rim)); outgoingLight*=1.+.7*rim;\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'rubstakla'; }; edge(clear);
    // krhotina leži plosnato, pa je prozirna ploha jedva vidljiva; odaje je lomni rub koji hvata svjetlo
    const flat = (color: number, opacity: number, glow: number) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.04, transparent: true, opacity, envMapIntensity: 1.8, side: THREE.DoubleSide, depthWrite: false, emissive: color, emissiveIntensity: glow });
    this.shard = { skin: flat(0xc4d3ce, 0.3, 0.05), core: flat(0xe2f2ec, 0.92, 0.16) }; const amber = flat(0x7a3608, 0.3, 0.02); amber.envMapIntensity = 3.4; amber.ior = 2; amber.clearcoat = 1; amber.clearcoatRoughness = 0.02; this.brownShard = { skin: amber, core: flat(0x9c5a1c, 0.6, 0.1) }; this.greenShard = { skin: flat(0x3f7d58, 0.62, 0.03), core: flat(0x9fd6b4, 0.95, 0.12) };
    // vrč: ušće razvučeno u izljev, ručka s druge strane
    const jug = new THREE.Group(), jg = lathe([...JUG_OUT, ...[...JUG_IN].reverse()]), p = jg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z), f = clamp((y - 0.165) / 0.033, 0, 1) ** 1.6; if (r < 0.02 || !f) continue; const a = Math.atan2(z, -x), k = 0.0125 * Math.exp(-((a / 0.34) ** 2)) - 0.003 * Math.exp(-(((Math.abs(a) - 0.75) / 0.3) ** 2)); p.setXYZ(i, x * (1 + k * f / r), y + 0.0035 * f * Math.exp(-((a / 0.34) ** 2)), z * (1 + k * f / r)); } jg.computeVertexNormals();
    const jm = new THREE.Mesh(jg, clear); jug.add(jm, this.wine.mesh); const hm = clear.clone(); hm.opacity = 0.34; hm.side = THREE.FrontSide; edge(hm);
    const ear = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.0415, 0.176, 0], [0.066, 0.189, 0], [0.086, 0.174, 0], [0.0935, 0.14, 0], [0.093, 0.1, 0], [0.083, 0.066, 0], [0.057, 0.05, 0]].map(v => new V(...v as [number, number, number]))), 48, 0.0068, 14), hm); jug.add(ear);
    const glass = new THREE.Group(), gm = new THREE.Mesh(lathe([[0.0001, 0], [0.0345, 0], [0.036, 0.003], [0.0392, 0.1078], [0.0384, 0.1086], [0.0376, 0.1078], [0.0346, 0.0112], [0.0001, 0.0096]]), clear); glass.add(gm, this.mixed.mesh); for (const o of [jm, ear, gm]) { o.renderOrder = 2; o.receiveShadow = true; }
    this.beads = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.55, depthWrite: false }), 70); this.beads.frustumCulled = false; this.beads.renderOrder = 2; glass.add(this.beads); for (let i = 0; i < 70; i++) this.bp.push({ a: Math.random() * TAU, r: Math.sqrt(Math.random()), y: Math.random() * 0.1, v: 0.02 + 0.06 * Math.random(), s: 0.00035 + 0.0006 * Math.random() });
    const food = this.food = new Gablec(low), kaj = this.kaj = makeKaj(edge); food.rest(); kaj.group.add(this.beer.mesh); kaj.group.traverse(o => { if (o !== this.beer.mesh) o.renderOrder = 2; }); this.slices = new Slices(food.pink); const rag = this.rag = new Rag(knit); scene.add(this.grease.group, rag.group, rag.fire.root, jug, glass, this.debris.group, this.slices.group, food.plate, food.crumbs.group, kaj.group); const T = (key: Key, group: THREE.Group, r: number, h: number, home: [number, number, number]): Thing => ({ key, group, r, h, on: true, x: home[0], z: home[1], rot: home[2], home, gone: false, p: new V() });
    this.things = { cigs: T('cigs', cigs, 0.045, 0.022, [0.156, -0.06, 0.3]), btl: T('btl', btl.group, 0.043, 0.29, [0.11, 0.16, -0.1]), glass: T('glass', glass, 0.04, 0.109, [0.05, 0.03, 0]), jug: T('jug', jug, 0.06, 0.2, [-0.135, 0.1, 0.3]), gablec: T('gablec', food.plate, 0.08, 0.074, [-0.076, -0.122, 0.14 - Math.PI / 2]), beer: T('beer', kaj.group, 0.0353 * KAJ_S * BELLY, KAJ_H + 0.003, [0.015, 0.168, Math.PI / 2 - 0.02]), slices: T('slices', this.slices.group, 0.047, 0.0275, [0.152, 0.036, 0.35]), krpa: T('krpa', rag.group, 0.05, 0.02, [0.112, -0.15, 0.1]) };
    // dodir s podlogom: staklo ne baca pravu sjenu, ali uz dno je uvijek tamnije
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!, gr = g.createRadialGradient(32, 32, 14, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.62)'); gr.addColorStop(0.45, 'rgba(0,0,0,.34)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const bt = new THREE.CanvasTexture(cv);
    for (const [k, r] of [['glass', 0.058], ['jug', 0.084]] as const) { const o = new THREE.Mesh(new THREE.PlaneGeometry(2 * r, 2 * r).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: bt, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); scene.add(o); this.blobs.push({ o, k, r }); }
    this.reset();
  }
  /** Sve novo i puno, na hrpi. */
  reset() { for (const k of Object.keys(this.things) as Key[]) this.sendHome(k); this.renew(); this.wine.litres = 1; this.w = this.m = 0; this.debris.clear(); this.grease.clear(); this.rag.renew(); this.setSlices(SLICES); this.food.freshLoaf(PARIZER); this.freshBeer(); this.things.cigs.group.scale.y = 1; }
  freshBeer() { const T = this.things.beer; if (T.gone) { T.gone = false; T.group.visible = true; this.sendHome('beer'); } this.beer.litres = BEER; this.opened = false; this.kaj.cap.visible = true; }
  setSlices(n: number) { this.slices.set(n); this.things.slices.gone = n < 1; this.things.slices.h = 0.0034 * Math.max(1, n); this.things.slices.group.visible = n > 0; }
  sendHome(k: Key) { const T = this.things[k]; T.on = true; [T.x, T.z, T.rot] = this.homeOf(T); }
  /** S koje strane hrpe majstor kleči (četvrtine kruga). Visoko je slijeva i straga, da ruka zdesna ne ide kroz staklo. */
  turn = 1;
  private homeOf(T: Thing): [number, number, number] { const a = this.turn * Math.PI / 2, s = Math.sin(a), c = Math.cos(a), [r, f, w] = T.home; return [r * c - f * s, -r * s - f * c, w + a - Math.PI / 2]; }
  /** Majstor je prešao na drugu stranu: što nije sam premjestio, okrene se prema njemu. */
  face(dx: number, dz: number) { const t = Math.round(Math.atan2(dx, dz) / (Math.PI / 2)); if (t === this.turn) return; const same = Object.values(this.things).filter(T => { const h = this.homeOf(T); return T.on && Math.hypot(T.x - h[0], T.z - h[1]) < 0.002; }); this.turn = t; for (const T of same) this.sendHome(T.key); }
  /** Razbijeno se pomete i zamijeni punim. Vraća što je stiglo novo. */
  renew(): Key[] { if (!this.slices.left) { this.setSlices(SLICES); this.sendHome('slices'); } const got = (Object.keys(this.things) as Key[]).filter(k => this.things[k].gone); for (const k of got) { this.things[k].gone = false; this.things[k].group.visible = true; this.sendHome(k); if (k === 'jug') this.wine.litres = 1; if (k === 'glass') this.w = this.m = 0; if (k === 'btl') this.cap.visible = true; if (k === 'beer') this.freshBeer(); if (k === 'krpa') this.rag.renew(); } this.debris.clear(); this.food.fresh(); if (this.beer.litres < 0.004) this.freshBeer(); return got; }
  get total() { return this.w + this.m; }
  /** Udio vina u čaši. */
  get share() { return this.total > 0.001 ? this.w / this.total : 0; }
  addSoda(l: number) { this.m += l; this.fizz = Math.min(1, this.fizz + l * 14); }
  /** Gutljaj odnese oboje u istom omjeru. */
  sip(l: number) { const f = Math.max(0, 1 - l / Math.max(l, this.total)); this.w *= f; this.m *= f; if (this.total < 0.004) this.w = this.m = 0; }

  update(dt: number) {
    const s = this.share; this.mixed.litres = this.total; this.mixed.look(this.c.copy(this.c1).lerp(this.c0, Math.sqrt(s)), 0.16 + 0.17 * s); this.wine.update(dt); this.soda.update(dt); this.mixed.update(dt); this.debris.update(dt); this.food.crumbs.update(dt); this.beer.update(dt); this.things.gablec.h = this.food.tall;
    { const T = this.things.slices; if (this.slices.left && !T.gone && T.group.position.distanceToSquared(T.p) < 1e-8 && T.p.y > 0) this.grease.soak(T.on, T.x, T.z, T.p, dt); }
    for (const { o, k, r } of this.blobs) { const T = this.things[k], up = T.group.position.y - T.p.y, f = T.gone ? 0 : clamp(1 - Math.hypot(up, T.group.position.x - T.p.x, T.group.position.z - T.p.z) / 0.05, 0, 1); o.visible = f > 0; o.position.set(T.p.x, T.p.y + 0.0006, T.p.z); (o.material as THREE.MeshBasicMaterial).opacity = f * (r > 0.07 ? 0.9 : 0.75); }
    // mjehurići: gusti odmah nakon točenja, a zatim sve rjeđi
    this.fizz *= Math.exp(-dt / 55); const g = this.things.glass.group, on = this.total > 0.005 && this.m > 0.004 ? Math.ceil(70 * Math.min(1, 0.12 + this.fizz) * Math.min(1, this.m / this.total * 1.6)) : 0; this.beads.count = on; if (!on) return; g.updateMatrixWorld(); const e = g.matrixWorld.elements;
    for (let i = 0; i < on; i++) { const b = this.bp[i]; b.y += b.v * dt * (0.6 + 0.8 * this.fizz); const R = (0.0335 + 0.03 * b.y) * b.r, x = Math.cos(b.a) * R, z = Math.sin(b.a) * R, wx = e[0] * x + e[4] * b.y + e[8] * z + e[12], wy = e[1] * x + e[5] * b.y + e[9] * z + e[13], wz = e[2] * x + e[6] * b.y + e[10] * z + e[14]; if (wy > this.mixed.surface(wx, wz) - b.s) { b.y = 0.0115 + (Math.random() < 0.4 ? 0.02 * Math.random() : 0); b.a = Math.random() * TAU; b.r = Math.random() < 0.35 ? 0.97 : Math.sqrt(Math.random()); } this.beads.setMatrixAt(i, this.mt.makeScale(b.s, b.s, b.s).setPosition(x, b.y, z)); } this.beads.instanceMatrix.needsUpdate = true;
  }

  /** Čep odleti s boce i ostane na podu dok se ne pomete. */
  popCap(g: THREE.Object3D, v: THREE.Vector3, power = 0.5) { this.opened = true; const c = this.kaj.cap.clone(); g.updateMatrixWorld(true); this.kaj.cap.getWorldPosition(c.position); g.getWorldQuaternion(c.quaternion); c.visible = true; this.kaj.cap.visible = false; const r = () => Math.random() - 0.5; this.debris.add(c, [0.0165, 0.0045, 0.0165], v.lengthSq() ? v : v.set(r() * power, 0.5 + 0.5 * power, r() * power), new V(r(), r(), r()).multiplyScalar(40)); }
  /** Staklo se rasprsne: stijenka po stijenka pukne na krhotine koje lete od mjesta udarca. Vraća koliko se litara prolilo. */
  shatter(k: 'btl' | 'glass' | 'jug' | 'beer', hx: number, hz: number, power: number): number {
    const T = this.things[k], g = T.group, liq = k === 'btl' ? this.soda : k === 'jug' ? this.wine : k === 'beer' ? this.beer : this.mixed, out = k === 'glass' ? this.total : liq.litres, rnd = Math.random; g.updateMatrixWorld(true); T.gone = true; g.visible = false; if (k === 'glass') this.w = this.m = 0; else liq.litres = 0;
    const base = k === 'btl' ? this.greenShard : k === 'beer' ? this.brownShard : this.shard, from = new V(hx, T.p.y + T.h * 0.5, hz);
    const fly = (b: { o: THREE.Object3D; v: THREE.Vector3; w: THREE.Vector3 }) => { const d = b.o.position.clone().sub(from); d.y *= 0.3; if (d.lengthSq() < 1e-6) d.set(rnd() - 0.5, 0, rnd() - 0.5); b.v.copy(d.normalize().multiplyScalar((0.25 + 1.1 * rnd()) * (0.4 + power * 0.8))); b.v.y = 0.1 + 0.9 * rnd() * power; b.w.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(28); };
    const wall = (r: number, y0: number, y1: number, n: number, look: Look, arc = TAU, mid = 0) => { const h = y1 - y0; for (const poly of crack(rect(arc * r, h), n, [(rnd() - 0.5) * r, 0], rnd)) fly(this.debris.addPlate(poly, [0, 0], 0.0022, look, (o, c) => { const a = mid + c[0] / r; o.position.set(Math.sin(a) * r, (y0 + y1) / 2 + c[1], Math.cos(a) * r).applyMatrix4(g.matrixWorld); o.quaternion.setFromAxisAngle(UP, a).premultiply(g.quaternion); }, new V(), new V())); };
    const disc = (r: number, y: number, n: number) => { const ring = Array.from({ length: 14 }, (_, i): P2 => [Math.cos(i / 14 * TAU) * r, Math.sin(i / 14 * TAU) * r]); for (const poly of crack(ring, n, [0, 0], rnd)) fly(this.debris.addPlate(poly, [0, 0], 0.005, base, (o, c) => { o.position.set(c[0], y, c[1]).applyMatrix4(g.matrixWorld); o.quaternion.setFromAxisAngle(new V(1, 0, 0), Math.PI / 2); }, new V(), new V())); };
    if (k === 'glass') { wall(0.037, 0.008, 0.108, 22, base); disc(0.034, 0.005, 3); } else if (k === 'jug') { wall(0.055, 0.006, 0.11, 24, base); wall(0.043, 0.11, 0.197, 14, base); disc(0.044, 0.004, 4); } else if (k === 'beer') {
      const { y0, y1, arc } = TAG, r = 0.035 * KAJ_S * BELLY, S = KAJ_S; wall(r, 0.004, y0, 5, base); wall(r, y0, y1, 13, { ...base, face: { mat: this.kaj.tag, w: arc * r, h: y1 - y0 } }, arc); wall(r, y0, y1, 11, base, TAU - arc, Math.PI); wall(0.032 * S * BELLY, y1, 0.156 * S, 8, base); wall(0.022 * S, 0.156 * S, 0.196 * S, 7, base); wall(0.0165 * S, 0.196 * S, 0.254 * S, 6, base); disc(0.033 * S * BELLY, 0.004, 3); if (!this.opened) this.popCap(g, new V(), power);
    } else {
      wall(0.041, 0.143, 0.19, 9, base); wall(0.041, 0.068, 0.143, 14, { ...base, face: { mat: this.label, w: TAU * 0.041, h: 0.075 } }); wall(0.041, 0.004, 0.068, 9, base); wall(0.022, 0.2, 0.25, 6, base); wall(0.0135, 0.25, 0.284, 3, base); disc(0.036, 0.004, 3);
      const c = this.cap.clone(); c.position.set(0, 0.285, 0).applyMatrix4(g.matrixWorld); c.visible = true; fly(this.debris.add(c, [0.0148, 0.0065, 0.0148], new V(), new V()));
    }
    if (k === 'jug') { const o = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.0068, 10, 18, 2.4), this.shard.core); o.position.set(0.08, 0.11, 0).applyMatrix4(g.matrixWorld); fly(this.debris.add(o, [0.04, 0.03, 0.007], new V(), new V())); }
    if (k === 'jug' || k === 'glass') this.debris.group.traverse(o => { if (o !== this.debris.group.children[0]) o.castShadow = false; }); this.debris.crumb(T.p.clone(), 60, base.core, 0.4 + power * 0.6, T.r); return out;
  }
}
