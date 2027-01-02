import * as THREE from 'three';
import { PIECE, ROOM, TARGET, TILE, laidAt } from './layout.ts';
import { floorLit } from './lighting.ts';
import type { TexSet } from './textures.ts';

/** Polje ljepila oko mjesta na koje ide pločica; seli se s njom. */
export const FIELD = { x0: 0.79, z0: 0.385, size: 0.64 };
export const NOTCH = 0.01;
export const BLADE = 0.28;

/** Položaj pločice: y je visina donje strane u sredini, ax/az su nagibi (m po m). */
export interface TilePose { x: number; z: number; rot: number; y: number; ax: number; az: number }
export interface BedInfo { fill: number; contact: number; meanGap: number }

const noise = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s);
};
const smoothNoise = (x: number, seed: number) => {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return noise(i, seed) * (1 - u) + noise(i + 1, seed) * u;
};

const noise2 = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (noise(i, j) * (1 - u) + noise(i + 1, j) * u) * (1 - v) + (noise(i, j + 1) * (1 - u) + noise(i + 1, j + 1) * u) * v;
};
/** Razgranate niti kakve ostaju kad se dvije slijepljene plohe razdvoje. */
const strands = (x: number, z: number) => {
  const wx = x + 0.006 * (noise2(x * 130, z * 130) - 0.5) * 2, wz = z + 0.006 * (noise2(x * 130 + 40, z * 130 + 17) - 0.5) * 2;
  const a = 1 - Math.abs(2 * noise2(wx * 105, wz * 105) - 1), b = 1 - Math.abs(2 * noise2(wx * 260 + 9, wz * 260 + 5) - 1); return Math.max(a ** 5, 0.6 * b ** 5 * (0.4 + a));
};
export const BACK = 110;

