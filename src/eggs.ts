import * as THREE from 'three';
import { list } from './i18n/index.ts';
import { PROPS } from './layout.ts';

export type Egg = 'egg.tag' | 'egg.pipe' | 'egg.gold' | 'egg.duck' | 'egg.mosaic' | 'egg.idle';

/** Sitne skrivene šale. Ni jedna ne mijenja posao ni ocjenu. */
export class Eggs {
  readonly duck = new THREE.Group(); private body = new THREE.Group();
  private at: Partial<Record<Egg, number>> = {}; private hits = { tag: 0, pipe: 0, gold: 0, rinse: 0 }; private hitAt = 0; private rise = 0; private hop = 0; private a = 2.2; private r = 0.06;
  private lines: (raw: string) => void;
  constructor(lines: (raw: string) => void) {
    this.lines = lines;
    const y = new THREE.MeshPhysicalMaterial({ color: 0xffc414, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2 }), o = new THREE.MeshPhysicalMaterial({ color: 0xf0641a, roughness: 0.35, clearcoat: 0.5 }), k = new THREE.MeshPhysicalMaterial({ color: 0x0c0c0d, roughness: 0.08 });
    const ball = (m: THREE.Material, x: number, h: number, z: number, sx: number, sy: number, sz: number, tilt = 0) => { const b = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), m); b.position.set(x, h, z); b.scale.set(sx, sy, sz); b.rotation.x = tilt; b.castShadow = b.receiveShadow = true; this.body.add(b); };
    ball(y, 0, 0.008, 0, 0.0215, 0.0165, 0.028); ball(y, 0, 0.018, 0.024, 0.0095, 0.006, 0.013, 0.75); ball(y, 0, 0.034, -0.0135, 0.0155, 0.015, 0.0152); ball(o, 0, 0.0315, -0.0295, 0.0078, 0.0028, 0.0085, 0.12); ball(o, 0, 0.0288, -0.0275, 0.0062, 0.002, 0.006, -0.12);
    for (const s of [-1, 1]) { ball(k, s * 0.0068, 0.0385, -0.0258, 0.0021, 0.0025, 0.0016); ball(y, s * 0.02, 0.0115, 0.004, 0.005, 0.009, 0.0165, 0.25); }
    this.duck.add(this.body); this.duck.visible = false;
  }
  say(e: Egg) { const l = list(e), i = this.at[e] ?? 0; this.at[e] = i + 1; this.lines(l[i % l.length]); }
  /** Broji uzastopne klikove; vraća pravi li ih je dovoljno. */
  knock(k: 'tag' | 'pipe' | 'gold', need: number, now: number) { if (now - this.hitAt > 2.5) this.hits[k] = 0; this.hitAt = now; if (++this.hits[k] < need) return false; this.hits[k] = 0; return true; }
  /** Treće pranje spužve zaredom probudi nekoga u kanti. */
  rinsed() { if (this.duck.visible || ++this.hits.rinse < 3) return false; this.duck.visible = true; this.rise = 0; this.hop = 1; return true; }
  squeeze() { this.hop = 1; }
  update(dt: number, now: number, level: number, busy: boolean) {
    if (!this.duck.visible) return; this.rise = Math.min(1, this.rise + dt / 0.7); this.hop *= Math.exp(-dt * 5); this.a += dt * (0.12 + 1.6 * this.hop); this.r += ((busy ? PROPS.water.r * 0.68 : 0.055 + 0.018 * Math.sin(now * 0.31)) - this.r) * (1 - Math.exp(-dt * 3));
    const up = 1 - (1 - this.rise) ** 3; this.duck.position.set(Math.cos(this.a) * this.r, level - 0.055 * (1 - up) + 0.0015 * Math.sin(now * 2.1) + 0.03 * Math.sin(Math.PI * Math.min(1, up)) * (1 - this.rise), Math.sin(this.a) * this.r);
    this.duck.rotation.set(0.05 * Math.sin(now * 1.7), -this.a + 0.6 * Math.sin(now * 0.23), 0.06 * Math.sin(now * 1.3)); this.body.scale.set(1 + 0.16 * this.hop, 1 - 0.26 * this.hop, 1 + 0.12 * this.hop);
  }
}
