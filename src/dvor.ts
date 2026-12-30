import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SUN_DIR, WINDOW } from './layout.ts';
import { drape, type Laundry } from './rublje.ts';
import { canvasTex } from './textures.ts';

/** Stalan niz slučajnih brojeva: dvorište je svaki put isto. */
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, TAU = Math.PI * 2;
const SUN = new THREE.Vector3(...SUN_DIR).negate(), GROUND = -0.62;
type Ctx = CanvasRenderingContext2D;

/** Sunce je iza dvorišta: ono što gleda prema kući je u hladu neba, a rubovi i lišće svijetle. */
const SUNC = [1.75, 1.5, 1.08], SKYC = [0.33, 0.4, 0.5], v3 = (v: number[]) => `vec3(${v.map(q => q.toFixed(4)).join(',')})`;
/** Zrak između oka i stvari: hladan u daljini, zlatan prema suncu. */
const HAZE = `uniform float uDay; varying vec3 vW; const vec3 SD=${v3(SUN.toArray())}; vec3 air(vec3 c){ float f=length(vW); vec3 d=vW/f; float g=pow(max(dot(normalize(vec3(d.x,d.y*.35+.25,d.z)),SD),0.),3.); return mix(c,mix(vec3(.5,.63,.78),vec3(1.02,.9,.68),g),1.-exp(-f*.0022-f*f*.00009))*uDay; }`;
/** Karta sjena na travi: x od -20 do -1, z od -10 do 12. */
const SHADE = 'uniform sampler2D uSh; float shade(vec3 p){ return texture2D(uSh,vec2((p.x+20.)/19.,1.-(p.z+10.)/22.)).r; }';
/** Vjetar: krošnja se njiše cijela, a lišće još i treperi. */
const WIND = 'uniform float uT; vec3 wind(vec3 p,float k,float s){ float a=sin(uT*.7+p.x*.35+p.z*.4)+.5*sin(uT*1.6+p.z*.9); return p+k*vec3(.018*a+.008*sin(uT*4.1+s*40.),.006*sin(uT*3.3+s*70.),.022*a+.008*cos(uT*3.7+s*55.)); }';
interface Card { x: number; y: number; z: number; s: number; c: number[]; /** koliko se njiše */ k: number }

/**
 * Pogled kroz prozor: pravo dvorište u pravim mjerama, pa se pogled mijenja kako se majstor miče.
 * Svjetlo je upisano u boje, jer sunce iz igre obasjava samo sobu.
 */
export class Dvor {
  readonly group = new THREE.Group();
  /** Koliko je vani svijetlo. */
  readonly day = { value: 2.5 }; private time = { value: 0 };
  private low: boolean; private box = new THREE.Box3(new THREE.Vector3(-0.3, WINDOW.y0, WINDOW.z0), new THREE.Vector3(0, WINDOW.y1, WINDOW.z1)); private fr = new THREE.Frustum(); private pv = new THREE.Matrix4();
  /** Ono što baca sjenu na travu: [x, z, polumjer, gustoća]. */
  private casts: number[][] = []; private shadow!: THREE.CanvasTexture;

