import * as THREE from 'three';
import { PROPS } from './layout.ts';
import type { Tex } from './room.ts';
import { lump } from './sdf.ts';

const P = PROPS.pot, FLOOR = 0.009, RINGS = 18, SEG = 60;
/** Unutarnji polumjer gumene zdjele na visini y. */
const wall = (y: number) => P.r * (0.72 + 0.23 * Math.min(1, Math.max(0, (y - FLOOR) / (P.h - FLOOR))));
/** Visina na kojoj stoji `l` litara. */
const levelOf = (l: number) => { let y = FLOOR, v = 0; while (v < l && y < P.h) { v += Math.PI * wall(y) ** 2 * 0.0005 * 1000; y += 0.0005; } return y; };

/** Crna gumena zdjela sa zamiješanom fugir masom. Gusta je, pa u njoj ostaju tragovi gletera. */
export class Pot {
  readonly group = new THREE.Group(); l = 0; level = FLOOR;
  private d = new Float32Array((RINGS + 1) * SEG); private pos: THREE.BufferAttribute; private geo = new THREE.BufferGeometry();

  constructor(tex: Tex, paste: THREE.Material, low: boolean) {
    const r = P.r, h = P.h, rubber = new THREE.MeshStandardMaterial({ color: 0x18191a, roughness: 0.62, normalMap: tex.rubber.normalMap, normalScale: new THREE.Vector2(0.14, 0.14), side: THREE.DoubleSide });
    const prof = [[0, 0.002], [r * 0.7, 0.002], [r * 0.75, 0.007], [r * 0.985, h * 0.93], [r, h * 0.95], [r, h * 0.985], [r * 0.985, h], [r * 0.95, h], [r * 0.94, h * 0.97], [r * 0.72, FLOOR], [0, FLOOR - 0.001]].map(q => new THREE.Vector2(q[0], q[1]));
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(prof, low ? 44 : 80), rubber); bowl.castShadow = bowl.receiveShadow = true;
    const idx: number[] = []; for (let i = 0; i < RINGS; i++) for (let j = 0; j < SEG; j++) { const a = i * SEG + j, b = i * SEG + (j + 1) % SEG; idx.push(a, b, a + SEG, b, b + SEG, a + SEG); }
    this.pos = new THREE.BufferAttribute(new Float32Array((RINGS + 1) * SEG * 3), 3); this.geo.setAttribute('position', this.pos); this.geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((RINGS + 1) * SEG * 2), 2)); this.geo.setIndex(idx);
    const mass = new THREE.Mesh(this.geo, paste); mass.receiveShadow = true; mass.frustumCulled = false; this.group.add(bowl, mass, this.rim(paste)); this.group.visible = false; this.fill(1.4);
  }
  /** Zasušeni tragovi mase na stijenci. */
  private rim(paste: THREE.Material) {
    const g = new THREE.BufferGeometry(), v: number[] = [], uv: number[] = [], idx: number[] = [], n = 90; for (let j = 0; j <= n; j++) { const a = j / n * Math.PI * 2, q = Math.max(0, lump(Math.cos(a) * 0.15, 0.3, Math.sin(a) * 0.15, 42) + 0.25), y0 = 0.03, y1 = y0 + 0.012 + 0.05 * q; for (const y of [y0, y1]) { const R = wall(y) - 0.0009; v.push(Math.cos(a) * R, y, Math.sin(a) * R); uv.push(a, y * 6); } if (j < n) idx.push(j * 2, j * 2 + 1, j * 2 + 2, j * 2 + 1, j * 2 + 3, j * 2 + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, paste); m.receiveShadow = true; return m;
  }
  fill(l: number) { this.l = l; for (let i = 0; i <= RINGS; i++) for (let j = 0; j < SEG; j++) { const r = i / RINGS, a = j / SEG * Math.PI * 2; this.d[i * SEG + j] = 0.005 * Math.sin(r * 9 - a * 2 + 1) * Math.min(1, r * 3) + 0.004 * lump(Math.cos(a) * r * 0.1, 0, Math.sin(a) * r * 0.1, 60); } this.build(); }
  /** Zahvat ili vraćanje (negativno) `l` litara na točki u prostoriji. */
  take(x: number, z: number, l: number): number {
    const got = Math.min(l, Math.max(0, this.l - 0.02)); if (l > 0 && got <= 0) return 0; const dx = x - this.group.position.x, dz = z - this.group.position.z, S = 0.034, A = got / 1000 / (Math.PI * S * S); this.l -= got; const R = wall(this.level);
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j < SEG; j++) { const r = i / RINGS * R, a = j / SEG * Math.PI * 2, q = (Math.cos(a) * r - dx) ** 2 + (Math.sin(a) * r - dz) ** 2; this.d[i * SEG + j] -= A * (Math.exp(-q / (S * S)) - 0.3 * Math.exp(-((Math.sqrt(q) - S * 1.7) ** 2) / 0.0002)); }
    this.build(); return got;
  }
  private build() {
    const { d, pos } = this; let s = 0, n = 0; for (let i = 0; i <= RINGS; i++) for (let j = 0; j < SEG; j++) { s += d[i * SEG + j] * i; n += i; } const m = s / n; this.level = levelOf(this.l); const dep = FLOOR - this.level, uv = this.geo.attributes.uv as THREE.BufferAttribute;
    let c = 0; for (let j = 0; j < SEG; j++) c += d[j] / SEG; for (let j = 0; j < SEG; j++) d[j] = c;
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j < SEG; j++) { const k = i * SEG + j, a = j / SEG * Math.PI * 2; d[k] = Math.max(dep, Math.min(0.022, d[k] - m)); const y = this.level + d[k], R = wall(y) * i / RINGS; pos.setXYZ(k, Math.cos(a) * R, y + 0.0005, Math.sin(a) * R); uv.setXY(k, Math.cos(a) * R * 5, Math.sin(a) * R * 5); }
    pos.needsUpdate = uv.needsUpdate = true; this.geo.computeVertexNormals();
  }
}
