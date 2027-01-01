import * as THREE from 'three';
import { CELLS, COLS, LAID, PROPS, ROOM, ROWS, TILE, cellD, cellW, colOf, rowOf, tileCenter } from './layout.ts';
import { floorLit } from './lighting.ts';
import type { TexSet } from './textures.ts';

/** Iza radija ni ruka ni investitor ne dosežu, pa se tamo ništa ne ocjenjuje. */
const hidden = (x: number, z: number) => { const R = PROPS.radio; return Math.abs(x - R.x) < R.w / 2 + 0.075 && z < R.z + 0.12; };
const N = 200, TOP = TILE.bed + TILE.thick, HW = 600, HH = 550, AREA = { w: ROOM.w, d: ROOM.d };
/** Polja za planiranje poteza. */
const GC = 0.05, GW = Math.round(AREA.w / GC), GH = Math.round(AREA.d / GC);
/** Najdeblji sloj viška (m), površina jedne ćelije u litrama po metru debljine i litre u 2 mm pune fuge. */
const FMAX = 0.003, CELL = AREA.w / HW * AREA.d / HH * 1000, JOINT = TILE.joint * (TOP - 0.0036) * TILE.size / N * 1000;
/** Koliko mase stane na gleter prije nego što curi sa strane (l). */
export const FULL_FLOAT = 0.2;
interface Seg { x: number; z: number; alongX: boolean; /** duljina stranice uz fugu, i zajedno s križanjem */ size: number; len: number; a: number; b: number; on: boolean; mesh: THREE.Mesh; fill: Float32Array; cut: Float32Array; geo: THREE.BufferGeometry }
export interface GroutStats { mean: number; min: number; haze: number; film: number; /** pločica uz najpliće mjesto */ worst: number; /** i samo to mjesto */ at: [number, number] }
export interface GroutState { fills: Float32Array[]; haze: Uint8Array; set: number; film?: Uint8Array; cuts?: Float32Array[]; load?: number; pot?: number }
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 0 = položen gleter utiskuje masu, 1 = strmi gleter skida višak. Kut je u stupnjevima. */
export const steepness = (deg: number) => smooth(42, 66, deg);

/** Zrno pijeska, mokri sjaj i mrlje pri sušenju: isto za fugu, višak i masu u zdjeli. */
const GRAIN = `
  float gh(vec2 p){ p=fract(p*vec2(.1031,.1130)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
  float gn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(gh(i),gh(i+vec2(1.,0.)),f.x),mix(gh(i+vec2(0.,1.)),gh(i+vec2(1.,1.)),f.x),f.y); }
  float dryAt(vec2 p){ return clamp((1.-uWet)*1.7-.7*(gn(p*23.)*.65+gn(p*71.)*.35),0.,1.); }
  float sandK(vec2 p){ return clamp(1.6-length(fwidth(p))*2100.,0.,1.); }`;

/** Fuge između pločica, svaka 2 mm mjerena zasebno: 0 = prazno, 1 = puno do vrha. */
export class Grout {
  readonly group = new THREE.Group();
  private segs: Seg[] = [];
  private haze = new Float32Array(HW * HH); private filmH = new Float32Array(HW * HH); private rg = new Uint8Array(HW * HH * 2);
  /** 1 = pločica, 2 = fuga; `at` kaže koji komad fuge je u ćeliji. */
  private mask = new Uint8Array(HW * HH); private at = new Int32Array(HW * HH).fill(-1);
  private tex: THREE.DataTexture; private wet = { value: 0 };
  readonly material: THREE.MeshStandardMaterial;
  /** Masa u zdjeli i na gleteru. */
  readonly paste: THREE.MeshStandardMaterial;
  readonly hazeMesh: THREE.Mesh;
  /** 0 = tek nanesena, 0.35–0.8 = pravo vrijeme za spužvu, 1 = stvrdnuta. */
  set = 0; dirt = 0;
  /** Litre na gleteru i koliko je zadnji potez išao uzduž fuge (izvlači masu). */
  load = 0; dragged = 0;

