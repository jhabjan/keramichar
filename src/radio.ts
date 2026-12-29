import * as THREE from 'three';
import { Debris, crack, rect } from './debris.ts';
import type { P2 } from './debris.ts';
import { PROPS, TILE } from './layout.ts';

const { w: W, h: H, d: D } = PROPS.radio, T = 0.0026, FLOOR = TILE.bed + TILE.thick;
export interface RadioParts { group: THREE.Group; face: THREE.Material; shell: THREE.Material; chrome: THREE.Material; antenna: THREE.Object3D }
/** Radio na podu: svijetli kad svira, pomiče se i puca od slabijih udaraca, a od jakog se raspadne. */
export class Radio {
  broken = 0; private dents = 0; private parts: RadioParts; readonly debris = new Debris(); private home: THREE.Vector3; private rot: number; private scar: THREE.Mesh; private lamp: THREE.MeshBasicMaterial;
  private raw = new THREE.MeshStandardMaterial({ color: 0x7d241b, roughness: 0.62 });
  constructor(parts: RadioParts) {
    this.parts = parts; parts.group.parent?.add(this.debris.group); this.home = parts.group.position.clone(); this.rot = parts.group.rotation.y;
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; g.lineCap = 'round';
    for (let i = 0; i < 9; i++) { let x = 128, y = 128, a = i / 9 * 6.28 + Math.random() * 0.5; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { a += (Math.random() - 0.5) * 0.8; x += Math.cos(a) * 20; y += Math.sin(a) * 20; g.lineTo(x, y); } g.strokeStyle = 'rgba(12,8,6,.9)'; g.lineWidth = 2.6; g.stroke(); g.strokeStyle = 'rgba(240,205,190,.45)'; g.lineWidth = 0.9; g.stroke(); }
    this.scar = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.13), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, roughness: 0.8 })); this.scar.position.set(0.02, 0.012, D / 2 + 0.0014); this.scar.visible = false; parts.group.add(this.scar);
    this.lamp = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const dial = new THREE.Mesh(new THREE.PlaneGeometry(0.0975, 0.031), this.lamp); dial.position.set((770 / 1024 - 0.5) * (W - 0.02), (0.5 - 185 / 600) * (H - 0.016), D / 2 + 0.0011); parts.group.add(dial);
  }
  set lit(v: boolean) { this.lamp.opacity = v ? 0.42 : 0; }
  /** Je li točka na podu ispod radija (s malo ruba za glavu čekića). */
  under(x: number, z: number, pad = 0.02) { if (this.broken) return false; const g = this.parts.group, c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), dx = x - g.position.x, dz = z - g.position.z; return Math.abs(c * dx - s * dz) < W / 2 + pad && Math.abs(s * dx + c * dz) < D / 2 + pad; }
  /** Radio je čvrst, a iza njega je zid: točku na podu izgurni ispred ili sa strane. */
  keepOut(q: THREE.Vector3, mx: number, mz: number) {
    const g = this.parts.group, c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), dx = q.x - g.position.x, dz = q.z - g.position.z; let x = c * dx - s * dz, z = s * dx + c * dz; const ax = W / 2 + mx, az = D / 2 + mz; if (Math.abs(x) >= ax || z >= az) return;
    if (az - z <= ax - Math.abs(x) || z > -az) z = az; else x = Math.sign(x || -1) * ax; q.x = g.position.x + c * x + s * z; q.z = g.position.z - s * x + c * z;
  }
  get top() { return FLOOR + H; }

  /** Udarac čekićem odozgo. Vraća što se dogodilo. */
  hit(power: number, x: number, z: number): 'nudge' | 'dent' | 'smash' {
    const g = this.parts.group; this.dents += power > 0.35 ? power : power * 0.15;
    if (power > 0.72 || this.dents > 1.15) { this.smash(Math.random() * 0.999 + 0.001, power, x, z); return 'smash'; }
    const side = x > g.position.x ? -1 : 1; g.rotation.y += side * power * 0.16 * Math.random(); g.position.x = THREE.MathUtils.clamp(g.position.x + side * power * 0.018, this.home.x - 0.08, this.home.x + 0.08); g.position.z = THREE.MathUtils.clamp(g.position.z + (Math.random() - 0.5) * power * 0.02, this.home.z - 0.03, this.home.z + 0.05);
    if (power <= 0.35) return 'nudge';
    this.scar.visible = true; this.scar.rotation.z = Math.random() * 6; this.scar.scale.setScalar(0.7 + this.dents * 0.5); this.parts.antenna.rotation.set(0.25 + 0.3 * power, 0, 0.5 + 0.7 * power); return 'dent';
  }

  smash(seed: number, power = 0.9, hx = this.parts.group.position.x, hz = this.parts.group.position.z) {
    this.clearWreck(); this.broken = seed; let q = Math.floor(seed * 2147483000) + 1; const rnd = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
    const g = this.parts.group; g.updateMatrixWorld(true); g.visible = false; if (!this.debris.group.parent) (g.parent ?? g).add(this.debris.group);
    const hit = g.worldToLocal(new THREE.Vector3(hx, FLOOR + H, hz)), face: P2 = [hit.x, H / 2];
    const place = (o: THREE.Object3D, p: THREE.Vector3, r: THREE.Euler, kick: number) => {
      o.position.copy(p).applyMatrix4(g.matrixWorld); o.quaternion.setFromEuler(r).premultiply(g.quaternion);
      const away = p.clone().sub(hit).setY(0); if (away.lengthSq() < 1e-6) away.set(rnd() - 0.5, 0, rnd() - 0.5); away.normalize().applyQuaternion(g.quaternion); const sp = (0.35 + 1.1 * rnd()) * (0.5 + power * 0.7) * kick;
      return [away.multiplyScalar(sp).setY((0.2 + 1.3 * rnd()) * kick), new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(26 * kick)] as const;
    };
    const add = (o: THREE.Object3D, p: THREE.Vector3, r: THREE.Euler, hxyz: [number, number, number], kick = 1) => { const [v, w] = place(o, p, r, kick); this.debris.add(o, hxyz, v, w); };
    // ljuska: šest stijenki, svaka se lomi za sebe
    const wall = (w: number, h: number, n: number, at: P2, pos: THREE.Vector3, rot: THREE.Euler, front: boolean) => {
      const m = new THREE.Matrix4().makeRotationFromEuler(rot);
      for (const poly of crack(rect(w, h), n, at, rnd)) {
        let v = new THREE.Vector3(), spin = new THREE.Vector3(); const look = front ? { skin: this.raw, core: this.raw, face: { mat: this.parts.face, w, h } } : { skin: this.parts.shell, core: this.raw };
        const b = this.debris.addPlate(poly, [0, 0], T, look, (o, c) => { const [a, q] = place(o, new THREE.Vector3(c[0], c[1], 0).applyMatrix4(m).add(pos), rot, 1); v = a; spin = q; }, v, spin); b.v.copy(v); b.w.copy(spin);
      }
    };
    const V = THREE.Vector3, E = THREE.Euler, q90 = Math.PI / 2;
    wall(W, H, 8, face, new V(0, 0, D / 2), new E(), true); wall(W, H, 6, [-hit.x, H / 2], new V(0, 0, -D / 2), new E(0, Math.PI, 0), false);
    wall(W, D, 6, [hit.x, 0], new V(0, H / 2, 0), new E(-q90, 0, 0), false); wall(W, D, 2, [0, 0], new V(0, -H / 2, 0), new E(q90, 0, 0), false);
    wall(D, H, 3, [0, H / 2], new V(W / 2, 0, 0), new E(0, q90, 0), false); wall(D, H, 3, [0, H / 2], new V(-W / 2, 0, 0), new E(0, -q90, 0), false);

    // utroba
    const mat = (color: number, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness }), cyl = (a: number, b: number, h: number) => new THREE.CylinderGeometry(a, b, h, 28);
    const sp = new THREE.Group(), paper = mat(0x24211d, 0.95); paper.side = THREE.DoubleSide; sp.add(new THREE.Mesh(new THREE.LatheGeometry([[0.008, -0.012], [0.03, 0.002], [0.042, 0.008], [0.046, 0.006]].map(p => new THREE.Vector2(p[0], p[1])), 40), paper)); const rim = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.0022, 8, 44), this.parts.chrome); rim.rotation.x = q90; rim.position.y = 0.006; const mag = new THREE.Mesh(cyl(0.018, 0.018, 0.013), mat(0x3a3a3c, 0.5, 0.7)); mag.position.y = -0.016; const cap = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 20, 8, 0, 6.3, 0, 1.4), paper); cap.position.y = -0.011; sp.add(rim, mag, cap); add(sp, new V(-0.055, -0.005, 0.015), new E(q90, 0, 0), [0.036, 0.015, 0.036], 0.7);
    const pcb = new THREE.Group(); pcb.add(new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.0016, 0.058), mat(0x8a6a2c, 0.7)));
    for (let i = 0; i < 17; i++) { const kind = rnd(), r = 0.0022 + rnd() * 0.0025, o = new THREE.Mesh(kind < 0.4 ? cyl(r, r, 0.008) : new THREE.BoxGeometry(0.004 + rnd() * 0.007, 0.004, 0.004 + rnd() * 0.004), mat([0x1d3f7a, 0x20201f, 0xb0703a, 0x9a9a98, 0x8c2f22][Math.floor(rnd() * 5)], 0.5)); o.position.set((rnd() - 0.5) * 0.1, 0.004, (rnd() - 0.5) * 0.046); pcb.add(o); }
    [0xb3261e, 0x20201f, 0xd9b21c, 0x2a5fae].forEach((c, i) => { const a = new V(-0.05 + i * 0.006, 0.002, 0.024), pts = [a, a.clone().add(new V(-0.012, 0.012, 0.008)), a.clone().add(new V(-0.03 - rnd() * 0.02, 0.01 * rnd(), 0.012 + rnd() * 0.02)), a.clone().add(new V(-0.045 - rnd() * 0.015, 0, rnd() * 0.03))]; pcb.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.0008, 6), mat(c, 0.5))); });
    add(pcb, new V(0.055, -0.01, 0), new E(q90, 0, 0), [0.057, 0.003, 0.029], 0.6);
    for (let i = 0; i < 4; i++) { const b = new THREE.Group(), body = new THREE.Mesh(cyl(0.0128, 0.0128, 0.034), mat(0x1c1c1e, 0.35)), band = new THREE.Mesh(cyl(0.0129, 0.0129, 0.013), mat(0xb87333, 0.3, 0.8)), nub = new THREE.Mesh(cyl(0.0035, 0.0035, 0.003), this.parts.chrome); band.position.y = 0.0106; nub.position.y = 0.0185; b.add(body, band, nub); add(b, new V(-0.03 + i * 0.03, -H / 2 + 0.02, -0.02), new E(0, 0, q90), [0.0095, 0.018, 0.0095], 0.9); }
    for (let i = 0; i < 3; i++) { const k = new THREE.Group(), body = new THREE.Mesh(cyl(0.0098, 0.0108, 0.011), mat(0x171512, 0.45)), mark = new THREE.Mesh(new THREE.BoxGeometry(0.0012, 0.0006, 0.008), mat(0xe9dcae)); mark.position.set(0, 0.0057, -0.004); k.add(body, mark); add(k, new V(([650, 790, 910][i] / 1024 - 0.5) * W, (0.5 - 460 / 600) * H, D / 2 + 0.005), new E(q90, 0, 0), [0.0085, 0.0058, 0.0085], 1.2); }
    const bent = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V(-0.16, 0, 0), new V(-0.05, 0.002, 0.004), new V(0.03, 0, 0.012), new V(0.07, 0.002, 0.05), new V(0.1, 0, 0.12)]), 40, 0.0019, 8), this.parts.chrome); bent.geometry.translate(0.03, 0, -0.04); add(bent, new V(-0.03, H / 2 + 0.03, -0.02), new E(0.2, 0, 0.4), [0.12, 0.002, 0.07], 0.8);
  }
  /** Pusti komade da padnu do kraja, za učitanu igru. */
  settle() { this.debris.settle(); }
  repair() { this.clearWreck(); this.broken = this.dents = 0; const g = this.parts.group; g.visible = true; g.position.copy(this.home); g.rotation.y = this.rot; this.scar.visible = false; this.parts.antenna.rotation.set(0, 0, 0.5); }
  private clearWreck() { this.debris.clear(); }

  update(dt: number) { this.debris.update(dt); }
}
