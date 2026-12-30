import * as THREE from 'three';
import { BEAM_GLSL } from './lighting.ts';

const MAX = 640;
/** Dim cigarete: tanka nit koja se zakovrča i oblak izdaha; zasvijetli kad uđe u snop svjetla. */
export class Smoke {
  readonly points: THREE.Points; private p: { x: THREE.Vector3; v: THREE.Vector3; t: number; life: number; s: number; a: number }[] = []; private pos: THREE.BufferAttribute; private look: THREE.BufferAttribute; private head = 0; readonly scale = { value: 1 }; private live = 0;
  constructor() {
    const g = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(new Float32Array(MAX * 3), 3); this.look = new THREE.BufferAttribute(new Float32Array(MAX * 3), 3); g.setAttribute('position', this.pos); g.setAttribute('aLook', this.look);
    for (let i = 0; i < MAX; i++) this.p.push({ x: new THREE.Vector3(), v: new THREE.Vector3(), t: 9, life: 1, s: 0, a: 0 });
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uS: this.scale }, vertexShader: `attribute vec3 aLook; uniform float uS; varying float vA,vB,vR; ${BEAM_GLSL} void main(){ vec4 m=viewMatrix*vec4(position,1.); vA=aLook.y*smoothstep(.05,.2,-m.z); vR=aLook.z; vB=inBeam(position); gl_Position=projectionMatrix*m; gl_PointSize=clamp(uS*aLook.x/-m.z,0.,900.); }`,
      fragmentShader: `varying float vA,vB,vR; float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.)),f.x),f.y); }
        void main(){ vec2 q=gl_PointCoord-.5; float d=length(q)*2.; float w=n(q*5.+vR*40.)*.65+n(q*11.-vR*17.)*.35; float a=vA*smoothstep(1.,.1,d+.55*(w-.5)); if(a<.002) discard; gl_FragColor=vec4(vec3(.17,.175,.185)+vec3(1.,.88,.7)*1.5*vB,a); }` })); this.points.frustumCulled = false; this.points.renderOrder = 4;
  }
  add(x: THREE.Vector3, v: THREE.Vector3, s: number, a: number, life: number) { const q = this.p[this.head = (this.head + 1) % MAX]; q.x.copy(x); q.v.copy(v); q.t = 0; q.life = life; q.s = s; q.a = a; this.live = 6; }
  update(dt: number, now: number) {
    if (this.live <= 0) { this.points.visible = false; return; } this.live -= dt; this.points.visible = true;
    for (let i = 0; i < MAX; i++) { const q = this.p[i]; if (q.t >= q.life) { this.look.setXYZ(i, 0, 0, 0); continue; } this.live = Math.max(this.live, 0.2); q.t += dt; const k = q.t / q.life, X = q.x; q.v.x += dt * 0.16 * Math.sin(X.y * 17 + now * 0.9 + X.z * 9) * (0.3 + k); q.v.z += dt * 0.14 * Math.cos(X.y * 13 - now * 0.7 + X.x * 8) * (0.3 + k); q.v.y += dt * 0.05; q.v.multiplyScalar(Math.exp(-dt * 0.9)); X.addScaledVector(q.v, dt); this.pos.setXYZ(i, X.x, X.y, X.z); this.look.setXYZ(i, q.s * (1 + 7 * k), q.a * Math.min(1, k * 14) * Math.max(0, 1 - k) ** 1.4, i / MAX); }
    this.pos.needsUpdate = this.look.needsUpdate = true;
  }
}
/** Cigareta: filter u ishodištu, žar na kraju duž osi Y. `left` je preostali dio od 0 do 1. */
export function makeCig() {
  const root = new THREE.Group(), cyl = (r: number, h: number) => { const g = new THREE.CylinderGeometry(r, r, h, 18); g.translate(0, h / 2, 0); return g; }, M = (c: number, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });
  const filter = new THREE.Mesh(cyl(0.0039, 0.021), M(0xc98a4a)), paper = new THREE.Mesh(cyl(0.0038, 1), M(0xe9e6df)), ash = new THREE.Mesh(cyl(0.0036, 1), M(0x77746f)), hot = M(0x3a1206, { emissive: 0xff4a10, emissiveIntensity: 0 }), ember = new THREE.Mesh(cyl(0.00375, 0.0032), hot); paper.position.y = 0.021; root.add(filter, paper, ash, ember); root.traverse(o => { o.castShadow = true; });
  const tip = new THREE.Object3D(); root.add(tip); let left = 1, ashL = 0;
  const lay = () => { const L = 0.008 + 0.05 * left; paper.scale.y = L; ember.position.y = 0.021 + L; ash.visible = ashL > 0.0004; ash.scale.y = Math.max(0.0004, ashL); ash.position.y = ember.position.y + 0.003; tip.position.y = ash.position.y + ashL; }; lay();
  return { root, tip, glow: (v: number) => { hot.emissiveIntensity = v; }, get ash() { return ashL; }, set: (l: number, a: number) => { left = l; ashL = a; lay(); } };
}
/** Upaljač s plamenom; ishodište je u šaci. */
export function makeLighter(color = 0xc4261a) {
  const root = new THREE.Group(), body = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.052, 6, 20), new THREE.MeshPhysicalMaterial({ color, roughness: 0.16, transparent: true, opacity: 0.86 })); body.scale.z = 1.45; root.add(body); const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0072, 0.0076, 0.013, 20), new THREE.MeshStandardMaterial({ color: 0xb8bbbd, metalness: 1, roughness: 0.3 })); cap.scale.z = 1.4; cap.position.y = 0.038; root.add(cap); const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.006, 16), new THREE.MeshStandardMaterial({ color: 0x555555, metalness: 1, roughness: 0.6 })); wheel.rotation.z = Math.PI / 2; wheel.position.set(0, 0.046, 0.005); root.add(wheel);
  root.traverse(o => { o.castShadow = true; }); const g = new THREE.SphereGeometry(1, 16, 20), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = (p.getY(i) + 1) / 2, k = Math.sqrt(Math.max(0, y * (1 - y))) * 2 * (1 - 0.55 * y); const a = Math.atan2(p.getZ(i), p.getX(i)); p.setXYZ(i, Math.cos(a) * k, y, Math.sin(a) * k); }
  const flame = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying float vY; varying vec3 vN,vV; void main(){ vY=position.y; vec4 m=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*vec3(position.x,.15,position.z)); vV=normalize(-m.xyz); gl_Position=projectionMatrix*m; }', fragmentShader: 'varying float vY; varying vec3 vN,vV; void main(){ float f=.4+.6*pow(abs(dot(normalize(vN),vV)),1.4); vec3 c=mix(vec3(.12,.25,1.),mix(vec3(3.4,1.7,.45),vec3(2.6,.7,.08),smoothstep(.45,1.,vY)),smoothstep(.05,.32,vY)); gl_FragColor=vec4(c*f*smoothstep(1.,.8,vY),1.); }' })); flame.position.y = 0.047; flame.visible = false; root.add(flame);
  return { root, set: (h: number, now: number) => { flame.visible = h > 0.02; flame.scale.set(0.0062 * h, 0.036 * h * (1 + 0.09 * Math.sin(now * 31) + 0.06 * Math.sin(now * 47)), 0.0062 * h); } };
}