  constructor(lm: THREE.Texture, t: TexSet, low = false) {
    const skinned = (key: string, vertexColors: boolean) => floorLit(new THREE.MeshStandardMaterial({ map: t.map, roughness: 0.92, vertexColors, color: 0xd9d6cf }), lm, {
      key, extra: s => {
        // masa u zdjeli ne smije dobiti sjenu same zdjele
        if (!vertexColors) s.fragmentShader = s.fragmentShader.replace('float tAO=bucketShade();', 'float tAO=.72;');
        s.uniforms.uWet = this.wet; s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uWet;${GRAIN}`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            float dry=dryAt(vWp.xz),sk=sandK(vWp.xz); diffuseColor.rgb*=mix(1.05,1.9,dry)*mix(1.,.72+.56*gn((vWp.xz+vWp.y*vec2(.8,1.1))*2300.),sk);`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(.46,.95,dry);')
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            normal=normalize(normal+(viewMatrix*vec4(gn((vWp.xz+vWp.y*vec2(.8,1.1))*1900.)-.5,0.,gn((vWp.zx+vWp.y*vec2(1.2,.7))*1900.+31.)-.5,0.)).xyz*sk*.75);`);
      },
    });
    this.material = skinned('grout', true); this.paste = skinned('paste', false);
    const seg = (x: number, z: number, alongX: boolean, size: number, a0: number, b0: number) => {
      const geo = new THREE.BufferGeometry(), idx: number[] = [], W = 5;
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * W * 3), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array((N + 1) * W * 3), 3)); geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((N + 1) * W * 2), 2));
      for (let i = 0; i < N; i++) for (let j = 0; j < W - 1; j++) { const a = i * W + j, b = a + 1, c = a + W, d = c + 1; if (alongX) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
      geo.setIndex(idx); const m = new THREE.Mesh(geo, this.material); m.receiveShadow = true; m.frustumCulled = false; m.visible = false; this.group.add(m); this.segs.push({ x, z, alongX, size, len: size, a: a0, b: b0, on: false, mesh: m, fill: new Float32Array(N), cut: new Float32Array(N), geo });
    };
    for (let i = 0; i < CELLS; i++) {
      const c = colOf(i), r = rowOf(i), [x, z] = tileCenter(c, r), hx = cellW(c) / 2, hz = cellD(r) / 2;
      if (c < COLS - 1) seg(x + hx + TILE.joint / 2, z - hz, false, 2 * hz, i, i + 1);
      if (r < ROWS - 1) seg(x - hx, z + hz + TILE.joint / 2, true, 2 * hx, i, i + COLS);
    }
    this.tex = new THREE.DataTexture(this.rg, HW, HH, THREE.RGFormat, THREE.UnsignedByteType); this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    const g = new THREE.PlaneGeometry(AREA.w, AREA.d, HW / (low ? 4 : 2), HH / (low ? 4 : 2)); g.rotateX(-Math.PI / 2); g.translate(AREA.w / 2, TOP + 0.0011, AREA.d / 2);
    const area = `vec2(${AREA.w},${AREA.d})`, px = `vec2(${AREA.w / HW},${AREA.d / HH})`;
    const m = floorLit(new THREE.MeshStandardMaterial({ map: t.map, transparent: true, depthWrite: false, roughness: 0.9, color: 0xd9d6cf }), lm, {
      key: 'haze', extra: s => {
        s.uniforms.uHaze = { value: this.tex }; s.uniforms.uWet = this.wet; s.uniforms.uAlb = { value: t.map };
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D uHaze;').replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed.y+=texture2D(uHaze,position.xz/${area}).g*${FMAX};`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uHaze,uAlb; uniform float uWet;${GRAIN}
            float filmAt(vec2 p){ return texture2D(uHaze,p/${area}).g; }`)
          .replace('#include <map_fragment>', `vec2 hf=texture2D(uHaze,vWp.xz/${area}).rg; if(hf.x<.012&&hf.y<.006) discard; float hz=hf.x,dry=dryAt(vWp.xz),sk=sandK(vWp.xz); vec3 a1=texture2D(uAlb,vWp.xz*vec2(2.1,6.7)).rgb;
            float thick=smoothstep(.012,.06,hf.y+.02*(gn(vWp.xz*420.)-.5)*step(.004,hf.y)),thin=smoothstep(0.,1.,hz*1.15)*clamp(.55+(a1.r-.13)*5.+hz*.5,0.,1.)*.93;
            vec3 cFilm=diffuse*texture2D(uAlb,vWp.xz*4.).rgb*mix(1.05,1.9,dry)*mix(1.,.8+.4*gn(vWp.xz*2300.),sk);
            diffuseColor=vec4(mix(a1*mix(1.25,2.5,dry),cFilm,thick),max(thin,thick));`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,mix(.4,.95,dry),thick);')
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            { vec2 e=${px}; float gx=filmAt(vWp.xz+vec2(e.x,0.))-filmAt(vWp.xz-vec2(e.x,0.)),gz=filmAt(vWp.xz+vec2(0.,e.y))-filmAt(vWp.xz-vec2(0.,e.y));
              vec3 fn=normalize(vec3(-gx/(2.*e.x)*${FMAX * 2.2}+(gn(vWp.xz*700.)-.5)*.22*thick,1.,-gz/(2.*e.y)*${FMAX * 2.2}+(gn(vWp.zx*700.+9.)-.5)*.22*thick)); normal=normalize(mix(normal,(viewMatrix*vec4(fn,0.)).xyz,max(thick,.25))); }`);
      },
    });
    this.hazeMesh = new THREE.Mesh(g, m); this.hazeMesh.receiveShadow = true; this.hazeMesh.renderOrder = 1; this.hazeMesh.visible = false; this.group.add(this.hazeMesh);
    this.follow();
  }
  /** Fuge postoje samo između pločica koje već leže. */
  follow() {
    this.mask.fill(0); this.at.fill(-1);
    for (let i = 0; i < CELLS; i++) {
      if (!LAID[i]) continue; const c = colOf(i), r = rowOf(i), [x, z] = tileCenter(c, r), hx = cellW(c) / 2, hz = cellD(r) / 2, cx = AREA.w / HW, cz = AREA.d / HH;
      for (let j = Math.ceil((z - hz) / cz - 0.5); (j + 0.5) * cz < z + hz; j++) for (let k = Math.ceil((x - hx) / cx - 0.5); (k + 0.5) * cx < x + hx; k++) if (!hidden((k + 0.5) * cx, (j + 0.5) * cz)) this.mask[j * HW + k] = 1;
    }
    this.segs.forEach((s, q) => {
      s.on = s.mesh.visible = !!(LAID[s.a] && LAID[s.b]); if (!s.on) return;
      s.len = s.size + (s.alongX && colOf(s.a) < COLS - 1 && LAID[s.a + 1] ? TILE.joint : 0); this.rebuild(s); // i križanje fuga
      for (let i = 0; i < N; i++) for (const o of [-0.0015, 0.0015]) { const a = (i + 0.5) / N * s.size, x = s.x + (s.alongX ? a : o), z = s.z + (s.alongX ? o : a), k = Math.floor(z / AREA.d * HH) * HW + Math.floor(x / AREA.w * HW); if (this.mask[k] !== 1 && !hidden(x, z)) this.mask[k] = 2; this.at[k] = q * N + i; }
    });
    this.memo = null; this.sync();
  }
  set wetness(v: number) { this.wet.value = v; }

  private rebuild(s: Seg) {
    const p = s.geo.attributes.position as THREE.BufferAttribute, c = s.geo.attributes.color as THREE.BufferAttribute, uv = s.geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i <= N; i++) {
      const n = Math.min(N - 1, i), f = s.fill[n], w = s.cut[n], along = i / N * s.len, bump = Math.sin(i * 1.7 + s.x * 90) * Math.sin(i * 0.61 + s.z * 70);
      for (let j = 0; j < 5; j++) {
        // svježe utisnuta fuga je u ravnini i neravna, a spužva je izdubi u plitak žlijeb
        const q = j / 4 - 0.5, e = 4 * q * q, across = q * (TILE.joint + 0.0012), dip = (0.0002 + 0.0009 * w) * (1 - e) + 0.00025 * (1 - w) * bump * (1 - e), y = 0.0036 + (TOP - 0.0005 - 0.0004 * w - 0.0036) * f - dip * f - 0.0012 * (1 - f) * f * (1 + bump) * (1 - e), k = i * 5 + j;
        p.setXYZ(k, s.x + (s.alongX ? along : across), y, s.z + (s.alongX ? across : along));
        const v = (0.1 + 0.9 * f * f) * (1 - (0.3 + 0.15 * w) * e); c.setXYZ(k, v, v, v); uv.setXY(k, along * 4, across * 4);
      }
    }
    p.needsUpdate = c.needsUpdate = uv.needsUpdate = true; s.geo.computeVertexNormals();
  }
  private put(k: number) { this.rg[k * 2] = this.haze[k] * 255 + 0.5; this.rg[k * 2 + 1] = Math.min(255, this.filmH[k] / FMAX * 255 + 0.5); }
  private eachSample(cx: number, cz: number, yaw: number, hx: number, hz: number, fn: (s: Seg, i: number) => void) {
    const co = Math.cos(yaw), si = Math.sin(yaw);
    const R = Math.hypot(hx, hz);
    for (const s of this.segs) {
      if (!s.on || cx + R < s.x || cz + R < s.z || cx - R > s.x + (s.alongX ? s.size : 0) || cz - R > s.z + (s.alongX ? 0 : s.size)) continue; let hit = false;
      for (let i = 0; i < N; i++) {
        const a = Math.min(Math.max((i + 0.5) / N * s.size, (s.alongX ? s.x : s.z) < 0.03 ? 0.034 : 0), s.alongX && s.x + s.size > ROOM.w - 0.02 ? s.size - 0.026 : 9), dx = s.x + (s.alongX ? a : 0) - cx, dz = s.z + (s.alongX ? 0 : a) - cz; // uz zid alat utisne masu i u zadnje centimetre

        if (Math.abs(co * dx + si * dz) < hx && Math.abs(-si * dx + co * dz) < hz) { fn(s, i); hit = true; }
      }
      if (hit) this.rebuild(s);
    }
  }
  private paint(cx: number, cz: number, yaw: number, hx: number, hz: number, fn: (k: number, u: number, w: number) => void) {
    const co = Math.cos(yaw), si = Math.sin(yaw), rx = Math.abs(co) * hx + Math.abs(si) * hz, rz = Math.abs(si) * hx + Math.abs(co) * hz;
    const i0 = Math.max(0, Math.floor((cx - rx) / AREA.w * HW)), i1 = Math.min(HW - 1, Math.ceil((cx + rx) / AREA.w * HW)), j0 = Math.max(0, Math.floor((cz - rz) / AREA.d * HH)), j1 = Math.min(HH - 1, Math.ceil((cz + rz) / AREA.d * HH));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * HW + i; if (!this.mask[k]) continue;
      const dx = (i + 0.5) / HW * AREA.w - cx, dz = (j + 0.5) / HH * AREA.d - cz, u = (co * dx + si * dz) / hx, w = (-si * dx + co * dz) / hz;
      if (Math.abs(u) < 1 && Math.abs(w) < 1) { fn(k, u, w); this.put(k); }
    }
    this.tex.needsUpdate = true;
  }

  /**
   * Gumeni gleter. (x, z) je sredina, `side` strana na kojoj je masa (+1 = lokalni +z), a `deg` kut prema pločici.
   * Položen utiskuje masu u fugu i iza sebe ostavlja tanak sloj, strmi taj sloj kupi. Potez uzduž fuge izvlači masu van.
   */
  float(x: number, z: number, yaw: number, dx: number, dz: number, deg: number, side: number, tilt = deg * Math.PI / 180) {
    const d = Math.hypot(dx, dz); if (d < 1e-5) return; const st = steepness(deg), c = 0.0475 * Math.cos(tilt), ex = x + side * c * Math.sin(yaw), ez = z - side * c * Math.cos(yaw), had = this.load;
    // rub gume: iza njega ostaje točno onoliko koliko kut dopušta
    const base = 0.0003 * (1 - st) + (this.load > FULL_FLOAT * 1.3 ? 0.0012 * Math.min(1, (this.load - FULL_FLOAT * 1.3) / 0.05) : 0), lip = 0.0011 * Math.max(0, Math.min(1, (this.load - 0.09) / 0.12)) * (1 - 0.35 * st);
    this.paint(ex, ez, yaw, 0.12, 0.0105, (k, u) => {
      const joint = this.mask[k] === 2, f = joint && this.at[k] >= 0 ? this.segs[Math.floor(this.at[k] / N)].fill[this.at[k] % N] : 1, ridge = smooth(0.93, 0.98, Math.abs(u)), old = this.filmH[k];
      const to = (base * (0.75 + 0.45 * Math.sin(u * 43) * Math.sin(u * 17 + 2)) + lip * ridge) * f; let n = old + (to - old) * 0.75;
      if (n > old) n = old + (n - old) * Math.min(1, this.load / 0.006); if (n < 0.00004 && to < 0.00004) n = 0; this.load = Math.max(0, this.load - (n - old) * CELL); this.filmH[k] = n;
      if (!joint && (old > 0 || had > 0.002 || this.haze[k] > 0)) { const X = k % HW, Z = Math.floor(k / HW), w1 = Math.sin(X * 0.071 + Z * 0.043) + Math.sin(Z * 0.029 - X * 0.017 + 2), w2 = Math.sin(X * 0.19 - Z * 0.11 + w1); /* trag je neujednačen: negdje deblji, negdje gotovo čist */ const line = 0.3 + 0.07 * w1 + (0.12 + 0.06 * w1) * Math.sin(u * 11 + 1 + 0.9 * w1) + 0.07 * w2 * Math.sin(u * 27 + w2); this.haze[k] += (line - this.haze[k]) * 0.75; }
    });
    // klin mase ispred ruba ulazi u fugu, i to najbolje ukoso
    let drag = 0; this.eachSample(x, z, yaw, 0.12, c + 0.004, (s, i) => {
      const along = Math.abs(s.alongX ? dx : dz) / d, f = s.fill[i];
      if (along > 0.96) { /* položen pun gleter i uzduž nešto utisne, ali plitko; strmi vadi masu */ const n = st < 0.5 && f < 0.6 ? f + Math.min(0.6 - f, d * 1.5 * Math.min(1, this.load / 0.012)) : Math.max(st < 0.5 ? 0.6 : 0, f - d * (1.1 + 0.5 * st)); this.load += (f - n) * JOINT; drag++; if (n < f) s.cut[i] = 0; s.fill[i] = n; return; }
      const got = Math.min(1 - f, d * 1.9 * (2.2 + 5.5 * Math.sqrt(1 - along * along) * along) * (1 - 0.7 * st) * (0.72 + 0.5 * Math.abs(Math.sin(i * 0.37 + s.x * 31 + s.z * 17))) * Math.min(1, this.load / 0.012));
      if (got > 0) { s.fill[i] = f + got; s.cut[i] *= 0.9; this.load = Math.max(0, this.load - got * JOINT); }
    });
    this.dragged += ((drag > 12 ? 1 : 0) - this.dragged) * Math.min(1, d * 9);
  }
  /** Spužva: prerano ispire fugu, prekasno više ne skida koprenu. Vraća koliko se spužva zaprljala. */
  sponge(x: number, z: number, d: number, on?: (u: number, w: number, a: number) => void) {
    const soft = Math.max(0, 0.35 - this.set) / 0.35, hard = Math.max(0, this.set - 0.8) / 0.2, clean = Math.max(0, 1 - this.dirt);
    let took = 0;
    this.paint(x, z, 0, 0.075, 0.05, (k, u, w) => {
      // debeli višak spužva jede sporo i odmah se njime napuni
      const f = this.filmH[k]; if (f > 0) { const n = Math.max(0, f - (f * 9 + 0.0006) * d * (1 - 0.9 * hard) * (0.3 + 0.7 * clean)), a = (f - n) / 0.00025; this.filmH[k] = n; took += a; on?.(u, w, Math.min(1, a)); if (n > 0) { this.haze[k] = Math.max(this.haze[k], 0.5); return; } }
      if (this.mask[k] === 2) return; const v = this.haze[k], to = this.dirt * 0.12, n = Math.max(0, Math.min(1, v + (to - v) * Math.min(1, d * 24 * (1 - 0.88 * hard)) * (v > to ? 0.35 + 0.65 * clean : 0.4))); if (v > n) { took += v - n; on?.(u, w, v - n); } this.haze[k] = n;
    });
    // meku fugu ispere, a čvrstu samo zagladi u žlijeb
    this.eachSample(x, z, 0, 0.075, 0.05, (s, i) => { if (soft > 0) s.fill[i] = Math.max(Math.min(s.fill[i], 0.15), s.fill[i] - d * 1.5 * soft); s.cut[i] += (1 - s.cut[i]) * Math.min(1, d * 7 * (1 - hard)); });
    this.dirt = Math.min(1, this.dirt + took * 0.00008);
  }
  private memo: { at: number; v: GroutStats } | null = null;
  /** Zbroj za cijeli pod; prikaz ga osvježava nekoliko puta u sekundi, a zapisnik traži točan (`now`). */
  stats(now = false): GroutStats { const t = performance.now(); if (now || !this.memo || t - this.memo.at > 180) this.memo = { at: t, v: this.count() }; return this.memo.v; }
  private count(): GroutStats {
    let sum = 0, min = 1, n = 0, worst = 0; const at: [number, number] = [0, 0]; for (const s of this.segs) if (s.on) for (let i = 0, run = 1; i < N; i++) { const a = (i + 0.5) / N * s.size, f = s.fill[i]; if (hidden(s.x + (s.alongX ? a : 0), s.z + (s.alongX ? 0 : a))) continue; sum += f; n++; run += (f - run) * 0.12; if (run < min) { min = run; worst = s.a; at[0] = s.x + (s.alongX ? a : 0); at[1] = s.z + (s.alongX ? 0 : a); } }
    let hz = 0, m = 0, fl = 0; for (let k = 0; k < this.mask.length; k++) if (this.mask[k] === 1) { const f = this.filmH[k]; hz += Math.max(this.haze[k], Math.min(1, f / 0.0002)); if (f > 0.00008) fl++; m++; }
    return { mean: sum / Math.max(1, n), min, haze: hz / Math.max(1, m), film: fl / Math.max(1, m), worst, at };
  }
  /** Što još fali po poljima od 5 cm: prazne fuge, višak na pločicama ili mutan trag. */
  lack(kind: 'fill' | 'film' | 'haze') {
    const D = new Float32Array(GW * GH), put = (x: number, z: number, v: number) => { D[Math.min(GH - 1, Math.floor(z / GC)) * GW + Math.min(GW - 1, Math.floor(x / GC))] += v; };
    if (kind === 'fill') { for (const s of this.segs) if (s.on) for (let i = 0; i < N; i++) { const a = (i + 0.5) / N * s.size, x = s.x + (s.alongX ? a : 0), z = s.z + (s.alongX ? 0 : a); if (s.fill[i] < 0.95 && !hidden(x, z)) put(x, z, (0.97 - s.fill[i]) * 0.04); } return D; }
    for (let k = 0; k < this.mask.length; k++) if (this.mask[k] === 1) { const f = this.filmH[k], v = kind === 'film' ? f > 0.00008 ? 1 : 0 : Math.max(this.haze[k], Math.min(1, f / 0.0002)); if (v > 0.015) put((k % HW + 0.5) / HW * AREA.w, (Math.floor(k / HW) + 0.5) / HH * AREA.d, v / 156); } return D;
  }
  /** Potez koji najviše riješi, a blizu je ruke: gleter ide ukoso, spužva poprijeko. `w` smanji polja na kojima se ništa ne miče. */
  plan(D: Float32Array, w: Float32Array, hx: number, hz: number, flat: boolean): { line: [number, number, number, number]; cells: number[]; gain: number } | null {
    let best = 0.004, out: { line: [number, number, number, number]; cells: number[]; gain: number } | null = null; const L = flat ? 0.34 : 0.21, W = flat ? 0.045 : 0.1, R = Math.ceil((L + W) / GC);
    for (const a of flat ? [0] : [Math.PI / 4, -Math.PI / 4]) { const c = Math.cos(a), s = Math.sin(a), off: [number, number][] = []; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (Math.abs(c * i + s * j) * GC <= L && Math.abs(-s * i + c * j) * GC <= W) off.push([i, j]);
      for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { let gain = 0; for (const [p, q] of off) { const x = i + p, z = j + q; if (x >= 0 && z >= 0 && x < GW && z < GH) gain += D[z * GW + x] * w[z * GW + x]; } if (gain < 0.06) continue;
        const X = (i + 0.5) * GC, Z = (j + 0.5) * GC, line: [number, number, number, number] = [X - c * L, Z - s * L, X + c * L, Z + s * L], near = Math.min(Math.hypot(line[0] - hx, line[1] - hz), Math.hypot(line[2] - hx, line[3] - hz)), v = gain / (2 * L + (flat ? 2.2 : 1.1) * near + 0.2); if (v > best) { best = v; out = { line, gain, cells: off.map(([p, q]) => [i + p, j + q]).filter(([x, z]) => x >= 0 && z >= 0 && x < GW && z < GH).map(([x, z]) => z * GW + x) }; } } }
    return out;
  }
  static weights() { return new Float32Array(GW * GH).fill(1); }
  /** Ostatak fuga koji je Štef odradio izvan kadra: pune su i skoro bez viška, ali nisu savršene. */
  complete() { this.memo = null; for (const s of this.segs) if (s.on) { for (let i = 0; i < N; i++) s.fill[i] = Math.max(s.fill[i], 0.95 + 0.02 * Math.sin(i * 0.13 + s.x * 9 + s.z * 7)); this.rebuild(s); } for (let k = 0; k < this.haze.length; k++) if (this.mask[k] === 1) { const X = k % HW, Z = Math.floor(k / HW); this.filmH[k] = 0; this.haze[k] = Math.max(this.haze[k] * 0.8, 0.3 + 0.1 * Math.sin(X * 0.071 + Z * 0.043) + 0.06 * Math.sin(Z * 0.19 - X * 0.05)); } this.sync(); }
  /** Isto za pranje. */
  polish() { this.memo = null; this.haze.fill(0.008); this.filmH.fill(0); for (const s of this.segs) if (s.on) { for (let i = 0; i < N; i++) s.cut[i] = Math.max(s.cut[i], 0.8); this.rebuild(s); } this.sync(); }
  /** Litre mase koje leže na pločicama. */
  get spread() { let s = 0; for (const f of this.filmH) s += f; return s * CELL; }
  private sync() { for (let k = 0; k < this.mask.length; k++) this.put(k); this.tex.needsUpdate = true; }
  save(): GroutState { return { fills: this.segs.map(s => s.fill.slice()), cuts: this.segs.map(s => s.cut.slice()), haze: Uint8Array.from(this.haze, v => v * 255 + 0.5), film: Uint8Array.from(this.filmH, v => Math.min(255, v / FMAX * 255 + 0.5)), set: this.set, load: this.load }; }
  restore(g: GroutState) { if (g.haze.length !== this.haze.length || g.fills.length !== this.segs.length) return; /* igra spremljena dok je pod još bio jedna pločica */ this.memo = null; this.segs.forEach((s, i) => { s.fill.set(g.fills[i]); if (g.cuts) s.cut.set(g.cuts[i]); else s.cut.fill(0); this.rebuild(s); }); for (let k = 0; k < this.haze.length; k++) { this.haze[k] = g.haze[k] / 255; this.filmH[k] = (g.film?.[k] ?? 0) / 255 * FMAX; } this.set = g.set; this.load = g.load ?? 0; this.sync(); }
  clear() { this.memo = null; for (const s of this.segs) { s.fill.fill(0); s.cut.fill(0); this.rebuild(s); } this.haze.fill(0); this.filmH.fill(0); this.set = this.dirt = this.load = this.dragged = 0; this.sync(); }
}
