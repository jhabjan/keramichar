import * as THREE from 'three';
import { cloth } from './cloth.ts';
import { Arm } from './arm.ts';
import type { Held } from './arm.ts';
import type { Tex } from './room.ts';
import { capsule, lump, meshSdf, smin } from './sdf.ts';
import type { Sdf } from './sdf.ts';
import { withRepeat } from './textures.ts';
import type { Hand } from './tools.ts';

// Odrasla osoba, u metrima: trup od kuka do ramena, natkoljenica, potkoljenica.
const TRUNK = 0.48, THIGH = 0.42, SHIN = 0.42, KNEE = 0.075;
const mix = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));

/** Tijelo igrača: trup se saginje s glavom, desno rame prati ruku, noge kleče ili stoje ovisno o visini. */
export class Body {
  readonly root = new THREE.Group();
  private trunk: THREE.Mesh; private thighs: THREE.Mesh[] = []; private shins: THREE.Object3D[] = []; private pads: THREE.Object3D[] = [];
  /** Kamo lijeva ruka hvata; k = 0 bedro, 1 predmet. */
  readonly grip = { p: new THREE.Vector3(), yaw: 0, k: 0, roll: 0 };
  readonly head: THREE.Mesh; private left: Arm; private held: Held;
  private C = new THREE.Vector3(); private P = new THREE.Vector3(); private X = new THREE.Vector3(); private Y = new THREE.Vector3(); private Z = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private hip = new THREE.Vector3(); private knee = new THREE.Vector3(); private m = new THREE.Matrix4();

