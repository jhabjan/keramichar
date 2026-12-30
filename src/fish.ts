import * as THREE from 'three';

/** Ljepilo na predmetu: zamazana ploha i nekoliko gruda. Što je `amount` veći, to je više skriveno; u vodi se skida mjestimice. */
export class Mud {
  amount = 0; wet = 0; private a = { value: 0 }; private w = { value: 0 }; private clods: { m: THREE.Mesh; at: number; s: THREE.Vector3 }[] = [];
  /** `low` skuplja ljepilo pri dnu predmeta, kao na zupcima gletera. */
  constructor(root: THREE.Object3D, meshes: THREE.Mesh[], half: [number, number, number], clay: THREE.Material, n = 5, low = 0, mid = 0) {
    const seed = Math.random() * 9, size = Math.min(0.0062, Math.max(...half) * 0.32);
    for (const m of meshes) { const one = (k: THREE.Material) => this.coat(k, seed, low); m.material = Array.isArray(m.material) ? m.material.map(one) : one(m.material); }
    for (let i = 0; i < n; i++) {
      const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, v = new THREE.Vector3(), s = Math.random() * 40;
      for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); v.multiplyScalar(0.78 + 0.16 * Math.sin(v.x * 3.1 + s) * Math.sin(v.y * 2.7 + s * 1.3) + 0.12 * Math.sin(v.z * 5.3 + s * 0.7 + v.x * 4)); p.setXYZ(k, v.x, v.y, v.z); } g.computeVertexNormals();
      const m = new THREE.Mesh(g, clay), r = () => Math.random() * 2 - 1, thin = half.indexOf(Math.min(...half)), q = [r() * half[0] * 0.86, low ? half[1] * (0.05 + 0.5 * Math.random()) : r() * half[1] * 0.8, r() * half[2] * 0.8]; q[thin] = half[thin] * (Math.random() < 0.5 ? -1 : 1);
      m.position.set(q[0], q[1] + (low ? 0 : 0), q[2] + mid); const u = size * (0.6 + 0.7 * Math.random()); const e = [u * (1 + Math.random()), u, u * (1 + 0.6 * Math.random())]; e[thin] = u * 0.55; m.castShadow = true; m.visible = false; root.add(m); this.clods.push({ m, at: 0.3 + 0.6 * i / n, s: new THREE.Vector3(...e) });
    }
  }
  private coat(k: THREE.Material, seed: number, low: number) {
    const q = k.clone(); q.customProgramCacheKey = () => `mud${low > 0 ? 1 : 0}`;
    q.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uMud: this.a, uMudWet: this.w, uMudSeed: { value: seed } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMud;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMud=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vMud; uniform float uMud,uMudWet,uMudSeed;
        float mh(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
        float mn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(mh(i),mh(i+vec3(1,0,0)),f.x),mix(mh(i+vec3(0,1,0)),mh(i+vec3(1,1,0)),f.x),f.y),mix(mix(mh(i+vec3(0,0,1)),mh(i+vec3(1,0,1)),f.x),mix(mh(i+vec3(0,1,1)),mh(i+vec3(1,1,1)),f.x),f.y),f.z); }
        float mudH(vec3 p){ vec3 q=p*${low > 0 ? '95.' : '210.'}+uMudSeed; float n=.62*mn(q)+.27*mn(q*2.3+7.)+.11*mn(q*6.1+3.); ${low > 0 ? 'n-=.55*smoothstep(.022,.1,p.y);' : ''} return n-(1.02-1.12*uMud); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        float mudT=mudH(vMud), mudK=uMud<.004?0.:smoothstep(-.03,.05,mudT);
        { float g=mn(vMud*900.)*.5+mn(vMud*2300.)*.5; vec3 mc=vec3(.335,.32,.295)*(.8+.4*g); diffuseColor.rgb=mix(diffuseColor.rgb,mc*(1.-.35*uMudWet),mudK); diffuseColor.a=mix(diffuseColor.a,1.,mudK); }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(roughnessFactor,.12,uMudWet*.8),mix(.82,.38,uMudWet),mudK);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor*=1.-mudK;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if(mudK>.001){ float bh=.0016*min(mudT,.4); vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx); float dt3=dot(sx,r1); vec3 gr=sign(dt3)*(dFdx(bh)*r1+dFdy(bh)*r2); normal=normalize(abs(dt3)*normal-gr); }`);
    }; return q;
  }
  update() { this.a.value = this.amount; this.w.value = this.wet; for (const c of this.clods) { const k = Math.min(1, Math.max(0, (this.amount - c.at) / 0.22)); c.m.visible = k > 0.02; if (k > 0.02) c.m.scale.copy(c.s).multiplyScalar(Math.cbrt(k)); } }
}

/** Niti ljepila između podignutog komada i podloge: tanje su što su dulje, a zatim puknu. */
export class Strings {
  readonly mesh: THREE.InstancedMesh; private list: { l: THREE.Vector3; w: THREE.Vector3; max: number }[] = []; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private a = new THREE.Vector3(); private d = new THREE.Vector3(); private s = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0);
  private most: number;
  constructor(clay: THREE.Material, most = 22) { this.most = most; this.mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), clay, most); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.castShadow = true; }
  start(o: THREE.Object3D, half: [number, number, number], floor: number) { this.list = []; o.updateMatrixWorld(true); for (let i = 0; i < this.most; i++) { const r = () => Math.random() * 2 - 1, l = new THREE.Vector3(r() * half[0] * 0.9, r() * half[1] * 0.9, r() * half[2] * 0.9), w = l.clone().applyMatrix4(o.matrixWorld); w.y = floor + 0.001; this.list.push({ l, w, max: 0.012 + 0.05 * Math.random() ** 2 }); } this.mesh.visible = true; }
  update(o: THREE.Object3D) {
    if (!this.mesh.visible) return; let live = 0; o.updateMatrixWorld(true);
    for (let i = 0; i < this.most; i++) { const q = this.list[i]; if (q && q.max > 0) { this.a.copy(q.l).applyMatrix4(o.matrixWorld); const L = this.a.distanceTo(q.w); if (L > q.max) q.max = 0; else { live++; const r = 0.0015 * (1 - 0.8 * L / q.max) + 0.00018; this.d.subVectors(this.a, q.w).normalize(); this.mesh.setMatrixAt(i, this.m.compose(this.a.add(q.w).multiplyScalar(0.5), this.q.setFromUnitVectors(this.up, this.d), this.s.set(r, Math.max(L, 1e-4), r))); continue; } } this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0)); }
    this.mesh.instanceMatrix.needsUpdate = true; if (!live) this.mesh.visible = false;
  }
}