  constructor(low: boolean) {
    this.low = low; seed = 7; const K = low ? 0.4 : 1, olive: Card[] = [], near: Card[] = [], far: Card[] = [];
    // maslina do prozora, jabuka pokraj rublja, orah i breza iza ograde, a dalje šumarak
    this.olive(olive, -4.7, 0.95, 2900 * K); this.tree(near, -10.6, 4.7, 5.6, 1.9, [0.075, 0.105, 0.02], 1500 * K, 0x4a4034, 0.38);
    this.tree(near, -6.9, -1.7, 4, 1.45, [0.095, 0.125, 0.026], 1700 * K, 0x51463a, 0.3);
    this.tree(near, -11.8, 1.5, 6.6, 1.9, [0.085, 0.115, 0.024], 1600 * K, 0x8d8a80, 0.34);
    this.tree(near, -14.5, -8, 7, 2.5, [0.055, 0.085, 0.017], 1300 * K, 0x433a30, 0.46);
    this.tree(near, -13.5, 7.5, 6.8, 2.4, [0.065, 0.095, 0.02], 1300 * K, 0x433a30, 0.44);
    for (let i = 0; i < 11; i++) { const z = -7.5 + i * 1.5 + rnd() * 0.7; if (Math.abs(z - 0.42) > 1) this.bush(near, -9 - rnd() * 0.8, GROUND + 0.3, z, 0.45 + rnd() * 0.35, 0.42 + rnd() * 0.4, 90 * K, [0.06 + rnd() * 0.04, 0.095 + rnd() * 0.03, 0.02], 0.2); }
    for (let i = 0; i < 4; i++) this.bush(near, -18.4, GROUND + 0.25, -5.6 + i * 2.1 + rnd(), 0.5, 0.5 + rnd() * 0.4, 70 * K, [0.06, 0.09, 0.02], 0.24);
    for (let i = 0; i < 54; i++) { const x = -25 - rnd() * 9, h = 4.4 + rnd() * 4.6 + (-25 - x) * 0.25, r = 1.6 + rnd() * 1.5, d = 0.8 + rnd() * 0.5, w = rnd(); this.bush(far, x, GROUND + h * 0.56, -27 + i + rnd() * 1.6, r, h * 0.5, 120 * K, [(0.05 + 0.035 * w) * d, (0.08 + 0.018 * w) * d, 0.019 * d], 0.85); }
    this.foliage(olive, 0.2, 1.5, true); this.foliage(near, 0.24, 2.4); this.foliage(far, 0.9, 1.5); this.shadow = this.shadows();
    this.sky(); this.lawn(); this.hills(); this.house(); this.fence(); this.washing(); this.bricks(); this.birds();
    for (const o of this.group.children) o.renderOrder = 2; this.glass(); // zidovi se crtaju prvi, pa se računa samo ono što se kroz prozor stvarno vidi
  }
  /** Vrijeme za vjetar; kad prozora nema u kadru, dvorište se ne crta. */
  update(now: number, cam: THREE.Camera) { this.time.value = now % 1000; this.group.visible = this.fr.setFromProjectionMatrix(this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)).intersectsBox(this.box); }

  /** Upiše sunce i nebo u vrhove prema tome kamo ploha gleda. */
  private lit(g: THREE.BufferGeometry, sun = 1, sky = 1) {
    const n = g.attributes.normal, c = new Float32Array(n.count * 3);
    for (let i = 0; i < n.count; i++) { const d = Math.max(0, n.getX(i) * SUN.x + n.getY(i) * SUN.y + n.getZ(i) * SUN.z) * sun, a = (0.72 + 0.28 * n.getY(i)) * sky; for (let k = 0; k < 3; k++) c[i * 3 + k] = SUNC[k] * d + SKYC[k] * a + (n.getY(i) < 0.3 ? [0.05, 0.05, 0.02][k] : 0); }
    g.setAttribute('aC', new THREE.BufferAttribute(c, 3)); return g;
  }
  /** Sjene krošnji, kuće, ograde i rublja na travi. */
  private shadows() {
    this.casts.push([-3.6, 0.75, 0.32, 0.8]); const t = canvasTex(1024, 1024, g => {
      const X = (x: number) => (x + 20) / 19 * 1024, Z = (z: number) => (z + 10) / 22 * 1024; seed = 61; g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 1024); g.fillStyle = 'rgba(0,0,0,.85)'; g.filter = 'blur(5px)'; g.fillRect(0, Z(-6.9), X(-16.2), Z(1.3) - Z(-6.9)); g.filter = 'none';
      for (const [x, z, r, a] of this.casts) { g.fillStyle = `rgba(0,0,0,${a})`; g.beginPath(); g.ellipse(X(x), Z(z), r * 54, r * 46, rnd() * 3, 0, TAU); g.fill(); }
      g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 5; for (let i = 0; i < 74; i++) { const z = -7 + i * 0.215; if (Math.abs(z - 0.42) < 0.56) continue; g.beginPath(); g.moveTo(X(-8.3), Z(z)); g.lineTo(X(-7.5), Z(z - 0.24)); g.stroke(); }
      g.filter = 'blur(3px)'; g.fillStyle = 'rgba(0,0,0,.55)'; for (const [z, w, h] of [[-2, 0.95, 1.05], [-1.11, 0.55, 0.8], [-0.48, 0.46, 0.62]]) g.fillRect(X(-5.6 + (2.15 - h) * 0.77), Z(z - w / 2 - 0.36), h * 0.77 * 54, w * 46); g.filter = 'none';
    }); t.colorSpace = THREE.NoColorSpace; return t;
  }

  private put(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); this.group.add(o); return o; }
  /** Slika s upisanim svjetlom. */
  private flat(map: THREE.Texture | null, o: { color?: number; cut?: number; side?: THREE.Side; vertex?: boolean; far?: boolean; shade?: boolean } = {}) {
    return new THREE.ShaderMaterial({
      uniforms: { uDay: this.day, uMap: { value: map }, uC: { value: new THREE.Color(o.color ?? 0xffffff) }, uSh: { value: this.shadow } }, alphaToCoverage: !!o.cut, side: o.side ?? THREE.FrontSide, defines: { ...(map ? { MAP: 1 } : {}), ...(o.vertex ? { VC: 1 } : {}), ...(o.cut ? { CUT: o.cut.toFixed(2) } : {}), ...(o.shade ? { SHADE: 1 } : {}) },
      vertexShader: `varying vec2 vQ; varying vec3 vW,vP; varying vec3 vC;
        #ifdef VC
        attribute vec3 aC;
        #endif
        void main(){ vQ=uv; vC=vec3(1.);
        #ifdef VC
        vC=aC;
        #endif
        vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vW=w.xyz-cameraPosition; ${o.far ? 'vW*=.45;' : ''} gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `${HAZE} ${SHADE} varying vec2 vQ; varying vec3 vC,vP; uniform sampler2D uMap; uniform vec3 uC; void main(){ vec3 c=uC*vC; float A=1.;
        #ifdef SHADE
        c*=mix(vec3(.2,.25,.34),vec3(1.),shade(vP));
        #endif
        #ifdef MAP
        vec4 t=texture2D(uMap,vQ); c*=t.rgb;
        #ifdef CUT
        A=clamp((t.a-CUT)/max(fwidth(t.a),.02)+.5,0.,1.); if(A<.02) discard;
        #endif
        #endif
        gl_FragColor=vec4(air(c),A); }`,
    });
  }

  /** Vedro nebo s ponekim oblakom, svjetlije prema suncu i obzoru. */
  private sky() {
    const m = new THREE.ShaderMaterial({
      uniforms: { uDay: this.day, uT: this.time }, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform float uDay,uT; const vec3 SD=${v3(SUN.toArray())}; varying vec3 vD; float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.)),f.x),f.y); }
        float fb(vec2 p){ float s=0.,a=.5; for(int i=0;i<6;i++){ s+=a*n(p); p=p*2.03+vec2(17.,9.); a*=.5; } return s; }
        void main(){ vec3 d=normalize(vD); float y=max(d.y,.0), g=max(dot(d,SD),0.);
          vec3 c=mix(vec3(.74,.84,.93),vec3(.13,.31,.68),pow(smoothstep(0.,.8,y),.62)); c=mix(c,vec3(1.12,.98,.76),.55*exp(-y*7.)*pow(max(dot(normalize(vec3(d.x,.25,d.z)),SD),0.),2.)); c+=vec3(1.,.84,.58)*(.3*pow(g,6.)+.9*pow(g,40.)+8.*pow(g,900.));
          vec2 q=d.xz/(y+.2)*1.25+vec2(uT*.006,uT*.002); vec2 e=vec2(fb(q*1.3+3.),fb(q*1.3+11.))*.55; float a=fb(q+e), k=smoothstep(.47,.72,a)*smoothstep(.02,.2,y), l=fb(q+e+SD.xz*.16), thick=smoothstep(.5,.85,a);
          vec3 w=mix(vec3(1.5,1.42,1.28),vec3(.62,.68,.78),clamp(thick*.75+(l-.5)*1.3,0.,1.)); w+=vec3(1.,.85,.6)*pow(g,5.)*(1.-thick)*.9;
          gl_FragColor=vec4(mix(c,w,k*.92)*uDay,1.); }`,
    });
    this.put(new THREE.SphereGeometry(62, 32, 24, 0, TAU, 0, Math.PI * 0.56), m, 0, -2, 1);
  }

  private lawn() {
    const map = canvasTex(1024, 1024, g => {
      seed = 21; g.fillStyle = '#55651f'; g.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 90; i++) { const x = rnd() * 1024, y = rnd() * 1024, r = 30 + rnd() * 130, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, ['rgba(126,126,52,.4)', 'rgba(52,76,20,.45)', 'rgba(112,132,44,.4)', 'rgba(122,104,68,.35)'][Math.floor(rnd() * 4)]); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
      for (let i = 0; i < 42000; i++) { const v = rnd(); g.strokeStyle = `rgba(${60 + v * 110},${78 + v * 104},${20 + v * 46},.55)`; g.beginPath(); const x = rnd() * 1024, y = rnd() * 1024; g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 5, y - 2 - rnd() * 6); g.stroke(); }
      for (let i = 0; i < 260; i++) { g.fillStyle = rnd() < 0.6 ? '#e9e6d6' : '#e0c22f'; g.beginPath(); g.arc(rnd() * 1024, rnd() * 1024, 1 + rnd() * 1.3, 0, TAU); g.fill(); }
    }); map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const g = new THREE.PlaneGeometry(46, 60, 46, 60); g.rotateX(-Math.PI / 2); const p = g.attributes.position, u = g.attributes.uv, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) - 23.3, z = p.getZ(i) + 1; p.setXYZ(i, x, this.rise(x, z), z); u.setXY(i, x / 3.2, z / 3.2); const v = 0.9 + 0.2 * rnd(); c.set([1.15 * v, 1.02 * v, 0.74 * v], i * 3); }
    g.setAttribute('aC', new THREE.BufferAttribute(c, 3)); this.put(g, this.flat(map, { vertex: true, shade: true })); this.grass();
    // stazica od starih betonskih ploča prema vrtnim vratima
    const slabs: THREE.BufferGeometry[] = []; for (let i = 0; i < 11; i++) { const b = new THREE.BoxGeometry(0.52, 0.05, 0.62); b.rotateY((rnd() - 0.5) * 0.12); b.translate(-1.1 - i * 0.66, GROUND + 0.05, 0.4 - 0.75 * THREE.MathUtils.smoothstep(-Math.abs(-1.1 - i * 0.66 + 4.4), -3.4, -1.6) + (rnd() - 0.5) * 0.05); slabs.push(b); }
    const conc = canvasTex(128, 128, q => { seed = 5; q.fillStyle = '#7f786b'; q.fillRect(0, 0, 128, 128); for (let i = 0; i < 1600; i++) { const v = 70 + rnd() * 80; q.fillStyle = `rgba(${v},${v * 0.97},${v * 0.88},.5)`; q.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 3, 1 + rnd() * 2); } }); this.put(this.lit(mergeGeometries(slabs)), this.flat(conc, { vertex: true, shade: true }));
  }
  private rise(x: number, z: number) { return GROUND + 0.05 * Math.sin(x * 0.6) * Math.cos(z * 0.5) + 0.0042 * Math.max(0, -x - 9) ** 1.4; }
  /** Prava trava: busen po busen, tamna u korijenu, a vrhovi svijetle jer kroz njih prolazi sunce. */
  private grass() {
    const map = canvasTex(256, 128, q => { seed = 9; for (let i = 0; i < 95; i++) { const x = 8 + rnd() * 240, v = 0.55 + rnd() * 0.45, t = x + (rnd() - 0.5) * 60, y = 6 + rnd() * 74, w = 1.4 + rnd() * 1.8; q.fillStyle = `rgb(${228 * v},${232 * v},${190 * v})`; q.beginPath(); q.moveTo(x - w, 128); q.quadraticCurveTo(x - w, 70, t, y); q.quadraticCurveTo(x + w, 74, x + w, 128); q.fill(); } });
    const N = this.low ? 2600 : 9000, at = new Float32Array(N * 4), tone = new Float32Array(N * 3), ig = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(1, 1); plane.translate(0, 0.5, 0); ig.index = plane.index; ig.setAttribute('position', plane.attributes.position); ig.setAttribute('uv', plane.attributes.uv);
    for (let i = 0; i < N; i++) { const far = rnd(), x = -1.4 - far * 16.6, z = -11 * far - 2.5 + rnd() * (8 + 14 * far), edge = Math.abs(x + 8.3) < 0.35, path = Math.abs(z - 0.4) < 0.4 && x > -8.4; at.set([x, this.rise(x, z) - 0.01, z, path ? 0.03 : (0.07 + 0.09 * rnd() + 0.06 * far) * (edge ? 1.9 : 1)], i * 4); const v = 0.75 + 0.5 * rnd(), d = rnd() < 0.25 ? 1 : 0; tone.set([(0.1 + 0.07 * d) * v, (0.135 + 0.02 * d) * v, (0.03 + 0.02 * d) * v], i * 3); }
    ig.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4)); ig.setAttribute('aTone', new THREE.InstancedBufferAttribute(tone, 3)); ig.instanceCount = N; ig.boundingSphere = new THREE.Sphere(new THREE.Vector3(-9, GROUND, 0), 16);
    this.put(ig, new THREE.ShaderMaterial({
      uniforms: { uDay: this.day, uT: this.time, uMap: { value: map }, uSh: { value: this.shadow } }, side: THREE.DoubleSide, alphaToCoverage: true,
      vertexShader: `attribute vec4 aAt; attribute vec3 aTone; varying vec2 vQ; varying vec3 vC,vW; varying float vS; uniform float uT; ${SHADE}
        void main(){ vQ=uv; vC=aTone; vS=shade(aAt.xyz); float r=fract(aAt.x*37.7+aAt.z*91.3), a=1.5708+(r-.5)*1.5, h=aAt.w; vec3 p=aAt.xyz+vec3(cos(a),0.,sin(a))*position.x*(.2+h*1.4)+vec3(0.,position.y*h,0.); float g=sin(uT*1.3+aAt.x*.9+aAt.z*.6)+.5*sin(uT*3.1+r*20.); p.xz+=vec2(.12,.16)*g*h*position.y*position.y; vW=p-cameraPosition; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `${HAZE} varying vec2 vQ; varying vec3 vC; varying float vS; uniform sampler2D uMap; void main(){ vec4 t=texture2D(uMap,vQ); float A=clamp((t.a-.4)/max(fwidth(t.a),.02)+.5,0.,1.); if(A<.02) discard; float y=vQ.y; vec3 c=vC*t.rgb*(${v3(SKYC)}*(.35+y)+${v3(SUNC)}*vS*(.3+1.5*y*y)); c+=vec3(.3,.31,.03)*vS*y*y*t.r; gl_FragColor=vec4(air(c),A); }`,
    }));
  }

  /** Dalje: šumarak i brežuljci s klijetima. */
  private hills() {
    const far = canvasTex(2048, 512, g => {
      seed = 33; for (const [y, c, r] of [[236, '#8ea3ad', 62], [292, '#6f8a86', 50], [340, '#56704f', 34]] as [number, string, number][]) { g.fillStyle = c; g.beginPath(); g.moveTo(0, 512); const a = rnd() * 9, b = rnd() * 9; for (let x = 0; x <= 2048; x += 4) g.lineTo(x, y + r * Math.sin(x * 0.0031 + a) + r * 0.5 * Math.sin(x * 0.0077 + b) + rnd() * 3); g.lineTo(2048, 512); g.fill(); g.save(); g.clip(); for (let i = 0; i < 5200; i++) { const X = rnd() * 2048, Y = y - 60 + rnd() * 190, q = 2 + rnd() * 5; g.fillStyle = rnd() < 0.5 ? 'rgba(255,246,190,.05)' : 'rgba(16,34,38,.10)'; g.beginPath(); g.ellipse(X, Y, q * 1.5, q, 0, 0, TAU); g.fill(); } g.restore(); }
      for (let i = 0; i < 16; i++) { const x0 = rnd() * 2048, y0 = 390 + rnd() * 60; g.save(); g.translate(x0, y0); g.transform(1, (rnd() - 0.5) * 0.3, 0, 1, 0, 0); for (let k = 0; k < 16; k++) { g.fillStyle = k % 2 ? 'rgba(120,132,66,.8)' : 'rgba(86,106,52,.8)'; g.fillRect(k * 7, 0, 5, 36); } g.restore(); }
      for (let i = 0; i < 9; i++) { const x = 60 + rnd() * 1900, y = 350 + rnd() * 50; g.fillStyle = '#e6dfce'; g.fillRect(x, y, 22, 13); g.fillStyle = '#a65b41'; g.beginPath(); g.moveTo(x - 4, y); g.lineTo(x + 11, y - 11); g.lineTo(x + 26, y); g.fill(); }
      g.fillStyle = '#d9d3c4'; g.fillRect(930, 268, 13, 56); g.fillRect(940, 300, 40, 24); g.fillStyle = '#7d4a3a'; g.beginPath(); g.moveTo(926, 268); g.lineTo(936.5, 226); g.lineTo(947, 268); g.moveTo(938, 300); g.lineTo(960, 284); g.lineTo(984, 300); g.fill(); // zvonik na brijegu
    }); this.put(new THREE.PlaneGeometry(110, 26), this.flat(far, { cut: 0.5, far: true, color: 0xd8dde0 }), -56, 6.4, 1).rotation.y = Math.PI / 2;
  }

  /** Susjeda Marica: žuta kuća u hladu, crijep po kojem klizi sunce i zavjesa iza koje se sve vidi. */
  private house() {
    const X = -19, Z = -2.4, W = 7.6, D = 6, H = 3.1, R = 2.3, Y = GROUND + 0.3, solid = (g: THREE.BufferGeometry, color: number, x: number, y: number, z: number, sun = 1) => { g.translate(x, y, z); this.lit(g, sun); return this.put(g, this.flat(null, { color, vertex: true })); };
    const holes = [90, 400, 790].map(px => Z + W / 2 - (px + 70) / 1024 * W);
    const front = canvasTex(1024, 512, g => {
      seed = 77; g.fillStyle = '#d3b877'; g.fillRect(0, 0, 1024, 512);
      for (let i = 0; i < 260; i++) { const x = rnd() * 1024, y = rnd() * 512, q = 20 + rnd() * 90, a = g.createRadialGradient(x, y, 0, x, y, q); a.addColorStop(0, rnd() < 0.5 ? 'rgba(120,92,50,.09)' : 'rgba(250,232,186,.1)'); a.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = a; g.fillRect(x - q, y - q, 2 * q, 2 * q); }
      for (let i = 0; i < 15000; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '80,62,34' : '250,236,196'},${rnd() * 0.11})`; g.fillRect(rnd() * 1024, rnd() * 512, 1 + rnd() * 2, 1 + rnd() * 2); }
      for (const x of [90, 400, 790]) for (let i = 0; i < 7; i++) { const u = x + rnd() * 140, h = 30 + rnd() * 90, a = g.createLinearGradient(0, 350, 0, 350 + h); a.addColorStop(0, 'rgba(70,56,36,.28)'); a.addColorStop(1, 'rgba(70,56,36,0)'); g.fillStyle = a; g.fillRect(u, 350, 2 + rnd() * 5, h); }
      const wet = g.createLinearGradient(0, 440, 0, 300); wet.addColorStop(0, 'rgba(74,66,48,.5)'); wet.addColorStop(1, 'rgba(74,66,48,0)'); g.fillStyle = wet; g.fillRect(0, 300, 1024, 140); g.fillStyle = '#7d766a'; g.fillRect(0, 440, 1024, 72);
      g.strokeStyle = 'rgba(60,46,28,.5)'; g.lineWidth = 1.1; g.beginPath(); let cx = 300, cy = 62; g.moveTo(cx, cy); while (cy < 300) { cx += (rnd() - 0.45) * 16; cy += 6 + rnd() * 12; g.lineTo(cx, cy); } g.stroke();
      g.fillStyle = '#5b2f1c'; g.fillRect(842, 300, 72, 46); // žbuka je otpala, vidi se cigla
      const eave = g.createLinearGradient(0, 0, 0, 130); eave.addColorStop(0, 'rgba(16,14,20,.82)'); eave.addColorStop(0.35, 'rgba(16,14,20,.45)'); eave.addColorStop(1, 'rgba(16,14,20,0)'); g.fillStyle = eave; g.fillRect(0, 0, 1024, 130);
    });
    const wall = new THREE.PlaneGeometry(W, H); wall.rotateY(Math.PI / 2); wall.translate(X, Y + H / 2, Z); this.put(this.lit(wall), this.flat(front, { vertex: true }));
    // prozori su udubljeni: okvir, staklo u kojem se vidi nebo i zavjesa
    const pane = canvasTex(256, 320, g => { seed = 19; const q = g.createLinearGradient(0, 0, 60, 320); q.addColorStop(0, '#8fa9bf'); q.addColorStop(0.4, '#4b5b66'); q.addColorStop(1, '#1b2023'); g.fillStyle = q; g.fillRect(0, 0, 256, 320); for (const m of [1, -1]) { g.save(); if (m < 0) { g.translate(256, 0); g.scale(-1, 1); } g.fillStyle = 'rgba(226,226,220,.62)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(122, 0); g.quadraticCurveTo(104, 190, 0, 270); g.fill(); for (let i = 0; i < 9; i++) { g.strokeStyle = 'rgba(70,78,90,.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(8 + i * 13, 0); g.quadraticCurveTo(6 + i * 11, 150, i * 6, 262 - i * 9); g.stroke(); } g.restore(); } g.fillStyle = 'rgba(210,226,240,.13)'; g.beginPath(); g.moveTo(40, 0); g.lineTo(130, 0); g.lineTo(20, 320); g.lineTo(0, 320); g.lineTo(0, 120); g.fill(); });
    const trims: THREE.BufferGeometry[] = [], box = (w: number, h: number, d: number, x: number, y: number, z: number) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); trims.push(g); }, wy = Y + H * (1 - 230 / 512);
    for (const z of holes) { const g = new THREE.PlaneGeometry(1.04, 1.1); g.rotateY(Math.PI / 2); g.translate(X + 0.01, wy, z); this.put(this.lit(g, 0, 1.25), this.flat(pane, { vertex: true })); for (const q of [-0.55, 0.55]) box(0.14, 1.26, 0.09, X + 0.05, wy, z + q); box(0.14, 0.09, 1.2, X + 0.05, wy + 0.59, z); box(0.09, 1.1, 0.06, X + 0.04, wy, z); box(0.07, 0.035, 1.04, X + 0.03, wy + 0.2, z); box(0.26, 0.06, 1.32, X + 0.1, wy - 0.6, z); }
    solid(mergeGeometries(trims), 0xd9d2c0, 0, 0, 0);
    for (const z of holes) solid(new THREE.BoxGeometry(0.2, 0.16, 1.05), 0x7a4a2c, X + 0.2, wy - 0.68, z);
    const dz = Z + W / 2 - 663 / 1024 * W; solid(new THREE.BoxGeometry(0.1, 2.2, 1.02), 0xcfc7b4, X + 0.03, Y + 1.24, dz); solid(new THREE.BoxGeometry(0.12, 2.06, 0.84), 0x4c2f1b, X + 0.05, Y + 1.2, dz); for (const y of [0.72, 1.72]) solid(new THREE.BoxGeometry(0.14, 0.72, 0.56), 0x5f3c23, X + 0.05, Y + y, dz); solid(new THREE.BoxGeometry(0.7, 0.16, 1.3), 0x8d877b, X + 0.35, Y + 0.08, dz);
    const side = new THREE.PlaneGeometry(D, H); solid(side, 0xb59c66, X - D / 2, Y + H / 2, Z + W / 2);
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -D, 0, 0, -D / 2, R, 0], 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2)); tri.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); const gable = this.lit(tri); gable.translate(X, Y + H, Z + W / 2); this.put(gable, this.flat(null, { color: 0xb59c66, vertex: true, side: THREE.DoubleSide }));
    // crijep: svaki red baca sjenu na sljedeći, a rub mu uhvati sunce
    const roof = canvasTex(2048, 1024, g => { seed = 88; g.fillStyle = '#2c130d'; g.fillRect(0, 0, 2048, 1024); for (let y = 0; y < 27; y++) for (let x = 0; x < 82; x++) { const v = 0.62 + rnd() * 0.5 + (rnd() < 0.05 ? -0.22 : 0), X0 = x * 25 + (y % 2) * 12.5, Y0 = y * 38, q = g.createLinearGradient(0, Y0, 0, Y0 + 40); q.addColorStop(0, `rgb(${74 * v},${34 * v},${24 * v})`); q.addColorStop(0.55, `rgb(${158 * v},${80 * v},${54 * v})`); q.addColorStop(1, `rgb(${206 * v},${122 * v},${84 * v})`); g.fillStyle = q; g.beginPath(); g.moveTo(X0 + 1, Y0 - 6); g.lineTo(X0 + 23, Y0 - 6); g.lineTo(X0 + 23, Y0 + 22); g.quadraticCurveTo(X0 + 12, Y0 + 44, X0 + 1, Y0 + 22); g.fill(); } for (let i = 0; i < 240; i++) { const a = rnd(); g.fillStyle = `rgba(${a < 0.5 ? '96,104,58' : '30,26,22'},${rnd() * 0.3})`; g.beginPath(); g.ellipse(rnd() * 2048, 1024 - rnd() * rnd() * 1024, 6 + rnd() * 40, 4 + rnd() * 14, 0, 0, TAU); g.fill(); } });
    const L = Math.hypot(D / 2 + 0.4, R + 0.3), slope = Math.atan2(R + 0.3, D / 2 + 0.4), rf = new THREE.PlaneGeometry(W + 0.9, L, 40, 6), rp = rf.attributes.position; for (let i = 0; i < rp.count; i++) rp.setZ(i, -0.05 * Math.sin((rp.getX(i) / W + 0.5) * Math.PI) + 0.012 * Math.sin(rp.getX(i) * 5.1)); rf.rotateX(slope - Math.PI / 2); rf.rotateY(Math.PI / 2); rf.translate(X - D / 4 + 0.2, Y + H - 0.15 + (R + 0.3) / 2, Z); this.put(this.lit(rf, 1.25, 1.1), this.flat(roof, { side: THREE.DoubleSide, vertex: true }));
    solid(new THREE.CylinderGeometry(0.1, 0.1, W + 0.9, 10).rotateX(Math.PI / 2), 0x8a4a35, X - D / 2 + 0.02, Y + H + R + 0.04, Z);
    solid(new THREE.CylinderGeometry(0.07, 0.07, W + 0.9, 10).rotateX(Math.PI / 2), 0x6f6a62, X + 0.45, Y + H - 0.2, Z); solid(new THREE.CylinderGeometry(0.045, 0.045, H - 0.2, 8), 0x7c766c, X + 0.1, Y + H / 2 - 0.1, Z + W / 2 - 0.18);
    const cm = canvasTex(128, 256, g => { seed = 23; g.fillStyle = '#8d8272'; g.fillRect(0, 0, 128, 256); for (let y = 0; y < 16; y++) for (let x = -1; x < 4; x++) { const v = 0.6 + rnd() * 0.5; g.fillStyle = `rgb(${150 * v},${78 * v},${56 * v})`; g.fillRect(x * 34 + (y % 2) * 17 + 1, y * 16 + 1, 31, 13); } });
    const ch = new THREE.BoxGeometry(0.55, 1.5, 0.55); ch.translate(X - 2.3, Y + H + R + 0.1, Z - 1.7); this.put(this.lit(ch), this.flat(cm, { vertex: true })); solid(new THREE.BoxGeometry(0.72, 0.1, 0.72), 0x9b958a, X - 2.3, Y + H + R + 0.88, Z - 1.7);
    const ant = [new THREE.CylinderGeometry(0.015, 0.015, 1.7, 5)]; ant[0].translate(0, 0.85, 0); for (let i = 0; i < 6; i++) { const a = new THREE.CylinderGeometry(0.008, 0.008, 0.62 - i * 0.05, 4); a.rotateX(Math.PI / 2); a.translate(0.4 - i * 0.16, 1.62, 0); ant.push(a); } const boom = new THREE.CylinderGeometry(0.01, 0.01, 1, 4); boom.rotateZ(Math.PI / 2); boom.translate(0, 1.62, 0); ant.push(boom); solid(mergeGeometries(ant), 0x55575a, X - D / 2 + 0.05, Y + H + R, Z + 1.6);
  }

  /** Drvena ograda, svaka letva malo svoja. */
  private fence() {
    const map = canvasTex(256, 512, g => { seed = 14; g.fillStyle = '#85745b'; g.fillRect(0, 0, 256, 512); for (let i = 0; i < 1500; i++) { const v = 78 + rnd() * 96; g.strokeStyle = `rgba(${v},${v * 0.88},${v * 0.7},.35)`; g.beginPath(); const x = rnd() * 256, y = rnd() * 512; g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 3, y + 30 + rnd() * 120); g.stroke(); } for (let i = 0; i < 9; i++) { g.fillStyle = 'rgba(50,38,26,.6)'; g.beginPath(); g.ellipse(rnd() * 256, rnd() * 512, 4, 8, 0, 0, TAU); g.fill(); } });
    const parts: THREE.BufferGeometry[] = [], add = (g: THREE.BufferGeometry, v: number) => { const n = g.index ? g.toNonIndexed() : g, c = new Float32Array(n.attributes.position.count * 3), q = n.attributes.normal; for (let i = 0; i < c.length / 3; i++) { const d = v * Math.max(0, q.getX(i) * SUN.x + q.getY(i) * SUN.y + q.getZ(i) * SUN.z), a = v * (0.75 + 0.35 * q.getY(i)) * (0.45 + 0.55 * THREE.MathUtils.smoothstep(n.attributes.position.getY(i), GROUND, GROUND + 0.5)); c.set([SUNC[0] * d + SKYC[0] * a, SUNC[1] * d + SKYC[1] * a, SUNC[2] * d + SKYC[2] * a], i * 3); } n.setAttribute('aC', new THREE.BufferAttribute(c, 3)); parts.push(n); };
    for (let i = 0; i < 74; i++) { const z = -7 + i * 0.215; if (Math.abs(z - 0.42) < 0.56) continue; const h = 1.02 + rnd() * 0.07, s = new THREE.Shape([[-0.05, 0], [0.05, 0], [0.05, h - 0.06], [0, h], [-0.05, h - 0.06]].map(p => new THREE.Vector2(p[0], p[1]))), g = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: false }), u = g.attributes.uv, o = rnd(); for (let k = 0; k < u.count; k++) u.setXY(k, o + u.getX(k) * 0.8, u.getY(k) * 0.9); g.rotateZ((rnd() - 0.5) * 0.05); g.rotateY(Math.PI / 2); g.translate(-8.3, GROUND + 0.05, z); add(g, 0.85 + rnd() * 0.4); }
    for (const y of [0.3, 0.8]) for (const [a, b] of [[-7.1, -0.16], [1, 9]]) { const g = new THREE.BoxGeometry(0.05, 0.08, b - a); g.translate(-8.35, GROUND + y, (a + b) / 2); add(g, 0.9); } for (const z of [-0.16, 1]) { const g = new THREE.BoxGeometry(0.11, 1.3, 0.11); g.translate(-8.33, GROUND + 0.65, z); add(g, 0.95); }
    map.wrapS = map.wrapT = THREE.RepeatWrapping; this.put(mergeGeometries(parts), this.flat(map, { vertex: true, side: THREE.DoubleSide }));
  }

  /** Rublje se suši: majica, plahta i još jedna međimurska krpa. */
  private washing() {
    const post = this.flat(null, { color: 0x24231f }), z0 = -2.7, z1 = 0.0, X = -5.6; for (const z of [z0, z1]) { this.put(new THREE.CylinderGeometry(0.025, 0.03, 2.2, 10), post, X, GROUND + 1.095, z); this.put(new THREE.BoxGeometry(0.5, 0.035, 0.035), post, X, GROUND + 2.15, z); }
    this.put(new THREE.CylinderGeometry(0.004, 0.004, z1 - z0, 5).rotateX(Math.PI / 2), this.flat(null, { color: 0xb0aca2 }), X, GROUND + 2.15, (z0 + z1) / 2);
    const hang = (o: Laundry, z: number, map: THREE.Texture, thin: number) => {
      const m = new THREE.ShaderMaterial({
        uniforms: { uDay: this.day, uT: this.time, uMap: { value: map }, uThin: { value: thin } }, side: THREE.DoubleSide, alphaToCoverage: true,
        vertexShader: `attribute float aO; uniform float uT; varying vec2 vQ; varying vec3 vW,vN; varying float vO; void main(){ vQ=uv; vO=aO; vec3 p=position; float d=max(0.,-p.y), a=uT*1.1+${z.toFixed(2)}*3.; p.z+=d*d*(.03+.08*sin(a)+.04*sin(a*2.3+p.x*5.))+d*.012*sin(uT*3.4+p.x*13.-p.y*6.); p.x+=d*d*.03*sin(a*.8+1.); vN=mat3(modelMatrix)*normal; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz-cameraPosition; gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `${HAZE} uniform sampler2D uMap; uniform float uThin; varying vec2 vQ; varying vec3 vN; varying float vO; void main(){ vec4 t=texture2D(uMap,vQ); float A=clamp((t.a-.5)/max(fwidth(t.a),.02)+.5,0.,1.); if(A<.02) discard;
          vec3 n=normalize(vN); if(dot(n,vW)>0.) n=-n; float s=dot(n,SD); vec3 c=t.rgb*${v3(SKYC)}*clamp(.98+.8*n.y+.85*n.z,.25,1.9)*vO; c+=t.rgb*${v3(SUNC)}*max(s,0.)*.85*vO; c+=t.rgb*sqrt(t.rgb)*(1.+.9*n.z)*${v3(SUNC)}*max(-s,0.)*uThin*(.55+.45*vO); /* sunce prosijava kroz pletivo */ gl_FragColor=vec4(air(c),A); }`,
      });
      const g = drape(o); this.put(g, m, X, GROUND + 2.15, z).rotation.y = Math.PI / 2;
      for (const [, , x] of o.pins) { const pin = new THREE.BoxGeometry(0.013, 0.075, 0.02); pin.rotateZ(x * 0.4); this.put(this.lit(pin), this.flat(null, { color: 0x8a6c44, vertex: true }), X, GROUND + 2.155, z - x - 0.012); }
    };
    const steps = this.low ? 110 : 180, weave = (g: Ctx, w: number, h: number) => { g.globalCompositeOperation = 'source-atop'; for (let i = 0; i < 2600; i++) { const v = rnd(); g.fillStyle = v < 0.5 ? 'rgba(40,44,60,.018)' : 'rgba(255,255,255,.02)'; g.fillRect(rnd() * w, rnd() * h, 6 + rnd() * 40, 1 + rnd() * 2); } g.globalCompositeOperation = 'source-over'; };
    hang({ w: 0.95, h: 1.05, nx: 26, ny: 24, steps, gather: 0.17, pins: [[0.02, 0, -0.43], [0.35, 0, -0.135], [0.65, 0, 0.135], [0.96, 0, 0.425]] }, -2, canvasTex(256, 256, g => { seed = 3; g.fillStyle = '#dfe1e2'; g.fillRect(0, 0, 256, 256); weave(g, 256, 256); g.fillStyle = 'rgba(110,116,130,.35)'; g.fillRect(0, 246, 256, 1.5); g.fillRect(4, 0, 1.5, 256); g.fillRect(250, 0, 1.5, 256); }), 0.62);
    this.jersey(hang, steps, weave);
    hang({ w: 0.46, h: 0.62, nx: 16, ny: 18, steps, gather: 0.2, pins: [[0.04, 0, -0.19], [0.9, 0, 0.175]] }, -0.48, canvasTex(256, 256, g => { seed = 6; g.fillStyle = '#e6e2da'; g.fillRect(0, 0, 256, 256); g.fillStyle = 'rgba(182,38,44,.75)'; for (let i = 0; i < 6; i++) { g.fillRect(20 + i * 42, 0, 2.5, 256); g.fillRect(0, 14 + i * 34, 256, 2.5); } for (let i = 0; i < 5; i++) g.fillRect(0, 206 + i * 8, 256, 5); weave(g, 256, 256); }), 0.6);
  }

  /** Susjedov dres s broja 10: dva kroja sašivena po ramenima, rukavima i bokovima, s ovratnikom, porubima i tiskanim brojem. */
  private jersey(hang: (o: Laundry, z: number, map: THREE.Texture, thin: number) => void, steps: number, weave: (g: Ctx, w: number, h: number) => void) {
    // kroj, desna polovica: rame, rukav, manžeta, pazuh, bok; zadnji broj kaže je li rub sašiven
    const half = [[0.6, 0.03, 1], [0.735, 0.075, 1], [0.975, 0.27, 0], [0.865, 0.385, 1], [0.742, 0.3, 1], [0.735, 0.62, 1], [0.745, 0.985, 0]], right = half.map(([x, y]) => [x, y]), poly = [...right, ...right.map(([x, y]) => [1 - x, y]).reverse()];
    const inside = (u: number, v: number) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [d, e] = poly[j]; if (b > v !== e > v && u < (d - a) * (v - b) / (e - b) + a) c = !c; } return c; };
    const seam = (u: number, v: number) => { const x = u < 0.5 ? 1 - u : u; for (let i = 0; i < half.length - 1; i++) if (half[i][2]) { const [a, b] = half[i], [d, e] = half[i + 1], l = (d - a) ** 2 + (e - b) ** 2, t = THREE.MathUtils.clamp(((x - a) * (d - a) + (v - b) * (e - b)) / l, 0, 1); if (Math.hypot(x - a - (d - a) * t, (v - b - (e - b) * t) * 0.76) < 0.021) return true; } return false; };
    const S = this.low ? 512 : 1024, map = canvasTex(S * 2, S, g => {
      seed = 4; for (let side = 0; side < 2; side++) {
        g.save(); g.scale(S / 1024, S / 1024); g.translate(side * 1024, 0); const P = (x: number, y: number) => [x * 1024, y * 1024] as [number, number], dip = side ? 0.13 : 0.06;
        const cut = () => { g.beginPath(); g.moveTo(...P(0.4, 0.03)); g.quadraticCurveTo(...P(0.5, 0.03 + dip * 1.5), ...P(0.6, 0.03)); for (const [x, y] of poly.slice(1, -1)) g.lineTo(...P(x, y)); g.closePath(); }; cut(); g.save(); g.clip();
        g.fillStyle = '#dedcd6'; g.fillRect(0, 0, 1024, 1024); g.fillStyle = '#b3101d'; const Q = 81, W = 81 * 1.08 / 0.8; for (let y = 0; y < 11; y++) for (let x = -2; x < 14; x++) if ((x + y) & 1) g.fillRect(512 + (x - 6) * Q - Q / 2, 18 + y * W, Q, W);
        // rukavi imaju svoj smjer kockica jer su krojeni zasebno
        for (const m of [1, -1]) { g.save(); g.translate(512, 0); g.scale(m, 1); g.beginPath(); g.moveTo(...P(0.215, 0.05)); g.quadraticCurveTo(...P(0.205, 0.2), ...P(0.25, 0.33)); g.lineTo(...P(0.55, 0.5)); g.lineTo(...P(0.55, 0.1)); g.closePath(); g.clip(); g.translate(...P(0.235, 0.075)); g.rotate(0.68); for (let y = -1; y < 6; y++) for (let x = -2; x < 7; x++) { g.fillStyle = (x + y) & 1 ? '#b3101d' : '#dedcd6'; g.fillRect(x * 78, y * 84 - 24, 78.5, 84.5); } g.restore(); }
        // tisak: folija je malo čvršća i svjetlija od pletiva
        g.textAlign = 'center'; g.lineJoin = 'round'; const print = (t: string, size: number, x: number, y: number, stretch: number, gap: number) => { g.save(); g.translate(x, y); g.scale(stretch, 1); g.font = `900 ${size}px "Arial Narrow", Arial, sans-serif`; g.letterSpacing = `${gap}px`; g.strokeStyle = '#e9e7e2'; g.lineWidth = size * 0.17; g.strokeText(t, gap / 2, 0); g.fillStyle = '#14296a'; g.fillText(t, gap / 2, 0); g.restore(); };
        if (side) print('10', 120, 512, 420, 0.95, 0); else { print('MODRIĆ', 84, 516, 260, 0.84, 5); print('10', 400, 512, 640, 0.98, 4); }
        // mrežasto pletivo, znojne zone i bore od pranja
        g.fillStyle = 'rgba(20,16,30,.10)'; for (let y = 6; y < 1024; y += 9) for (let x = (y / 9 & 1) * 4; x < 1024; x += 9) g.fillRect(x, y, 2.4, 2.4);
        for (let i = 0; i < 70; i++) { const x = rnd() * 1024, y = rnd() * 1024, a = rnd() * 6.3, l = 30 + rnd() * 110; for (const [o3, c] of [[0, 'rgba(24,18,34,.10)'], [4, 'rgba(255,255,255,.11)']] as [number, string][]) { g.strokeStyle = c; g.lineWidth = 3 + rnd() * 3; g.beginPath(); g.moveTo(x, y + o3); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 12, y + Math.sin(a) * l * 0.5 + o3, x + Math.cos(a) * l, y + Math.sin(a) * l + o3); g.stroke(); } }
        // šavovi, porub, manžete i ovratnik
        const seamAt = (d: () => void) => { for (const [w, c] of [[7, 'rgba(20,14,28,.28)'], [2, 'rgba(255,255,255,.3)']] as [number, string][]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); d(); g.stroke(); } };
        for (const m of [1, -1]) seamAt(() => { g.moveTo(512 + m * 224, 66); g.quadraticCurveTo(512 + m * 212, 200, 512 + m * 252, 322); }); seamAt(() => { g.moveTo(0, 978); g.lineTo(1024, 978); }); g.strokeStyle = '#17307a'; g.lineWidth = 34; g.beginPath(); g.moveTo(...P(0.975, 0.27)); g.lineTo(...P(0.865, 0.385)); g.moveTo(...P(0.025, 0.27)); g.lineTo(...P(0.135, 0.385)); g.stroke();
        g.lineWidth = 40; g.beginPath(); g.moveTo(...P(0.4, 0.03)); g.quadraticCurveTo(...P(0.5, 0.03 + dip * 1.5), ...P(0.6, 0.03)); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 2; for (let i = 0; i < 40; i++) { const x = 400 + i * 5.6; g.beginPath(); g.moveTo(x, 20); g.lineTo(x, 140 * dip / 0.13 + 30); if (i % 2) g.stroke(); }
        g.restore(); g.restore();
      } weave(g, S * 2, S);
    });
    hang({ w: 1.08, h: 0.8, nx: 36, ny: 28, steps, inside, seam, gather: 0.16, blow: u => Math.abs(u - 0.5) > 0.25 ? [Math.sign(u - 0.5) * 0.5, -0.25] : [0, 0], pins: [[0.285, 0.05, -0.218], [0.69, 0.05, 0.198]] }, -1.11, map, 0.24);
  }

  /** Paleta cigle koja čeka „od prošle godine”. */
  private bricks() {
    const map = canvasTex(256, 256, g => { seed = 8; g.fillStyle = '#5d3a2b'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 8; y++) for (let x = 0; x < 5; x++) { const v = 0.75 + rnd() * 0.45; g.fillStyle = `rgb(${142 * v},${80 * v},${58 * v})`; g.fillRect(x * 52 + 2, y * 32 + 2, 48, 28); } });
    this.put(this.lit(new THREE.BoxGeometry(0.8, 0.62, 1.05)), this.flat(map, { vertex: true }), -3.3, GROUND + 0.43, -0.75); this.put(this.lit(new THREE.BoxGeometry(0.9, 0.12, 1.15)), this.flat(null, { color: 0x7d6b50, vertex: true }), -3.3, GROUND + 0.07, -0.75); this.put(this.lit(new THREE.BoxGeometry(0.25, 0.12, 0.12)), this.flat(null, { color: 0x8e553f, vertex: true }), -3.25, GROUND + 0.8, -0.95).rotation.y = 0.5;
  }

  /** Stablo: deblo koje se grana i lišće u grozdovima, prozirno prema suncu. */
  private tree(out: Card[], x: number, z: number, h: number, r: number, green: number[], leaves: number, bark: number, size: number) {
    const start = new THREE.Vector3(x, GROUND, z), wood: THREE.BufferGeometry[] = [], tips: THREE.Vector3[] = [];
    const limb = (a: THREE.Vector3, d: THREE.Vector3, len: number, w: number, level: number) => {
      const pts = [a.clone()], p = a.clone(), q = d.clone(); for (let i = 0; i < 4; i++) { q.x += (rnd() - 0.5) * 0.35; q.z += (rnd() - 0.5) * 0.35; q.y += 0.08; q.normalize(); p.addScaledVector(q, len / 4); pts.push(p.clone()); if (level > 1) tips.push(p.clone()); }
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 7, w, level ? 5 : 9, false), v = g.attributes.position, seg = g.attributes.uv; for (let i = 0; i < v.count; i++) { const k = seg.getX(i), c = pts[0].clone().lerp(pts[4], k); void c; const n = g.attributes.normal, s = w * (level ? 0.62 * k : 0.5 * k); v.setXYZ(i, v.getX(i) - n.getX(i) * s, v.getY(i) - n.getY(i) * s, v.getZ(i) - n.getZ(i) * s); } wood.push(g);
      if (level < 3) { const n = level ? 3 : 6; for (let i = 0; i < n; i++) { const t = level ? 0.45 + 0.55 * rnd() : 0.5 + 0.5 * (i + rnd()) / n, o = pts[Math.min(4, Math.floor(t * 4))].clone().lerp(pts[Math.min(4, Math.floor(t * 4) + 1)], t * 4 % 1), b = rnd() * TAU + i * 2.4; limb(o, new THREE.Vector3(Math.cos(b), 0.35 + rnd() * 0.7, Math.sin(b)).normalize(), level ? len * 0.62 : r * (0.75 + 0.35 * rnd()), w * (level ? 0.5 : 0.42), level + 1); } } else tips.push(p);
    };
    limb(start, new THREE.Vector3((rnd() - 0.5) * 0.12, 1, (rnd() - 0.5) * 0.12), h * 0.62, 0.035 + h * 0.014, 0);
    this.bark(wood, bark);
    for (let i = 0; i < leaves; i++) { const t = tips[Math.floor(rnd() * tips.length)], q = r * 0.3, y = (rnd() + rnd() - 1) * q; out.push({ x: t.x + (rnd() + rnd() - 1) * q, y: t.y + y, z: t.z + (rnd() + rnd() - 1) * q, s: size * (0.7 + 0.6 * rnd()), c: green.map(v => v * (0.8 + 0.4 * rnd())), k: 1 }); }
  }
  /** Kora: uzdužne brazde, tamna strana prema kući i svijetao rub prema suncu. */
  private bark(wood: THREE.BufferGeometry[], color: number) {
    const map = canvasTex(256, 512, g => { seed = 44; g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, 256, 512); for (let i = 0; i < 1400; i++) { const x = rnd() * 256, y = rnd() * 512, v = rnd(); g.strokeStyle = v < 0.6 ? `rgba(36,30,24,${0.2 + rnd() * 0.4})` : 'rgba(236,230,216,.35)'; g.lineWidth = 1 + rnd() * 3; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (rnd() - 0.5) * 20, y + 20, x + (rnd() - 0.5) * 16, y + 24 + rnd() * 50); g.stroke(); } }); map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const G = mergeGeometries(wood), u = G.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i) * 2, u.getX(i) * 3); this.put(this.lit(G, 0.8, 0.8), this.flat(map, { color, vertex: true }));
  }

  /** Maslina: staro, kvrgavo deblo spleteno od više žila, niska krošnja i srebrnasto lišće. */
  private olive(out: Card[], x: number, z: number, leaves: number) {
    const wood: THREE.BufferGeometry[] = [], tips: THREE.Vector3[] = [], V = (a: number, b: number, c: number) => new THREE.Vector3(a, b, c);
    const tube = (pts: THREE.Vector3[], w0: number, w1: number, n: number, knots: number) => { const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, 1, 11, false), v = g.attributes.position, m = g.attributes.normal, u = g.attributes.uv, a = rnd() * 9; for (let i = 0; i < v.count; i++) { const t = u.getX(i), q = u.getY(i) * TAU, w = (w0 + (w1 - w0) * t) * (1 + knots * (0.55 * Math.sin(q * 2 + t * 9 + a) + 0.45 * Math.sin(q * 3 - t * 17 + a * 2) + 0.4 * Math.sin(t * 23 + a))); v.setXYZ(i, v.getX(i) + m.getX(i) * (w - 1), v.getY(i) + m.getY(i) * (w - 1), v.getZ(i) + m.getZ(i) * (w - 1)); } g.computeVertexNormals(); wood.push(g); };
    const lean = (h: number) => V(x + 0.12 * Math.sin(h * 2.6), GROUND + h, z + 0.16 * Math.sin(h * 2.1 + 0.6) - 0.05), heads: THREE.Vector3[] = [];
    // žile debla ovijaju se jedna oko druge, pri dnu se šire u korijen
    for (let i = 0; i < 6; i++) { const a0 = i / 6 * TAU, pts: THREE.Vector3[] = []; for (let k = 0; k <= 7; k++) { const h = -0.08 + k * 0.215, a = a0 + h * 1.5, q = 0.13 + 0.26 * Math.exp(-(h + 0.08) * 5.5) + 0.05 * Math.max(0, h - 0.9); pts.push(lean(h).add(V(Math.cos(a) * q, 0, Math.sin(a) * q))); } tube(pts, 0.125, 0.085, 26, 0.2); heads.push(pts[7]); }
    tube([lean(-0.05), lean(0.4), lean(0.9), lean(1.4)], 0.2, 0.15, 18, 0.14);
    const limb = (a: THREE.Vector3, d: THREE.Vector3, len: number, w: number, level: number) => { const pts = [a.clone()], p = a.clone(), q = d.clone(); for (let i = 0; i < 4; i++) { q.x += (rnd() - 0.5) * 0.75; q.y += (rnd() - 0.42) * 0.55; q.z += (rnd() - 0.5) * 0.75; q.normalize(); p.addScaledVector(q, len / 4); pts.push(p.clone()); if (level > 0) tips.push(p.clone()); } tube(pts, w, w * 0.5, level ? 6 : 12, level ? 0.06 : 0.15); if (level < 3) for (let i = 0; i < (level ? 3 : 4); i++) { const o = pts[2 + i % 3], b = rnd() * TAU + i * 2.1; limb(o, V(Math.cos(b), 0.25 + rnd() * 0.55, Math.sin(b)).normalize(), len * (0.6 + 0.2 * rnd()), w * 0.5, level + 1); } };
    heads.forEach((h, i) => { const a = i / 6 * TAU + 2.1; limb(h, V(Math.cos(a) * 0.8, 0.75 + 0.3 * (i % 2), Math.sin(a) * 0.95).normalize(), 0.8 + 0.25 * rnd(), 0.075, 0); }); // stara maslina stoji na humku od kamena, pa joj se deblo vidi i kad se kleči
    const S = 1.32, up = 0.3, grow = (p: THREE.Vector3) => p.set(x + (p.x - x) * S, GROUND + up + (p.y - GROUND) * S, z + (p.z - z) * S); for (const g of wood) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = grow(V(p.getX(i), p.getY(i), p.getZ(i))); p.setXYZ(i, q.x, q.y, q.z); } } tips.forEach(grow); this.mound(x, z);
    this.bark(wood, 0x7d766c); const mid = tips.reduce((a, b) => a.add(b), V(0, 0, 0)).multiplyScalar(1 / tips.length), crown = tips.filter(t => t.distanceTo(mid) < 2.1);
    for (let i = 0; i < leaves; i++) { const t = crown[Math.floor(rnd() * crown.length)], q = 0.42, w = rnd() < 0.34; out.push({ x: t.x + (rnd() + rnd() - 1) * q, y: t.y + (rnd() + rnd() - 0.9) * q, z: t.z + (rnd() + rnd() - 1) * q, s: 0.23 + 0.15 * rnd(), c: (w ? [0.25, 0.28, 0.215] : [0.105, 0.128, 0.066]).map(v => v * (0.8 + 0.4 * rnd())), k: 1.2 }); }
  }
  /** Humak: zemlja i prsten od lomljenog kamena oko korijena. */
  private mound(x: number, z: number) {
    const soil = new THREE.SphereGeometry(1, 24, 8, 0, TAU, 0, Math.PI / 2); soil.scale(0.86, 0.34, 0.86); soil.translate(x, GROUND, z); this.put(this.lit(soil, 0.8), this.flat(null, { color: 0x4d5228, vertex: true })); const st: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 2; k++) for (let i = 0; i < 17 - k * 3; i++) { const a = (i + k * 0.5 + (rnd() - 0.5) * 0.3) / (17 - k * 3) * TAU, g = new THREE.DodecahedronGeometry(0.17 + rnd() * 0.05), r = 0.88 - k * 0.09; g.scale(1.05, 0.58, 0.8); g.rotateX((rnd() - 0.5) * 0.5); g.rotateY(-a + Math.PI / 2 + (rnd() - 0.5) * 0.4); g.translate(x + Math.cos(a) * r, GROUND + 0.07 + k * 0.15, z + Math.sin(a) * r); st.push(g); }
    const rock = canvasTex(128, 128, g => { seed = 27; g.fillStyle = '#8b8577'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 1500; i++) { const v = 60 + rnd() * 120; g.fillStyle = `rgba(${v},${v * 0.98},${v * 0.86},.35)`; g.beginPath(); g.ellipse(rnd() * 128, rnd() * 128, 1 + rnd() * 5, 1 + rnd() * 2, rnd() * 3, 0, TAU); g.fill(); } for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '88,98,52' : '168,166,140'},.45)`; g.beginPath(); g.arc(rnd() * 128, rnd() * 128, 3 + rnd() * 9, 0, TAU); g.fill(); } });
    this.put(this.lit(mergeGeometries(st), 0.75), this.flat(rock, { color: 0xc9c4b8, vertex: true, shade: false }));
  }
  /** Grm ili daleka krošnja: elipsoid lišća, gušći prema rubu. */
  private bush(out: Card[], x: number, y: number, z: number, r: number, h: number, n: number, c: number[], size: number) {
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, e = Math.acos(2 * rnd() - 1), q = 0.45 + 0.6 * Math.sqrt(rnd()), w = 1 + 0.22 * Math.sin(a * 3 + x * 7) * Math.sin(e * 4 + z); out.push({ x: x + Math.sin(e) * Math.cos(a) * r * q * w, y: y + Math.cos(e) * h * q * w, z: z + Math.sin(e) * Math.sin(a) * r * q * w, s: size * (0.7 + 0.7 * rnd()), c: c.map(v => v * (0.8 + 0.4 * rnd())), k: 0.7 }); }
  }

  /** Lišće: svaka kartica je grančica. Sunce i nebo do svake dođu kroz ostale, pa krošnja sama sebi baca sjenu. */
  private foliage(cards: Card[], cell: number, dense: number, olive = false) {
    const leaf = canvasTex(256, 256, g => { seed = 12; const twig = (x: number, y: number, a: number, len: number) => { g.strokeStyle = 'rgba(96,84,62,1)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke(); const n = olive ? 13 : 8; for (let i = 0; i < n; i++) { const t = (i + 1) / n, b = a + (i % 2 ? 1 : -1) * (olive ? 0.62 : 0.95) * (0.7 + rnd() * 0.5), L = (olive ? 34 : 27) * (0.75 + rnd() * 0.45), w = olive ? 3.6 : 9, v = 0.62 + rnd() * 0.38; g.save(); g.translate(x + Math.cos(a) * len * t, y + Math.sin(a) * len * t); g.rotate(b); g.fillStyle = `rgb(${236 * v},${238 * v},${(olive ? 232 : 205) * v})`; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L * 0.45, -w, L, 0); g.quadraticCurveTo(L * 0.45, w, 0, 0); g.fill(); g.strokeStyle = `rgba(255,255,236,.45)`; g.lineWidth = 1; g.beginPath(); g.moveTo(2, 0); g.lineTo(L * 0.9, 0); g.stroke(); g.restore(); if (olive && i % 5 === 3) { g.fillStyle = '#3b3340'; g.beginPath(); g.ellipse(x + Math.cos(a) * len * t + 5, y + Math.sin(a) * len * t + 8, 4, 5.5, 0, 0, TAU); g.fill(); } } }; for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + rnd() * 0.6; twig(128 + Math.cos(a) * 8, 128 + Math.sin(a) * 8, a + (rnd() - 0.5) * 0.7, 62 + rnd() * 30); } });
    const N = cards.length, grid = new Map<number, number>(), key = (x: number, y: number, z: number) => (Math.floor((x + 60) / cell) * 4096 + Math.floor((y + 4) / cell)) * 4096 + Math.floor((z + 60) / cell), at = new Float32Array(N * 4), rot = new Float32Array(N * 4), tone = new Float32Array(N * 4);
    for (const c of cards) { const k = key(c.x, c.y, c.z); grid.set(k, (grid.get(k) ?? 0) + c.s * c.s); } const walk = (c: Card, dx: number, dy: number, dz: number) => { let q = 0; for (let i = 1; i < 8; i++) q += grid.get(key(c.x + dx * cell * i, c.y + dy * cell * i, c.z + dz * cell * i)) ?? 0; return Math.exp(-q * dense); };
    cards.forEach((c, i) => {
      const sun = walk(c, SUN.x, SUN.y, SUN.z), sky = 0.22 + 0.78 * (0.6 * walk(c, 0, 1, 0) + 0.4 * walk(c, 0.9, 0.3, 0)); at.set([c.x, c.y, c.z, c.s], i * 4); rot.set([rnd() * TAU, (rnd() - 0.5) * 2.4, rnd() * TAU, c.k], i * 4); tone.set([...c.c.map((v, k) => v * (SKYC[k] * 1.5 * sky + SUNC[k] * 0.95 * sun)), sun * c.c[1]], i * 4);
      if (c.x > -20) { const h = c.y - GROUND; this.casts.push([c.x - SUN.x / SUN.y * h, c.z - SUN.z / SUN.y * h, c.s * 0.42, 0.24]); }
    });
    const plane = new THREE.PlaneGeometry(1, 1), ig = new THREE.InstancedBufferGeometry(); ig.index = plane.index; ig.setAttribute('position', plane.attributes.position); ig.setAttribute('uv', plane.attributes.uv);
    ig.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4)); ig.setAttribute('aRot', new THREE.InstancedBufferAttribute(rot, 4)); ig.setAttribute('aTone', new THREE.InstancedBufferAttribute(tone, 4)); ig.instanceCount = N; ig.boundingSphere = new THREE.Sphere(new THREE.Vector3(-18, 2, 0), 60);
    this.put(ig, new THREE.ShaderMaterial({
      uniforms: { uDay: this.day, uT: this.time, uMap: { value: leaf } }, side: THREE.DoubleSide, alphaToCoverage: true, defines: olive ? { OLIVE: 1 } : {},
      vertexShader: `attribute vec4 aAt,aRot,aTone; varying vec2 vQ; varying vec4 vC; varying vec3 vW; ${WIND}
        void main(){ vQ=uv; vC=aTone; vec2 q=position.xy*aAt.w; float c=cos(aRot.x),s=sin(aRot.x); vec3 p=vec3(c*q.x-s*q.y,s*q.x+c*q.y,0.); c=cos(aRot.y+.2*sin(uT*2.1+aRot.x*9.)); s=sin(aRot.y); p=vec3(p.x,c*p.y,s*p.y); c=cos(aRot.z); s=sin(aRot.z); p=vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);
          p+=wind(aAt.xyz,aRot.w,aRot.x); vW=p-cameraPosition; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `${HAZE} varying vec2 vQ; varying vec4 vC; uniform sampler2D uMap; void main(){ vec4 t=texture2D(uMap,vQ); float A=clamp((t.a-.36)/max(fwidth(t.a),.02)+.5,0.,1.); if(A<.02) discard; float g=max(dot(normalize(vW),SD),0.); vec3 c=vC.rgb*t.rgb;
        #ifdef OLIVE
        c+=vC.a*vec3(1.45,1.55,1.05)*(.4+1.5*g*g)*t.r;
        #else
        c+=vC.a*vec3(2.7,2.9,.3)*(.5+2.4*g*g)*t.r*t.r;
        #endif
        gl_FragColor=vec4(air(c),A); }`,
    }));
  }

  /** Lastavice koje kruže iznad krovova. */
  private birds() {
    const n = 9, g = new THREE.BufferGeometry(), P: number[] = [], B: number[] = []; for (let i = 0; i < n; i++) for (const q of [[0, 0, -0.16], [0, 0, 0.14], [0.36, 0, 0.1], [0, 0, -0.16], [-0.36, 0, 0.1], [0, 0, 0.14]]) { P.push(...q); B.push(i, rnd() < 0 ? 1 : i * 0.37 % 1); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 2)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(-34, 10, 0), 40);
    this.put(g, new THREE.ShaderMaterial({ uniforms: { uDay: this.day, uT: this.time }, side: THREE.DoubleSide, vertexShader: 'attribute vec2 aB; uniform float uT; varying vec3 vW; void main(){ float t=uT*(.22+.1*aB.y)+aB.x*2.1, f=sin(uT*(13.+5.*aB.y)+aB.x)*step(.1,sin(uT*.9+aB.x*3.)); vec3 q=position; q.y+=abs(q.x)*(.35+.9*f); float a=-t; q=vec3(cos(a)*q.x+sin(a)*q.z,q.y,-sin(a)*q.x+cos(a)*q.z); vec3 p=vec3(-34.+(9.+aB.x)*cos(t),9.+aB.x*.7+1.5*sin(t*1.7+aB.x),2.+(11.+aB.x*.8)*sin(t))+q; vW=p-cameraPosition; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }', fragmentShader: `${HAZE} void main(){ gl_FragColor=vec4(air(vec3(.03,.035,.05)),1.); }` }));
  }

  /** Staklo: tanki sloj prašine, otisci prstiju i kapi žbuke koje nitko nije oprao. */
  private glass() {
    const W = WINDOW, m = (W.z0 + W.z1) / 2, w = (W.z1 - W.z0) / 2, h = W.y1 - W.y0;
    [W.z0 + w / 2, m + w / 2].forEach((z, k) => {
      const map = canvasTex(512, 512, g => { seed = 40 + k; const q = g.createLinearGradient(0, 0, 0, 512); q.addColorStop(0, 'rgba(255,255,255,.04)'); q.addColorStop(0.75, 'rgba(240,238,230,.05)'); q.addColorStop(1, 'rgba(226,220,204,.34)'); g.fillStyle = q; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(235,230,216,${rnd() * 0.22})`; g.beginPath(); g.arc(rnd() * 512, rnd() * 512, 0.4 + rnd() * 1.3, 0, TAU); g.fill(); } for (let i = 0; i < 7; i++) { const x = 60 + rnd() * 400, y = rnd() * 300; g.strokeStyle = `rgba(230,226,214,${0.1 + rnd() * 0.12})`; g.lineWidth = 1 + rnd() * 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 6, y + 60 + rnd() * 160); g.stroke(); } if (k) for (let i = 0; i < 4; i++) { const x = 90 + i * 20, y = 330 - (i === 1 || i === 2 ? 12 : 0); for (let j = 0; j < 5; j++) { g.strokeStyle = 'rgba(240,238,230,.2)'; g.lineWidth = 1.1; g.beginPath(); g.ellipse(x, y, 1.5 + j * 1.5, 2 + j * 2.2, 0, 0, TAU); g.stroke(); } } });
      const o = this.put(new THREE.PlaneGeometry(w - 0.06, h - 0.08), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.4, color: new THREE.Color(0.85, 0.78, 0.66) }), W.frameX, (W.y0 + W.y1) / 2, z); o.rotation.y = Math.PI / 2; o.renderOrder = 1;
    });
  }
}
