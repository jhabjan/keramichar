import * as THREE from 'three';
import { PROPS, TILE } from './layout.ts';
import { HAND_FONT } from './room.ts';
import type { Tex } from './room.ts';
import { t } from './i18n/index.ts';
import { canvasTex } from './textures.ts';

interface Fall { m: THREE.Mesh; p0: THREE.Vector3; q0: THREE.Quaternion; p1: THREE.Vector3; q1: THREE.Quaternion; t: number; T: number }
const chip = (n: number, k: number) => { const v = Math.sin(n * 91.7 + k * 217.3) * 43758.5453; return v - Math.floor(v); };

/** Gumena korpa za šutu: krhotine se slažu u nju, velike stoje, a sitne popune dno. */
export class Skip {
  readonly root = new THREE.Group(); private pile = new THREE.Group(); private falls: Fall[] = []; private level = 0; private slots: number[] = []; private lift = 0; private n = 0;
  /** Zveket kad komad padne; `k` je veličina komada. */
  onLand: (k: number) => void = () => {};

  constructor(tex: Tex, low: boolean) {
    const { r: R, h: H } = PROPS.skip, m = new THREE.MeshStandardMaterial({ color: 0xa84a1c, roughness: 0.78, normalMap: tex.rubber.normalMap, normalScale: new THREE.Vector2(0.22, 0.22), side: THREE.DoubleSide });
    m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; float hh(vec3 p){ return fract(sin(dot(p,vec3(41.3,289.1,77.7)))*43758.5); } float nn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z); }').replace('#include <color_fragment>', '#include <color_fragment>\n float q=nn(vO*22.)*.5+nn(vO*61.)*.3+nn(vO*240.)*.2, w=clamp(.16+.3*q+.5*smoothstep(.13,0.,vO.y+.05*q)+.3*smoothstep(.6,.72,nn(vO*31.+7.))*nn(vO*300.),0.,1.); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.335,.3),w*.7);').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,1.,w);'); };
    const g = new THREE.LatheGeometry([[0, 0.003], [R * 0.76, 0.003], [R * 0.79, 0.012], [R * 0.955, H * 0.9], [R * 0.99, H * 0.93], [R, H * 0.965], [R * 0.985, H], [R * 0.945, H], [R * 0.925, H * 0.95], [R * 0.76, 0.014], [0, 0.012]].map(p => new THREE.Vector2(p[0], p[1])), low ? 40 : 72);
    // meka je pa nije sasvim okrugla
    const soften = (o: THREE.BufferGeometry, up = 0) => { const p = o.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = (p.getY(i) + up) / H; p.setX(i, p.getX(i) * (1 + 0.018 * k * Math.cos(a * 2 + 0.6))); p.setZ(i, p.getZ(i) * (1 - 0.018 * k * Math.cos(a * 2 + 0.6))); } o.computeVertexNormals(); return o; }; soften(g); this.root.add(new THREE.Mesh(g, m));
    for (const s of [0, Math.PI]) { const h = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.075, -0.012, 0], [-0.07, 0.03, 0.012], [-0.035, 0.052, 0.02], [0.035, 0.052, 0.02], [0.07, 0.03, 0.012], [0.075, -0.012, 0]].map(v => new THREE.Vector3(...v as [number, number, number]))), 28, 0.0085, 10), m), hold = new THREE.Group(); h.position.set(0, H * 0.985, R * 0.955); hold.rotation.y = s; hold.add(h); this.root.add(hold); }
    const tag = canvasTex(512, 160, q => { q.fillStyle = '#17140f'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = `700 104px ${HAND_FONT}`; q.fillText(t('w.skip'), 256, 84, 480); q.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 900; i++) { q.fillStyle = `rgba(0,0,0,${Math.random() * 0.6})`; q.fillRect(Math.random() * 512, Math.random() * 160, 1 + Math.random() * 4, 1 + Math.random() * 2); } });
    const label = new THREE.Mesh(soften(new THREE.CylinderGeometry(R * 0.9285 + 0.0012, R * 0.864 + 0.0012, 0.1, 32, 2, true, -0.66, 1.32), H * 0.6), new THREE.MeshStandardMaterial({ map: tag, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 })); label.position.y = H * 0.6; this.root.add(label);
    this.root.traverse(o => { o.castShadow = o.receiveShadow = true; }); label.castShadow = false; this.root.add(this.pile);
  }
  /** Glazura izvan poda: bez svjetla poda i sjene kante, jer komad sada stoji u njoj. */
  private dull = new Map<THREE.Material, THREE.Material>();
  private skin(m: THREE.Mesh) {
    if (!Array.isArray(m.material)) return; m.material = m.material.map((q, i) => { if (i) return q; let d = this.dull.get(q); if (!d) { const g = q as THREE.MeshStandardMaterial; d = new THREE.MeshStandardMaterial({ map: g.map, normalMap: g.normalMap, roughness: 0.45, envMapIntensity: 0.6 }); this.dull.set(q, d); } return d; });
  }
  /** Udio popunjenosti. */
  get full() { return Math.min(1, this.pile.children.length / 170 + this.level / 0.3 + this.lift / 0.3); }
  get count() { return this.pile.children.length; }
  clear() { this.pile.clear(); this.falls.length = 0; this.level = this.lift = this.n = 0; this.slots.length = 0; }

  /** Mjesto za komad: velik se zavuče uspravno uz ostale, a sitan legne. */
  private pose(m: THREE.Mesh, p: THREE.Vector3, q: THREE.Quaternion) {
    const n = this.n++, { poly, c, area } = m.userData as { poly: number[][]; c: number[]; area: number }, pts = poly.map(v => [v[0] - c[0], v[1] - c[1]]), far = Math.max(...pts.map(v => Math.hypot(v[0], v[1])));
    if (far < 0.052) {
      const a = chip(n, 1) * 6.283, r = Math.sqrt(chip(n, 2)) * Math.max(0, 0.146 + this.level * 0.1 - far), y = 0.018 + this.level + this.lift * 0.4 + 0.012 * chip(n, 3); this.level = Math.min(0.2, this.level + area * TILE.thick * 1.9 / 0.08); p.set(Math.cos(a) * r, y, Math.sin(a) * r); q.setFromEuler(new THREE.Euler((chip(n, 4) - 0.5) * 0.7, chip(n, 5) * 6.283, (chip(n, 6) - 0.5) * 0.7)); return;
    }
    let hw = 9, hh = 0, phi = 0; for (let i = 0; i < 24; i++) { const f = i * Math.PI / 12, x = Math.max(...pts.map(v => Math.abs(v[0] * Math.cos(f) + v[1] * Math.sin(f)))); if (x < hw - 1e-4) { hw = x; phi = f; hh = Math.max(...pts.map(v => v[1] * Math.cos(f) - v[0] * Math.sin(f))); } }
    const lim = Math.sqrt(Math.max(0, 0.15 ** 2 - hw ** 2)); let d = 0, ok = false; for (let i = 0; i < 24 && !ok; i++) { d = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.0125; if (Math.abs(d) <= lim + 1e-3 && !this.slots.some(s => Math.abs(s - d) < 0.0115)) ok = true; }
    if (!ok) { this.slots.length = 0; this.lift = Math.min(0.12, this.lift + 0.055); d = (chip(n, 7) - 0.5) * lim; } this.slots.push(d);
    const A = 0.7 + this.lift * 9, lean = (chip(n, 8) - 0.5) * 0.12 - d * 0.9; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), A).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2 + lean)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), phi)); p.set(Math.sin(A) * d, 0.016 + hh + this.lift, Math.cos(A) * d);
  }
  /** Komad padne u korpu, ili je već u njoj kad se igra učita. */
  add(m: THREE.Mesh, now = false) {
    const p1 = new THREE.Vector3(), q1 = new THREE.Quaternion(); this.pose(m, p1, q1); this.skin(m); if (now) { this.pile.add(m); m.position.copy(p1); m.quaternion.copy(q1); return; }
    this.root.updateMatrixWorld(true); this.pile.attach(m); this.falls.push({ m, p0: m.position.clone(), q0: m.quaternion.clone(), p1, q1, t: -0.05 * chip(this.n, 9), T: Math.max(0.16, Math.sqrt(2 * Math.max(0.01, m.position.y - p1.y) / 9)) });
  }
  update(dt: number) {
    for (const f of [...this.falls]) {
      f.t += dt; const k = Math.min(1, Math.max(0, f.t) / f.T), s = Math.min(1, k * 1.5); f.m.position.set(f.p0.x + (f.p1.x - f.p0.x) * s, f.p0.y + (f.p1.y - f.p0.y) * k * k, f.p0.z + (f.p1.z - f.p0.z) * s); f.m.quaternion.copy(f.q0).slerp(f.q1, k * k * (3 - 2 * k));
      if (k >= 1) { this.falls.splice(this.falls.indexOf(f), 1); this.onLand(Math.min(1, (f.m.userData.area as number) / 0.02)); }
    }
  }
}