interface Area { x0: number; z0: number; w: number; d: number }
/** Visinsko polje mase na ravnoj podlozi, s mrežom koja ga prikazuje. */
class Layer {
  readonly h: Float32Array; readonly nx: number; readonly nz: number; readonly cell: number; readonly area: Area; readonly mesh: THREE.Mesh;
  readonly skin = { value: 0 }; readonly tone = { value: 1 }; private half: Uint16Array<ArrayBuffer>; private where = new THREE.Vector4(); private tex: THREE.DataTexture;
  constructor(area: Area, nx: number, nz: number, sx: number, sz: number, y: number, thin: boolean, lightMap: THREE.Texture, t: TexSet) {
    this.area = area; this.nx = nx; this.nz = nz; this.cell = area.w / nx; this.h = new Float32Array(nx * nz); this.half = new Uint16Array(nx * nz);
    this.tex = new THREE.DataTexture(this.half, nx, nz, THREE.RedFormat, THREE.HalfFloatType); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.needsUpdate = true;
    const geo = new THREE.PlaneGeometry(area.w, area.d, sx, sz), p = geo.attributes.position, uv = geo.attributes.uv, nn = geo.attributes.normal;
    for (let i = 0; i < p.count; i++) { const u = uv.getX(i), v = 1 - uv.getY(i); p.setXYZ(i, u * area.w, y, v * area.d); uv.setXY(i, u, v); nn.setXYZ(i, 0, 1, 0); }
    const mat = floorLit(new THREE.MeshStandardMaterial({ displacementMap: this.tex, displacementScale: 1, displacementBias: thin ? 0.0001 : -0.0003, envMapIntensity: 0.8 }), lightMap, {
      shade: true, key: `layer${thin}`, extra: s => {
        Object.assign(s.uniforms, { uH: { value: this.tex }, uAlb: { value: t.map }, uNor: { value: t.normalMap }, uSkin: this.skin, uTone: this.tone, uArea: { value: this.where } });
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', `#include <common>
            uniform sampler2D uH,uAlb,uNor; uniform float uSkin,uTone; uniform vec4 uArea; float cavity;
            #define FUV(p) (((p)-uArea.xy)/uArea.zw)
            float hAt(vec2 p){ return texture2D(uH,FUV(p)).r; }`)
          .replace('#include <map_fragment>', `
            vec2 wp=vWp.xz; float h0=hAt(wp); vec3 alb=texture2D(uAlb,wp*3.2).rgb;
            if(h0<${thin ? '.00006+.0011*max(0.,alb.r-.13)' : '.00045+.0009*(alb.r-.13)'}) discard;
            float occ=0.; for(int i=0;i<8;i++){ float a=float(i)*.7854+.3; vec2 o=vec2(cos(a),sin(a)); occ+=max(0.,hAt(wp+o*.0035)-h0)/.0035+max(0.,hAt(wp+o*.009)-h0)/.009; }
            cavity=1./(1.+occ*.16);
            diffuseColor.rgb=alb*uTone*mix(.72,1.6,uSkin)*mix(1.12,1.,smoothstep(.0,.003,h0));`)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(mix(.40,.92,uSkin)+.6*(alb.r-.16)+.25*(1.-smoothstep(0.,.002,h0)),.25,1.);')
          .replace('#include <normal_fragment_maps>', `
            { float e=${(this.cell * 0.75).toFixed(5)}; vec3 mn=texture2D(uNor,wp*3.2).xyz*2.-1.;
              vec3 wn=normalize(vec3((hAt(wp-vec2(e,0.))-hAt(wp+vec2(e,0.)))/(2.*e)+mn.x*.9,1.,(hAt(wp-vec2(0.,e))-hAt(wp+vec2(0.,e)))/(2.*e)+mn.y*.9));
              normal=normalize((viewMatrix*vec4(wn,0.)).xyz); }`)
          .replace('#include <aomap_fragment>', `#include <aomap_fragment>
            reflectedLight.indirectDiffuse*=cavity; reflectedLight.indirectSpecular*=cavity*cavity;`);
      },
    });
    mat.shadowSide = THREE.FrontSide; this.mesh = new THREE.Mesh(geo, mat); this.mesh.castShadow = !thin; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.move(area.x0, area.z0);
  }
  /** Preseli polje; masa ostaje gdje je bila, a `keep` kaže smije li na novom mjestu ostati. */
  move(x0: number, z0: number, keep?: (x: number, z: number) => boolean) {
    const { h, nx, nz, cell, area } = this;
    if (keep) { const old = h.slice(), di = (x0 - area.x0) / cell, dj = (z0 - area.z0) / cell; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = Math.round(i + di), b = Math.round(j + dj); h[j * nx + i] = a >= 0 && b >= 0 && a < nx && b < nz && keep(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell) ? old[b * nx + a] : 0; } }
    area.x0 = x0; area.z0 = z0; this.where.set(x0, z0, area.w, area.d); this.mesh.position.set(x0, 0, z0);
  }
  upload(j0 = 0, j1 = this.nz - 1) {
    const to = THREE.DataUtils.toHalfFloat, a = Math.max(0, j0) * this.nx, b = Math.min(this.nz, j1 + 1) * this.nx;
    for (let i = a; i < b; i++) this.half[i] = to(this.h[i]);
    this.tex.needsUpdate = true;
  }
}

/** Ljepilo na podu i razmazano po gotovim pločicama. Volumen se čuva: što gleter skine, ostaje na njemu ili ide u stranu. */
export class Adhesive {
  readonly n: number; readonly cell: number; readonly h: Float32Array; readonly mesh = new THREE.Group();
  /** Visina lijevog i desnog kraja oštrice kad gleter naiđe na pločicu. */
  readonly ride = { a: 0, b: 0 };
  /** Omjer mase na gleteru: rijetka se razlijeva, suha se trga. */
  runny = 0; dry = 0; private slumpAt = 0;
  set tone(v: number) { this.bed.tone.value = this.smear.tone.value = v; }
  private bed: Layer; private smear: Layer; private blocked: Uint8Array; private travel = 0; private e0: Float32Array; private e1: Float32Array;

  constructor(n: number, segments: number, lightMap: THREE.Texture, t: TexSet) {
    this.bed = new Layer({ x0: FIELD.x0, z0: FIELD.z0, w: FIELD.size, d: FIELD.size }, n, n, segments, segments, 0, false, lightMap, t);
    const k = n > 500 ? 1 : 0.6; this.smear = new Layer({ x0: 0, z0: 0, w: 2.048, d: 0.832 }, 1024 * k | 0, 416 * k | 0, 640 * k | 0, 260 * k | 0, TILE.bed + TILE.thick, true, lightMap, t);
    this.mesh.add(this.bed.mesh, this.smear.mesh);
    this.n = n; this.cell = this.bed.cell; this.h = this.bed.h; this.e0 = new Float32Array(n * n); this.e1 = new Float32Array(n * n); this.blocked = new Uint8Array(n * n);
    this.follow(false);
  }
  /** Polje ide za pločicom koja je na redu. S `carry` istisnuta masa oko prethodne ostaje na podu. */
  follow(carry: boolean) {
    const lim = (v: number, m: number) => Math.min(Math.max(0, v), m), { n, cell, bed, smear } = this; FIELD.x0 = lim(TARGET[0] - 0.2242, ROOM.w - FIELD.size); FIELD.z0 = lim(TARGET[1] - 0.2262, ROOM.d - FIELD.size);
    const bare = (x: number, z: number) => laidAt(x, z) < 0; bed.move(FIELD.x0, FIELD.z0, carry ? bare : undefined); smear.move(lim(TARGET[0] - 1.024, ROOM.w - smear.area.w), lim(TARGET[1] - 0.6112, ROOM.d - smear.area.d), carry ? (x, z) => !bare(x, z) : undefined);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) this.blocked[j * n + i] = laidAt(FIELD.x0 + (i + 0.5) * cell, FIELD.z0 + (j + 0.5) * cell) >= 0 ? 1 : 0; bed.upload(); smear.upload();
  }
  set skinning(v: number) { this.bed.skin.value = this.smear.skin.value = v; }
  upload(j0?: number, j1?: number) { this.bed.upload(j0, j1); }
  save() { return { bed: this.h.slice(), smear: this.smear.h.slice() }; }
  load(s: { bed: Float32Array; smear: Float32Array }) { if (s.bed.length === this.h.length) this.h.set(s.bed); if (s.smear.length === this.smear.h.length) this.smear.h.set(s.smear); this.bed.upload(); this.smear.upload(); }
  clear() { this.h.fill(0); this.smear.h.fill(0); this.travel = 0; this.bed.upload(); this.smear.upload(); }
  /** Zaprljana površina gotovih pločica u cm². */
  mess() { let c = 0; const { h, cell } = this.smear; for (let k = 0; k < h.length; k++) if (h[k] > 0.00015) c++; return c * cell * cell * 1e4; }
  /** Koliko je ljepila na gotovim pločicama (cm³): debeo rub se prvo stanji, a tek onda nestane. */
  messVolume() { let v = 0; const { h, cell } = this.smear; for (let k = 0; k < h.length; k++) if (h[k] > 0.00015) v += h[k]; return v * cell * cell * 1e6; }
  /** Sredina najprljavijeg mjesta na gotovim pločicama. */
  dirtiest(): [number, number] | null {
    const { h, nx, nz, cell, area } = this.smear, B = Math.max(2, Math.round(0.05 / cell)); let best = 0, at: [number, number] | null = null;
    for (let j = 0; j < nz; j += B) for (let i = 0; i < nx; i += B) { let n = 0, x = 0, z = 0; for (let b = j; b < Math.min(nz, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) if (h[b * nx + a] > 0.00015) { n++; x += a; z += b; } if (n > best) { best = n; at = [area.x0 + (x / n + 0.5) * cell, area.z0 + (z / n + 0.5) * cell]; } }
    return at;
  }
  /** Koliko je mrlja oko točke, u cm². */
  messAt(x: number, z: number, r: number) { const { h, nx, nz, cell, area } = this.smear, q = 5; let n = 0; for (let j = Math.max(0, Math.floor((z - r - area.z0) / cell)); j < Math.min(nz, (z + r - area.z0) / cell); j += q) for (let i = Math.max(0, Math.floor((x - r - area.x0) / cell)); i < Math.min(nx, (x + r - area.x0) / cell); i += q) if (h[j * nx + i] > 0.00015 && Math.hypot(area.x0 + i * cell - x, area.z0 + j * cell - z) < r) n++; return n * q * q * cell * cell * 1e4; }
  /** Nekoliko dugih poteza spužvom [xa, za, xb, zb], poprijeko ili uzduž, koji pokupe najviše mrlja. `skip` su pravokutnici [x0, z0, x1, z1] do kojih spužva ne može. */
  sweeps(most: number, skip: [number, number, number, number][]): [number, number, number, number][] {
    const { h, nx, nz, cell, area } = this.smear, d = new Uint8Array(h.length), out: [number, number, number, number][] = [], step = Math.max(1, Math.round(0.02 / cell)), gap = Math.round(0.22 / cell); for (let k = 0; k < h.length; k++) if (h[k] > 0.00015) d[k] = 1;
    const cellX = (x: number) => Math.min(nx, Math.max(0, Math.round((x - area.x0) / cell))), cellZ = (z: number) => Math.min(nz, Math.max(0, Math.round((z - area.z0) / cell))), wipeBox = (a: number, c: number, b: number, e: number) => { if (b > a) for (let k = c; k < e; k++) d.fill(0, k * nx + a, k * nx + b); };
    for (const [a, c, b, e] of skip) wipeBox(cellX(a), cellZ(c), cellX(b), cellZ(e));
    for (let n = 0; n < most; n++) {
      let best = 0, B: [boolean, number, number, number] | null = null;
      for (const up of [false, true]) {
        const len = up ? nz : nx, wide = up ? nx : nz, H = Math.round((up ? 0.12 : 0.08) / cell), sum = new Uint16Array(len);
        for (let j = 0; j + H <= wide; j += step) {
          sum.fill(0); if (up) for (let i = 0; i < len; i++) for (let b = j, k = i * nx + j; b < j + H; b++, k++) sum[i] += d[k]; else for (let b = j; b < j + H; b++) for (let i = 0, k = b * nx; i < len; i++, k++) sum[i] += d[k];
          for (let i = 0; i < len;) { if (!sum[i]) { i++; continue; } let e = i, all = 0, last = i; for (; e < len && e - last <= gap; e++) if (sum[e]) { all += sum[e]; last = e; } const v = all / (last - i + gap); if (v > best && all * cell * cell * 1e4 > 0.4) { best = v; B = [up, i, last + 1, j]; } i = e; }
        }
      }
      if (!B) break; const [up, a, e, j] = B, H = Math.round((up ? 0.12 : 0.08) / cell), m = (j + H / 2) * cell;
      if (up) { wipeBox(j, a, j + H, e); out.push([area.x0 + m, area.z0 + a * cell, area.x0 + m, area.z0 + e * cell]); } else { wipeBox(a, j, e, j + H); out.push([area.x0 + a * cell, area.z0 + m, area.x0 + e * cell, area.z0 + m]); }
    }
    return out;
  }
  /** Brisanje spužvom. `dry` 0 svježe, 1 stvrdnuto. Vraća skinutu masu u litrama. */
  wipe(x: number, z: number, d: number, dry: number, dirt: number, on?: (u: number, w: number, a: number) => void): number {
    const { h, nx, nz, cell, area } = this.smear; let took = 0; x -= area.x0; z -= area.z0;
    const i0 = Math.max(0, Math.floor((x - 0.075) / cell)), i1 = Math.min(nx - 1, Math.ceil((x + 0.075) / cell)), j0 = Math.max(0, Math.floor((z - 0.05) / cell)), j1 = Math.min(nz - 1, Math.ceil((z + 0.05) / cell));
    if (j1 < j0 || i1 < i0) return 0; const f = 1 - Math.exp(-d * (26 - 23 * dry) * (1 - 0.8 * dirt));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * nx + i; if (h[k] <= 0) continue; const o = h[k]; let v = o * (1 - f) - 0.00002 * f; const film = dirt > 0.6 ? 0.00025 * (dirt - 0.6) : 0; if (v < Math.max(0.00004, film)) v = Math.min(o, film); h[k] = v; if (o > v) { took += (o - v) * cell * cell * 1000; on?.(((i + 0.5) * cell - x) / 0.075, ((j + 0.5) * cell - z) / 0.05, o - v); } }
    this.smear.upload(j0, j1); return took;
  }

  /**
   * Povlači gleter od (x0,z0) do (x1,z1). `yaw` je smjer oštrice, `angle` kut lima prema podu.
   * `load` je masa na gleteru u litrama; vraća preostalu.
   */
  comb(x0: number, z0: number, x1: number, z1: number, yaw: number, angle: number, load: number): number {
    const { n, cell } = this, dist = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.min(400, Math.ceil(dist / (cell * 0.7)));
    if (!steps) return load;
    const ux = Math.cos(yaw), uz = Math.sin(yaw), H = NOTCH * Math.sin(angle) * (1 - 0.5 * this.runny), { runny, dry } = this, perCell = cell * cell * 1000;
    const samples = Math.ceil((BLADE + 0.016) / (cell * 0.55)), hw = BLADE / 2;
    let lo = n, hi = 0, lo2 = this.smear.nz, hi2 = 0; const S = this.smear, perS = S.cell * S.cell * 1000;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, cx = x0 + (x1 - x0) * t, cz = z0 + (z1 - z0) * t;
      const tr = this.travel + dist * t;
      // naiđe li oštrica na gotovu pločicu, taj kraj se popne i ispod njega ostaje višak
      let on = 0, l0 = 99, l1 = -99; for (let q = 0; q <= 28; q++) if (laidAt(cx + ux * (q / 28 - 0.5) * BLADE, cz + uz * (q / 28 - 0.5) * BLADE) >= 0) { on++; l0 = Math.min(l0, q); l1 = Math.max(l1, q); }
      const T = TILE.bed + TILE.thick; let ra = 0, rb = 0; if (on > 27) ra = rb = T; else if (on > 0) { if (l0 === 0) ra = T; if (l1 === 28) rb = T; if (!ra && !rb) ra = rb = T; }
      this.ride.a = ra; this.ride.b = rb;
      for (let q = 0; q <= samples; q++) {
        const u = (q / samples - 0.5) * (BLADE + 0.016);
        const i = Math.floor((cx + ux * u - FIELD.x0) / cell), j = Math.floor((cz + uz * u - FIELD.z0) / cell);
        const wx = cx + ux * u, wz = cz + uz * u, tileHere = laidAt(wx, wz) >= 0;
        let F = this.h, k: number, unit = perCell, up = ra + (rb - ra) * (q / samples);
        if (tileHere) { const si = Math.floor((wx - S.area.x0) / S.cell), sj = Math.floor((wz - S.area.z0) / S.cell); if (si < 0 || sj < 0 || si >= S.nx || sj >= S.nz) continue; k = sj * S.nx + si; F = S.h; unit = perS; up = 0; if (sj < lo2) lo2 = sj; if (sj > hi2) hi2 = sj; }
        else { if (i < 0 || j < 0 || i >= n || j >= n) continue; k = j * n + i; if (this.blocked[k]) continue; }
        let target: number;
        const side = Math.abs(u) - hw;
        if (side > -0.001) {
          // višak koji curi pokraj ruba gletera
          if (load < 0.05) continue;
          target = 0.0055 * (1 - Math.pow((side - 0.003) / 0.006, 2)) * (0.55 + 0.7 * smoothNoise(tr * 60, u > 0 ? 3 : 4));
          if (F[k] >= target) continue;
        } else {
          const ph = (u + hw) % 0.02, a = Math.abs(ph - 0.005) / 0.005, tooth = Math.floor((u + hw) / 0.02);
          const rag = 0.88 + 0.16 * smoothNoise(tr * 55 + tooth * 9.7, tooth) + 0.07 * (smoothNoise(tr * 300, tooth + 40) - 0.5) - dry * 0.75 * Math.max(0, smoothNoise(tr * 75, tooth + 70) - 0.42);
          target = a < 1 ? H * rag * Math.sqrt(1 - a * a * a) : 0.0005 + 0.0006 * smoothNoise(tr * 140 + u * 900, 7) + 0.0016 * runny;
        }
        if (up > 0.002) target = Math.min(0.011, target + up * 0.75);
        const cur = F[k];
        if (cur > target) { if (load > 1.15) continue; load += (cur - target) * unit; F[k] = target; } else if (load > 0) {
          const streak = load > 0.07 ? 1 : (smoothNoise(u * 160, 11) < load / 0.07 ? 0.95 : 0.06) ; if (dry > 0.05 && smoothNoise(tr * 48 + u * 90, 31) < dry * 0.5) continue;
          const add = Math.min((target - cur) * streak, load / unit);
          F[k] = cur + add; load -= add * unit;
        }
        if (!tileHere) { if (j < lo) lo = j; if (j > hi) hi = j; }
      }
    }
    this.travel += dist;
    if (hi >= lo) this.upload(lo, hi);
    if (hi2 >= lo2) S.upload(lo2, hi2);
    return Math.max(0, load);
  }

  /** Prerijetka masa polako sjeda: brazde se zaoble i razliju. */
  slump(dt: number) {
    if (this.runny < 0.05) return; this.slumpAt += dt; if (this.slumpAt < 0.2) return; this.slumpAt = 0; const { h, n, blocked } = this, q = 0.16 * this.runny, a = this.e0; a.set(h); let any = false;
    for (let j = 1; j < n - 1; j++) for (let i = 1, k = j * n + 1; i < n - 1; i++, k++) { const v = a[k]; if (v < 1e-5 && a[k - 1] < 0.0012 && a[k + 1] < 0.0012 && a[k - n] < 0.0012 && a[k + n] < 0.0012) continue; let f = 0; for (const o of [k - 1, k + 1, k - n, k + n]) if (!blocked[o] && !blocked[k]) f += a[o] - v; if (f) { h[k] = Math.max(0, v + f * q); any = true; } } if (any) this.upload();
  }

  /** Pun gleter koji stoji na mjestu ostavlja grudu ispod oštrice. Vraća preostalu masu. */
  pile(x: number, z: number, yaw: number, vol: number, load: number): number {
    const tileHere = laidAt(x, z) >= 0, L = tileHere ? this.smear : this.bed, { area, cell, nx, nz, h } = L, c = Math.cos(yaw), s = Math.sin(yaw), max = tileHere ? 0.009 : 0.03, w: [number, number][] = [];
    const i0 = Math.max(0, Math.floor((x - 0.14 - area.x0) / cell)), i1 = Math.min(nx - 1, Math.ceil((x + 0.14 - area.x0) / cell)), j0 = Math.max(0, Math.floor((z - 0.14 - area.z0) / cell)), j1 = Math.min(nz - 1, Math.ceil((z + 0.14 - area.z0) / cell)); let sum = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * nx + i, wx = area.x0 + (i + 0.5) * cell, wz = area.z0 + (j + 0.5) * cell; if (h[k] >= max || (laidAt(wx, wz) >= 0) !== tileHere) continue;
      const dx = wx - x, dz = wz - z, u = (c * dx + s * dz) / 0.12, v = (-s * dx + c * dz) / 0.042, q = 1 - u * u - v * v; if (q <= 0) continue;
      const a = Math.sqrt(q) * (0.65 + 0.7 * smoothNoise(u * 4.3 + 9, 21) * smoothNoise(v * 2.7 + 5, 22) + 0.25 * smoothNoise((u + v) * 17 + 40, 23)); w.push([k, a]); sum += a;
    }
    if (!sum || j1 < j0) return load; const put = Math.min(vol, load), per = put / (sum * cell * cell * 1000); for (const [k, a] of w) h[k] += a * per; L.upload(j0, j1); return load - put;
  }
  /** Debljina ljepila na golom podu. */
  at(x: number, z: number) { const i = Math.floor((x - FIELD.x0) / this.cell), j = Math.floor((z - FIELD.z0) / this.cell); return i < 0 || j < 0 || i >= this.n || j >= this.n || laidAt(x, z) >= 0 ? 0 : this.h[j * this.n + i]; }
  /** Izvađen komad za sobom ostavi udubinu s povučenim rubom. Poluosi `a` i `b` su u tlocrtu, `yaw` je smjer dulje. */
  pluck(x: number, z: number, yaw: number, a: number, b: number) {
    const { n, cell, h } = this, c = Math.cos(yaw), s = Math.sin(yaw), R = Math.max(a, b) + 0.012, i0 = Math.max(0, Math.floor((x - R - FIELD.x0) / cell)), i1 = Math.min(n - 1, Math.ceil((x + R - FIELD.x0) / cell)), j0 = Math.max(0, Math.floor((z - R - FIELD.z0) / cell)), j1 = Math.min(n - 1, Math.ceil((z + R - FIELD.z0) / cell)); if (i1 < i0 || j1 < j0) return;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * n + i; if (h[k] < 0.0006) continue; const wx = FIELD.x0 + (i + 0.5) * cell, wz = FIELD.z0 + (j + 0.5) * cell, dx = wx - x, dz = wz - z, u = Math.abs(c * dx - s * dz) - a, v = Math.abs(s * dx + c * dz) - b, d = Math.max(u, v); if (d < 0) h[k] *= 0.3 + 0.4 * noise2(wx * 260, wz * 260); else if (d < 0.007) h[k] = Math.min(0.012, h[k] * (1 + 0.5 * (1 - d / 0.007) * noise2(wx * 190 + 5, wz * 190))); }
    this.bed.upload(j0, j1);
  }
  /** Najdeblji sloj i razlika između četvrtina ležaja, u metrima. */
  heap(p: TilePose) { const q = this.tops(p); return { top: Math.max(...q), uneven: Math.max(...q) - Math.min(...q) }; }
  /** Popunjenost u krugu oko mjesta udarca. */
  near(p: TilePose, x: number, z: number, r = 0.09) { let v = 0, g = 0; this.eachUnder(p, (k, lx, lz) => { if ((lx - x) ** 2 + (lz - z) ** 2 > r * r) return; const a = Math.max(0.0005, p.y + p.ax * lx + p.az * lz); v += Math.min(this.h[k], a); g += a; }); return g ? v / g : 0; }

  private eachUnder(p: TilePose, fn: (k: number, lx: number, lz: number) => void) {
    const c = Math.cos(p.rot), s = Math.sin(p.rot), { hx, hz } = PIECE, rx = hx * Math.abs(c) + hz * Math.abs(s), rz = hx * Math.abs(s) + hz * Math.abs(c), { n, cell } = this;
    const i0 = Math.max(0, Math.floor((p.x - rx - FIELD.x0) / cell)), i1 = Math.min(n - 1, Math.ceil((p.x + rx - FIELD.x0) / cell));
    const j0 = Math.max(0, Math.floor((p.z - rz - FIELD.z0) / cell)), j1 = Math.min(n - 1, Math.ceil((p.z + rz - FIELD.z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = FIELD.x0 + (i + 0.5) * cell - p.x, dz = FIELD.z0 + (j + 0.5) * cell - p.z;
      const lx = c * dx - s * dz, lz = s * dx + c * dz;
      if (Math.abs(lx) < hx && Math.abs(lz) < hz) fn(j * n + i, lx, lz);
    }
  }

  /** Spuštena pločica legne na vrhove brazdi, u svakoj četvrtini posebno, pa neravan sloj daje nagib. */
  settle(p: TilePose) {
    const q = this.tops(p);
    p.y = Math.max(0.0012, (q[0] + q[1] + q[2] + q[3]) / 4);
    p.ax = (q[1] + q[3] - q[0] - q[2]) / 2 / PIECE.hx * 0.8; p.az = (q[2] + q[3] - q[0] - q[1]) / 2 / PIECE.hz * 0.8;
  }
  /** Visina na kojoj ljepilo ili pod nosi svaki kut pločice. */
  corners(p: TilePose) { return this.tops(p).map(v => Math.max(0.0012, v * 0.92)); }
  private tops(p: TilePose) {
    const tops: number[][] = [[], [], [], []];
    this.eachUnder(p, (k, lx, lz) => tops[(lx > 0 ? 1 : 0) + (lz > 0 ? 2 : 0)].push(this.h[k]));
    return tops.map(a => { a.sort((x, y) => y - x); return a.length ? a[Math.floor(a.length * 0.05)] : 0; });
  }

  info(p: TilePose): BedInfo {
    let vol = 0, gap = 0, contact = 0, c = 0;
    this.eachUnder(p, (k, lx, lz) => {
      const g = Math.max(0.0005, p.y + p.ax * lx + p.az * lz);
      vol += Math.min(this.h[k], g); gap += g; c++; if (g - this.h[k] < 0.0005) contact++;
    });
    return { fill: gap ? vol / gap : 0, contact: c ? contact / c : 0, meanGap: c ? gap / c : 0 };
  }

  /** Spljošti ljepilo ispod pločice i istisni višak u prazne brazde i van na rubove. */
  squeeze(p: TilePose) {
    const { n, h } = this; let { e0, e1 } = this;
    const cap = new Float32Array(n * n).fill(-1);
    e0.fill(0);
    let left = 0;
    this.eachUnder(p, (k, lx, lz) => {
      const g = Math.max(0.0004, p.y + p.ax * lx + p.az * lz); cap[k] = g;
      if (h[k] > g) { e0[k] = h[k] - g; left += e0[k]; h[k] = g; }
    });
    // što je viška više, to deblji rub istisne uz pločicu
    const out = Math.min(0.0125, 0.007 + left * this.cell * this.cell / 0.05); const iters = Math.ceil(0.016 / this.cell);
    for (let it = 0; it < iters && left > 1e-5; it++) {
      e1.fill(0); left = 0;
      for (let j = 1; j < n - 1; j++) for (let i = 1, k = j * n + 1; i < n - 1; i++, k++) {
        let e = e0[k]; if (e === 0) continue;
        const room = (cap[k] >= 0 ? cap[k] : this.blocked[k] ? 0 : out) - h[k];
        if (room > 0) { const a = Math.min(room, cap[k] >= 0 ? e : e * 0.35); h[k] += a; e -= a; }
        if (e < 1e-7) continue;
        const w = e * 0.25; e1[k - 1] += w; e1[k + 1] += w; e1[k - n] += w; e1[k + n] += w; left += e;
      }
      [e0, e1] = [e1, e0];
    }
    // ostatak ravnomjerno u preostale praznine
    if (left > 1e-5) {
      let room = 0; for (let k = 0; k < cap.length; k++) if (cap[k] > h[k]) room += cap[k] - h[k];
      const f = room ? Math.min(1, left / room) : 0;
      for (let k = 0; k < cap.length; k++) if (cap[k] > h[k]) h[k] += (cap[k] - h[k]) * f;
    }
    this.upload();
  }

  /** Dizanje pločice: gdje je masa držala, trga se u čupave niti i dio ode na poleđinu. Vraća debljinu na poleđini, BACK × BACK. */
  lift(p: TilePose, only?: (lx: number, lz: number) => boolean): Float32Array {
    const back = new Float32Array(BACK * BACK);
    this.eachUnder(p, (k, lx, lz) => {
      if (only && !only(lx, lz)) return; const g = Math.max(0.0005, p.y + p.ax * lx + p.az * lz); if (g - this.h[k] > 0.0006) return;
      const s = strands(p.x + lx, p.z + lz), split = 0.52 + 0.3 * noise2(lx * 34 + 60, lz * 34 + 60), left = g * split + s * (0.0009 + g * 0.3);
      back[Math.min(BACK - 1, Math.floor((lz / PIECE.hz / 2 + 0.5) * BACK)) * BACK + Math.min(BACK - 1, Math.floor((lx / PIECE.hx / 2 + 0.5) * BACK))] = Math.min(0.0045, g * (1 - split) * 0.7 + s * 0.0016); this.h[k] = left;
    });
    this.upload(); return back;
  }

  /** Pogled ispod pločice: svijetlo je gdje ljepilo drži, crveno gdje je zrak. Što je brazda punija, to je svjetlija, pa slika odgovara postotku. */
  drawBed(p: TilePose, g: CanvasRenderingContext2D, size: number) {
    const img = g.createImageData(size, size), c = Math.cos(p.rot), s = Math.sin(p.rot);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const lx = ((x + 0.5) / size - 0.5) * TILE.size, lz = ((y + 0.5) / size - 0.5) * TILE.size; if (Math.abs(lx) > PIECE.hx || Math.abs(lz) > PIECE.hz) continue; // odrezani komad je manji
      const i = Math.floor((p.x + c * lx + s * lz - FIELD.x0) / this.cell), j = Math.floor((p.z - s * lx + c * lz - FIELD.z0) / this.cell);
      const gap = p.y + p.ax * lx + p.az * lz, v = i >= 0 && j >= 0 && i < this.n && j < this.n ? this.h[j * this.n + i] : 0;
      const k = Math.min(1, v / Math.max(0.0005, gap)) ** 1.5, q = noise(x, y) * 12, o = (y * size + x) * 4;
      img.data[o] = 128 + 84 * k + q; img.data[o + 1] = 42 + 166 * k + q; img.data[o + 2] = 32 + 164 * k + q; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }
}