  constructor(tex: Tex, hand: Hand, low: boolean) {
    const cell = low ? 0.016 : 0.011, shirt = hand.sleeve;
    const denim = cloth(new THREE.MeshStandardMaterial({ color: 0x54524a, map: withRepeat(tex.knit, 9, 9).map, normalMap: withRepeat(tex.knit, 9, 9).normalMap, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.97 }), 'hlače');
    const rubber = new THREE.MeshStandardMaterial({ color: 0x1b1b1c, roughness: 0.72 }), orange = new THREE.MeshStandardMaterial({ color: 0xc2500f, roughness: 0.8 });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = this.root) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };

    // trup: y = 0 kuk, y = TRUNK linija ramena, -z naprijed
    const girdle = capsule([-0.135, TRUNK - 0.012, 0.005], [0.135, TRUNK - 0.012, 0.005], 0.066), collar = capsule([0, TRUNK, 0.012], [0, TRUNK + 0.05, -0.004], 0.062, 0.057);
    const trunk: Sdf = (x, y, z) => {
      const k = y / TRUNK, wx = k < 0.4 ? mix(0.172, 0.156, k / 0.4) : mix(0.156, 0.172, (k - 0.4) / 0.35), wz = k < 0.4 ? mix(0.12, 0.116, k / 0.4) : mix(0.116, 0.108, (k - 0.4) / 0.5);
      const tube = (Math.hypot(x / wx, z / wz) - 1) * Math.min(wx, wz), d = smin(Math.max(tube, -0.06 - y, y - TRUNK + 0.02), girdle(x, y, z), 0.08);
      return Math.max(smin(d, collar(x, y, z), 0.03), y - TRUNK - 0.035) + 0.0035 * lump(x, y * 0.6, z, 34) + 0.0022 * Math.sin(y * 70 + 3 * Math.sin(x * 14)) * Math.max(0, 1 - Math.abs(y - 0.12) / 0.12);
    };
    this.trunk = add(meshSdf(trunk, [-0.24, -0.09, -0.17], [0.24, TRUNK + 0.07, 0.17], cell), shirt);
    const limb = (len: number, r0: number, r1: number, folds: number) => { const c = capsule([0, 0, 0], [0, len, 0], r0, r1); return meshSdf((x, y, z) => c(x, y, z) + folds * lump(x, y * 0.7, z, 40) + folds * 0.6 * Math.sin(y * 95 + 2.4 * Math.sin(x * 30)) * Math.exp(-(((y - len) / 0.09) ** 2)), [-0.12, -0.11, -0.12], [0.12, len + 0.09, 0.12], cell); };
    const thigh = limb(THIGH, 0.088, 0.063, 0.004), shin = limb(SHIN, 0.06, 0.047, 0.0035);
    const boot = meshSdf((x, y, z) => { const heel = capsule([0, 0, 0], [0, 0.03, 0], 0.045), toe = capsule([0, 0.055, -0.02], [0, 0.06, -0.17], 0.046, 0.04); return smin(heel(x, y, z), toe(x, y, z), 0.03); }, [-0.08, -0.08, -0.24], [0.08, 0.13, 0.08], cell);
    // štitnik za koljena: tvrda kapa i dvije trake
    const cap = meshSdf((x, y, z) => { const q = [Math.abs(x) - 0.042, Math.abs(y) - 0.062, Math.abs(z + 0.055 - 1.6 * (x * x + y * y)) - 0.004]; return Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) - 0.016 + 0.0016 * (Math.sin(y * 260) > 0.2 ? 1 : 0); }, [-0.08, -0.1, -0.09], [0.08, 0.1, 0.02], low ? 0.007 : 0.005);
    for (const s of [0, 1]) {
      this.thighs[s] = add(thigh, denim); const sh = new THREE.Group(); add(shin, denim, sh); const bt = add(boot, rubber, sh); bt.position.y = SHIN + 0.02; this.shins[s] = sh; this.root.add(sh);
      const pd = new THREE.Group(); add(cap, rubber, pd); this.pads[s] = pd;
      for (const [o, y, q] of [[this.thighs[s], THIGH - 0.055, 0.0655], [sh, 0.075, 0.058]] as const) { const st = add(new THREE.TorusGeometry(q, 0.0035, 8, 40), orange, o); st.rotation.x = Math.PI / 2; st.scale.z = 4; st.position.y = y; } this.root.add(pd);
    }
    // glava s kapom baca sjenu, a sama se ne crta jer bi zaklonila pogled
    const skull: Sdf = (x, y, z) => { const e = (cx: number, cy: number, cz: number, a: number, b: number, c: number) => (Math.hypot((x - cx) / a, (y - cy) / b, (z - cz) / c) - 1) * Math.min(a, b, c); let d = smin(e(0, 0.035, 0.012, 0.076, 0.092, 0.097), e(0, -0.05, -0.03, 0.054, 0.066, 0.062), 0.05); d = smin(d, capsule([0, -0.04, 0.03], [0, -0.17, 0.055], 0.054, 0.06)(x, y, z), 0.035); d = Math.min(d, e(0, -0.022, -0.098, 0.013, 0.02, 0.017), e(0.079, -0.012, 0.012, 0.012, 0.03, 0.019), e(-0.079, -0.012, 0.012, 0.012, 0.03, 0.019)); d = Math.min(d, Math.max(e(0, 0.043, 0.012, 0.085, 0.1, 0.106), 0.045 - y)); const br = Math.max((Math.hypot(x / 0.078, (z + 0.085) / 0.088) - 1) * 0.078, Math.abs(y - 0.05 + 0.9 * x * x * 3 + 0.12 * (-z - 0.09)) - 0.004); return Math.min(d, Math.max(br, z + 0.05)); };
    this.head = new THREE.Mesh(meshSdf(skull, [-0.11, -0.2, -0.2], [0.11, 0.16, 0.14], low ? 0.011 : 0.0075), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); this.head.castShadow = true; this.root.add(this.head);
    // lijeva šaka je zrcalna desna, naslonjena na bedro
    this.left = new Arm(shirt); this.root.add(this.left.mesh); const hr = new THREE.Group(), mir = new THREE.Group(), glove = hand.make(); mir.scale.x = -1; mir.add(glove); hr.add(mir); this.root.add(hr);
    this.held = { root: hr, glove, base: glove.quaternion.clone(), range: [-0.5, 0.5], turn: 0 };
  }

  /** Postavi predmet tako da mu os y ide od `p` prema `q`, a -z gleda prema `front`. */
  private along(o: THREE.Object3D, p: THREE.Vector3, q: THREE.Vector3, front: THREE.Vector3) {
    const y = new THREE.Vector3().subVectors(q, p).normalize(), z = front.clone().negate().addScaledVector(y, front.dot(y)); if (z.lengthSq() < 1e-6) z.set(0, 1, 0).addScaledVector(y, -y.y); z.normalize();
    o.position.copy(p); o.quaternion.setFromRotationMatrix(this.m.makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
  }

  /** `eye` oči, `arm` desna ruka nakon izračuna, `fwd` i `right` smjer tijela na podu. */
  update(eye: THREE.Vector3, arm: Arm | null, fwd: THREE.Vector3, right: THREE.Vector3, dt: number, look?: THREE.Quaternion, lean?: THREE.Vector3) {
    const { C, P, X, Y, Z, a, b, hip, knee } = this;
    C.copy(eye).addScaledVector(fwd, -0.075); C.y = Math.max(0.16, eye.y - 0.245);
    const hipY = Math.max(0.2, C.y - 0.45), dy = C.y - hipY; P.copy(C).addScaledVector(fwd, -Math.sqrt(Math.max(0, TRUNK * TRUNK - dy * dy))); P.y = hipY;
    // kad ruka ide daleko, trup se nagne iz kuka i malo ispruži, a koljena ostanu na mjestu
    if (lean) C.addScaledVector(lean, 0.9).sub(P).clampLength(TRUNK * 0.92, TRUNK * 1.14).add(P); this.trunk.scale.y = C.distanceTo(P) / TRUNK;
    Y.subVectors(C, P).normalize(); X.copy(right); if (arm) X.lerp(a.subVectors(arm.shoulder, C).normalize(), 0.6); X.addScaledVector(Y, -X.dot(Y)).normalize(); Z.crossVectors(X, Y);
    if (look) { this.head.quaternion.slerp(look, 1 - Math.exp(-dt * 14)); this.head.position.copy(eye).add(a.set(0, 0.012, 0.088).applyQuaternion(this.head.quaternion)); }
    this.trunk.position.copy(P); this.trunk.quaternion.setFromRotationMatrix(this.m.makeBasis(X, Y, Z));
    // rukav se bez spoja nastavlja u prsa
    if (arm) arm.skin(a.copy(C).addScaledVector(X, 0.062).addScaledVector(Y, -0.014));
    // noge: koljeno je na podu dok klečiš, a diže se s kukovima
    const kneeY = Math.max(KNEE, hipY - THIGH * 0.98), run = Math.sqrt(Math.max(0, THIGH * THIGH - (hipY - kneeY) ** 2)), back = Math.sqrt(Math.max(0, SHIN * SHIN - (kneeY - 0.06) ** 2));
    for (const s of [0, 1]) {
      const e = s ? 1 : -1; hip.copy(P).addScaledVector(right, e * 0.095); knee.copy(P).addScaledVector(right, e * 0.165).addScaledVector(fwd, run); knee.y = kneeY; b.copy(knee).addScaledVector(fwd, -back); b.y = 0.06;
      this.along(this.thighs[s], hip, knee, a.set(0, 1, 0)); this.along(this.shins[s], knee, b, a.set(0, -1, 0));
      this.along(this.pads[s], knee, a.copy(knee).setY(knee.y + 0.1).addScaledVector(fwd, hipY > 0.45 ? 0 : 0.06), fwd);
      if (!s) { const g = this.held.root; g.position.lerpVectors(hip, knee, 0.7); g.position.y += 0.098; const q = this.grip, yw = Math.atan2(-fwd.x, -fwd.z) - 0.25; if (q.k > 0) g.position.lerp(q.p, q.k); g.rotation.set(0.25 * (1 - q.k) + q.roll * q.k, yw + (q.yaw - yw) * q.k, 0, 'YXZ'); this.held.lock = q.roll !== 0; }
    }
    this.left.solve(this.held, a.copy(C).addScaledVector(X, -0.182), b.copy(right).negate(), dt); this.left.skin(a.copy(C).addScaledVector(X, -0.062).addScaledVector(Y, -0.014));
  }
}
