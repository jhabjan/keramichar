import * as THREE from 'three';
import { PROPS, TILE, laidAt } from './layout.ts';

const B = PROPS.water, LEVEL = 0.17, RINGS = 22, SEG = 56, MAXD = 90, MAXS = 280, FLOOR = TILE.bed + TILE.thick;
interface Drop { p: THREE.Vector3; v: THREE.Vector3; r: number; live: boolean }

/** Kanta s vodom, kapljice i mokri tragovi po podu. */
export class Water {
  readonly bucket = new THREE.Group(); readonly level = LEVEL; readonly inner = B.r * 0.86;
  /** Koliko je voda mutna, 0 do 1. */
  murk = 0.04; fallen = 0;
  onDrip: (where: 'floor' | 'water', r: number) => void = () => {};
  private surf: THREE.Mesh; private pos: THREE.BufferAttribute; private col: THREE.BufferAttribute; private cloud = new Float32Array((RINGS + 1) * SEG); private tmp = new Float32Array((RINGS + 1) * SEG); private waves: { x: number; z: number; a: number; t: number }[] = [];
  private drops: Drop[] = []; private dropMesh: THREE.InstancedMesh; private spotMesh: THREE.InstancedMesh; private look: THREE.InstancedBufferAttribute; private life = new Float32Array(MAXS); private dry = new Float32Array(MAXS); private base = new Float32Array(MAXS); private head = 0;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private s = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0);

  private jets: THREE.InstancedMesh; private jetT = 0;
  /** Mlazovi vode koji padaju u kantu ili na pod: vrh i debljina. */
  readonly streams = Array.from({ length: 5 }, () => ({ x: 0, y: 0, z: 0, r: 0 }));

  constructor(low: boolean) {
    const shell = new THREE.MeshStandardMaterial({ color: 0x33536b, roughness: 0.46, side: THREE.DoubleSide }), prof = [[0, 0.004], [0.76, 0.004], [0.79, 0.012], [0.9, 0.17], [0.94, 0.235], [1, 0.243], [1, B.h], [0.93, B.h], [0.87, 0.17], [0.76, 0.014], [0, 0.012]].map(p => new THREE.Vector2(p[0] * B.r, p[1]));
    this.bucket.add(new THREE.Mesh(new THREE.LatheGeometry(prof, low ? 36 : 64), shell)); const wire = new THREE.Mesh(new THREE.TorusGeometry(B.r * 1.02, 0.002, 8, 50, Math.PI), new THREE.MeshStandardMaterial({ color: 0x9a9a98, metalness: 1, roughness: 0.38 })); wire.rotation.set(1.36, 0, 0); wire.position.y = B.h * 0.92; this.bucket.add(wire);
    for (const o of this.bucket.children) o.castShadow = o.receiveShadow = true; this.bucket.position.set(B.x, 0, B.z); this.bucket.rotation.y = 0.9;
    const g = new THREE.BufferGeometry(), idx: number[] = [], n = (RINGS + 1) * SEG; this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.col = new THREE.BufferAttribute(new Float32Array(n * 4), 4);
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j < SEG; j++) { const r = i / RINGS * this.inner, a = j / SEG * Math.PI * 2; this.pos.setXYZ(i * SEG + j, Math.cos(a) * r, 0, Math.sin(a) * r); if (i < RINGS) { const p = i * SEG + j, q = i * SEG + (j + 1) % SEG; idx.push(p, q, p + SEG, q, q + SEG, p + SEG); } }
    g.setAttribute('position', this.pos); g.setAttribute('color', this.col); g.setIndex(idx); g.computeVertexNormals(); this.surf = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.05, metalness: 0 })); this.surf.position.y = LEVEL; this.surf.receiveShadow = true; this.surf.frustumCulled = false; this.bucket.add(this.surf); this.paint();
    this.dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: 0xb9c2c1, roughness: 0.04, transparent: true, opacity: 0.72 }), MAXD);
    // mlaz se prema dolje stanjuje jer voda ubrzava
    const jg = new THREE.CylinderGeometry(1, 1, 1, 9, 14, true); jg.translate(0, -0.5, 0); const jp = jg.attributes.position; for (let i = 0; i < jp.count; i++) { const y = -jp.getY(i), k = (1 - 0.5 * Math.sqrt(y)) * (1 + 0.16 * Math.sin(y * 23)) * (y < 0.001 ? 1.5 : 1); jp.setXYZ(i, jp.getX(i) * k + 0.35 * Math.sin(y * 9), -y, jp.getZ(i) * k + 0.3 * Math.sin(y * 7 + 1)); } jg.computeVertexNormals();
    this.jets = new THREE.InstancedMesh(jg, new THREE.MeshStandardMaterial({ color: 0x8fa3a8, roughness: 0.02, transparent: true, opacity: 0.42, side: THREE.DoubleSide }), 5); this.jets.frustumCulled = false; this.jets.visible = false;
    const sg = new THREE.PlaneGeometry(2, 2); sg.rotateX(-Math.PI / 2); this.look = new THREE.InstancedBufferAttribute(new Float32Array(MAXS * 2), 2); sg.setAttribute('aLook', this.look);
    const sm = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.07, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    sm.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aLook; varying vec2 vLook,vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook=aLook; vQ=position.xz;');
      // rub kapi je svaki put drugačiji
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLook,vQ;')
        .replace('#include <color_fragment>', `float an=atan(vQ.y,vQ.x),sd=vLook.y*40.; float wob=.13*sin(an*3.+sd)+.09*sin(an*5.-sd*1.7)+.05*sin(an*9.+sd*2.3); float rr=length(vQ)/(.76+wob); float cover=1.-smoothstep(.82,1.,rr); if(cover*vLook.x<.004) discard; diffuseColor.a=cover*vLook.x;`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+(viewMatrix*vec4(vQ.x,0.,vQ.y,0.)).xyz*pow(rr,4.)*.55);')
        .replace('#include <opaque_fragment>', 'diffuseColor.a=max(diffuseColor.a,cover*clamp(dot(outgoingLight,vec3(.33))*1.6,0.,.8)*min(1.,vLook.x*4.));\n#include <opaque_fragment>');
    };
    this.spotMesh = new THREE.InstancedMesh(sg, sm, MAXS); this.spotMesh.renderOrder = 2; this.spotMesh.receiveShadow = true;
    for (const o of [this.dropMesh, this.spotMesh]) { o.frustumCulled = false; const z = this.m.makeScale(0, 0, 0); for (let i = 0; i < o.count; i++) o.setMatrixAt(i, z); }
    for (let i = 0; i < MAXD; i++) this.drops.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: 0, live: false });
  }
  addTo(s: THREE.Object3D) { s.add(this.bucket, this.dropMesh, this.spotMesh, this.jets); }
  over(x: number, z: number) { return Math.hypot(x - B.x, z - B.z) < this.inner; }
  private tilt = new THREE.Vector2(); private tv = new THREE.Vector2();
  /** Ljuljanje od guranja kante; ax i az su ubrzanje, vraća koliko je jako. */
  shake(ax: number, az: number, dt: number) { this.tv.x += -ax * dt * 10; this.tv.y += -az * dt * 10; this.busy = 6; }
  /** Val na površini, u koordinatama prostorije. */
  ripple(x: number, z: number, a: number) { const c = Math.cos(0.9), s = Math.sin(0.9), dx = x - B.x, dz = z - B.z; if (this.waves.length > 10) this.waves.shift(); this.waves.push({ x: c * dx - s * dz, z: s * dx + c * dz, a, t: 0 }); }
  /** Prljavština izađe iz spužve kao oblak koji se zatim razvuče. */
  release(x: number, z: number, amt: number) { const c = Math.cos(0.9), s = Math.sin(0.9), dx = x - B.x, dz = z - B.z, lx = c * dx - s * dz, lz = s * dx + c * dz; for (let k = 0; k < this.cloud.length; k++) { const d = Math.hypot(this.pos.getX(k) - lx, this.pos.getZ(k) - lz); this.cloud[k] = Math.min(1, this.cloud[k] + amt * Math.exp(-((d / 0.05) ** 2)) * (0.45 + 1.1 * Math.random())); } this.murk = Math.min(0.85, this.murk + amt * 0.085); }
  drop(x: number, y: number, z: number, vx = 0, vy = 0, vz = 0, r = 0.0021) { const d = this.drops.find(q => !q.live); if (!d) return; d.live = true; d.p.set(x, y, z); d.v.set(vx, vy, vz); d.r = r; }
  /** Mokra mrlja; `wet` je zacrnjenje, `secs` vrijeme sušenja. */
  spot(x: number, y: number, z: number, r: number, wet: number, secs: number) {
    const i = this.head = (this.head + 1) % MAXS; this.base[i] = wet; this.life[i] = 1; this.dry[i] = secs; const e = 0.75 + Math.random() * 0.5; this.look.setXY(i, wet, Math.random());
    this.m.compose(this.s.set(x, y + 0.0004 + 0.000004 * (i % 50), z).clone(), this.q.setFromAxisAngle(this.up, Math.random() * 6.28), new THREE.Vector3(r * e, 1, r / e)); this.spotMesh.setMatrixAt(i, this.m); this.spotMesh.instanceMatrix.needsUpdate = true;
  }
  clear() { this.life.fill(0); for (const d of this.drops) d.live = false; for (let i = 0; i < MAXS; i++) this.look.setX(i, 0); this.look.needsUpdate = true; this.murk = 0.04; this.cloud.fill(0); this.fallen = 0; this.paint(); }

  private paint() { const c = this.col; for (let k = 0; k < this.cloud.length; k++) { const m = Math.min(1, this.murk + this.cloud[k] * 0.8); c.setXYZW(k, 0.1 + 0.36 * m, 0.14 + 0.31 * m, 0.155 + 0.25 * m, 0.42 + 0.55 * Math.sqrt(m)); } c.needsUpdate = true; }
  private busy = 0;
  update(dt: number, ground: (x: number, z: number) => number) {
    // površina vode: ljulja se kao prigušeno njihalo i preko ruba pljusne
    this.tv.addScaledVector(this.tilt, -140 * dt).multiplyScalar(Math.exp(-dt * 1.5)); this.tilt.addScaledVector(this.tv, dt); const amp = this.tilt.length(); if (amp > 0.6) this.tilt.setLength(0.6); if (amp > 0.0015) this.busy = Math.max(this.busy, 0.5);
    if (amp > 0.33 && Math.random() < dt * 26 * (amp - 0.25)) { const a = Math.atan2(this.tilt.y, this.tilt.x) + (Math.random() - 0.5) * 0.9, k = 0.25 + 0.3 * Math.random(); this.drop(B.x + Math.cos(a) * B.r * 1.05, B.h + 0.01 + this.bucket.position.y, B.z + Math.sin(a) * B.r * 1.05, Math.cos(a) * k, 0.35 + 0.4 * Math.random(), Math.sin(a) * k, 0.002 + 0.0015 * Math.random()); }
    if (this.waves.length) this.busy = 6;
    if (this.busy > 0) {
      this.busy -= dt; for (const w of this.waves) w.t += dt; this.waves = this.waves.filter(w => w.t < 2.4);
      const c9 = Math.cos(0.9), s9 = Math.sin(0.9), tx = c9 * this.tilt.x - s9 * this.tilt.y, tz = s9 * this.tilt.x + c9 * this.tilt.y;
      for (let k = 0; k < this.cloud.length; k++) { let y = 0; const x = this.pos.getX(k), z = this.pos.getZ(k); for (const w of this.waves) { const d = Math.hypot(x - w.x, z - w.z), f = w.t * 0.34 - d; if (f > -0.02) y += w.a * Math.sin(f * 190) * Math.exp(-Math.abs(f) * 16 - w.t * 2.1); } this.pos.setY(k, y + 0.9 * (x * tx + z * tz)); }
      this.pos.needsUpdate = true; this.surf.geometry.computeVertexNormals();
      // mutež se vrti i širi
      const c = this.cloud, t = this.tmp, sh = dt * 2.2, D = Math.min(0.24, dt * 5); for (let i = 0; i <= RINGS; i++) for (let j = 0; j < SEG; j++) { const k = i * SEG + j, back = c[i * SEG + (j + SEG - 1) % SEG], n = (c[Math.max(0, i - 1) * SEG + j] + c[Math.min(RINGS, i + 1) * SEG + j] + back + c[i * SEG + (j + 1) % SEG]) / 4; t[k] = (c[k] + (n - c[k]) * D + (back - c[k]) * Math.min(0.5, sh * (1 - i / RINGS))) * (1 - dt * 0.35); } this.cloud = t; this.tmp = c; this.paint();
    }
    // mlazovi: podrhtavaju, a gdje padnu voda se uzburka
    let any = false; this.jetT += dt; const beat = this.jetT > 0.07; if (beat) this.jetT = 0;
    this.streams.forEach((s, i) => { if (s.r < 0.0004) { this.jets.setMatrixAt(i, this.m.makeScale(0, 0, 0)); return; } any = true; const inB = this.over(s.x, s.z), g = inB ? LEVEL + this.bucket.position.y : Math.max(0, ground(s.x, s.z)), r = s.r * (0.82 + 0.3 * Math.random()); this.jets.setMatrixAt(i, this.m.compose(this.s.set(s.x, s.y, s.z), this.q.setFromAxisAngle(this.up, i * 1.7 + 0.25 * Math.random()), new THREE.Vector3(r, Math.max(0.001, s.y - g), r))); if (beat) { if (inB) { this.ripple(s.x + (Math.random() - 0.5) * 0.01, s.z + (Math.random() - 0.5) * 0.01, 0.0011 + s.r * 0.45); if (Math.random() < 0.5) { const a = Math.random() * 6.28; this.drop(s.x, g + 0.003, s.z, Math.cos(a) * 0.16, 0.3 + 0.35 * Math.random(), Math.sin(a) * 0.16, 0.0009); } } else this.spot(s.x, g, s.z, 0.016 + 0.01 * Math.random(), 0.4, 50); } });
    this.jets.visible = any; this.jets.instanceMatrix.needsUpdate = true;
    // kapljice
    for (let i = 0; i < MAXD; i++) {
      const d = this.drops[i]; if (!d.live) { this.dropMesh.setMatrixAt(i, this.m.makeScale(0, 0, 0)); continue; }
      d.v.y -= 9.81 * dt; const lvl = LEVEL + this.bucket.position.y; d.p.addScaledVector(d.v, dt); const inB = this.over(d.p.x, d.p.z), g = inB ? lvl : ground(d.p.x, d.p.z);
      if (d.p.y <= g) {
        d.live = false; if (inB) { this.ripple(d.p.x, d.p.z, 0.0016 * d.r / 0.002); this.onDrip('water', d.r); } else if (g >= 0) {
          const tile = laidAt(d.p.x, d.p.z) >= 0 || g >= FLOOR, big = d.r > 0.0014; this.spot(d.p.x, g, d.p.z, d.r * (tile ? 3.6 : 4.8) * (0.8 + 0.5 * Math.random()), tile ? 0.2 : 0.46, tile ? 70 : 45); if (big) { this.fallen++; this.onDrip('floor', d.r); for (let k = 0; k < 3; k++) { const a = Math.random() * 6.28, s = 0.12 + 0.3 * Math.random(); this.drop(d.p.x, g + 0.002, d.p.z, Math.cos(a) * s, 0.35 + 0.5 * Math.random(), Math.sin(a) * s, 0.0006 + 0.0006 * Math.random()); } }
        }
        this.dropMesh.setMatrixAt(i, this.m.makeScale(0, 0, 0)); continue;
      }
      const st = 1 + Math.min(1.3, d.v.length() * 0.55); this.m.compose(d.p, this.q.setFromUnitVectors(this.up, this.s.copy(d.v).normalize()), new THREE.Vector3(d.r / Math.sqrt(st), d.r * st, d.r / Math.sqrt(st))); this.dropMesh.setMatrixAt(i, this.m);
    }
    this.dropMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < MAXS; i++) if (this.life[i] > 0) { this.life[i] = Math.max(0, this.life[i] - dt / this.dry[i]); this.look.setX(i, this.base[i] * Math.min(1, this.life[i] * 1.8)); } this.look.needsUpdate = true;
  }
}
