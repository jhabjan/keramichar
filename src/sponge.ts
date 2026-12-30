import * as THREE from 'three';

const W = 48, H = 32, HX = 0.084, HZ = 0.057;
/** Površina spužve: prljavština se skuplja točno tamo gdje je dirala, a upija je svaki put drugačije. */
export class SpongeSkin {
  private grime = new Float32Array(W * H); private touchMap = new Float32Array(W * H); private sum = 0; private pores = new Float32Array(W * H); private px = new Uint8Array(W * H); private tex: THREE.DataTexture;
  private u = { uGrime: { value: null as THREE.Texture | null }, uSeed: { value: new THREE.Vector2() }, uSoak: { value: 0.3 }, uWring: { value: 0 }, uTwist: { value: 0 }, uPress: { value: 0 }, uFull: { value: 0 }, uTint: { value: new THREE.Color(0x6f6b63) } };
  private b = { uChar: { value: 0 }, uHot: { value: 0 } }; /** Koliko je prljavštine masnoća (0 do 1). */ fat = 0;
  /** `rag`: krpa tamni i sjaji manje od spužve, a može i izgorjeti. */
  constructor(mat: THREE.MeshStandardMaterial, rag = false) {
    mat.customProgramCacheKey = () => rag ? 'krpa' : 'spuzva';
    this.tex = new THREE.DataTexture(this.px, W, H, THREE.RedFormat, THREE.UnsignedByteType); this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter; this.u.uGrime.value = this.tex; this.reseed(); this.upload();
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.u, this.b);
      // cijeđenje: spužva se skupi u uže kroz obje šake, uvije se između njih, a krajevi nabreknu
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        uniform float uWring,uTwist,uPress; varying vec3 vSp; vec3 spP,spN;
        void spongeShape(vec3 p,vec3 n){
          vec2 c0=vec2(.026,0.), q=p.yz-c0; q*=vec2(1.-.42*uPress,1.+.06*uPress); vec3 box=vec3(p.x,q+c0); float k=smoothstep(0.,1.,uWring);
          vec2 u=q/vec2(.0268,.0535), d=u*sqrt(max(vec2(0.),1.-.5*u.yx*u.yx)); d=mix(u*.86,d,.62); // malo bridova ostane, pa se uvijanjem vide zavoji
          float s=.066-(p.x*1.16), mid=1.-smoothstep(.0,.056,abs(s-.066)), end=smoothstep(.08,.112,abs(s-.066)), an=atan(d.y,d.x);
          float tw=-uTwist*1.55*smoothstep(-.005,.137,s)-uTwist*.9*(s-.066)*8.*mid, rr=.0212-.0072*mid*uTwist+.0125*end*(1.-.2*uTwist);
          float fold=mid*(.35+uTwist)*(.0034*sin(an*4.+s*95.)+.0016*sin(an*7.-s*160.+1.3))+(1.-mid)*.0011*sin(an*9.+s*210.);
          float cs=cos(tw),sn=sin(tw); mat2 R=mat2(cs,sn,-sn,cs); vec2 rad=length(d)>1e-4?normalize(d):vec2(1.,0.); vec2 w=R*(d*rr+rad*fold*length(d)); vec2 nr=R*normalize(rad+vec2(-rad.y,rad.x)*fold*-220.*.35);
          float kp=max(5.*k,.02), th=kp*s; vec3 nz=vec3(-sin(th),0.,cos(th)), tn=vec3(-cos(th),0.,-sin(th));
          vec3 rope=vec3(-sin(th)/kp,.066,.004-(1.-cos(th))/kp)+vec3(0.,w.x,0.)+nz*w.y; vec3 rn=vec3(0.,nr.x,0.)+nz*nr.y+tn*sign(s-.066)*end*.5*abs(n.x);
          spP=mix(box,rope,k); spN=normalize(mix(n,rn,k*.85)); }`)
        .replace('#include <beginnormal_vertex>', 'spongeShape(position,normal); vec3 objectNormal=spN;\n#ifdef USE_TANGENT\nvec3 objectTangent=vec3(tangent.xyz);\n#endif')
        .replace('#include <begin_vertex>', 'vec3 transformed=spP; vSp=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uGrime; uniform vec2 uSeed; uniform float uSoak,uFull,uChar,uHot; uniform vec3 uTint; varying vec3 vSp; float hotE=0.,wetE=0.;
        float sh(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float sn(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(sh(i),sh(i+vec3(1,0,0)),f.x),mix(sh(i+vec3(0,1,0)),sh(i+vec3(1,1,0)),f.x),f.y),mix(mix(sh(i+vec3(0,0,1)),sh(i+vec3(1,0,1)),f.x),mix(sh(i+vec3(0,1,1)),sh(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 o=vec3(uSeed,uSeed.x)*31.+20.; float g=texture2D(uGrime,vSp.xz/vec2(${(HX * 2).toFixed(4)},${(HZ * 2).toFixed(4)})+.5).r; float n=.6*sn(vSp*70.+o)+.4*sn(vSp*190.+o);
          float up=clamp(vSp.y/.052,0.,1.); float q=sqrt(g); float d=smoothstep(.16,.6,q*1.25+(n-.5)*.9*smoothstep(0.,.25,q)-up*(.62-.55*uFull)); float crust=smoothstep(.55,.95,g+(n-.5)*.5-up*.8);
          diffuseColor.rgb=mix(diffuseColor.rgb,uTint*(.8+.4*n),d*.88); diffuseColor.rgb=mix(diffuseColor.rgb,uTint*1.25,crust*.5); wetE=${rag ? 'clamp(uSoak*(.55+.9*n)+uSoak*uSoak*.45,0.,1.)' : 'uSoak*(.8+.2*n)'}; diffuseColor.rgb*=mix(1.06,${rag ? '.6' : '.52'},wetE);
          if(uChar>.0005){ float e=uChar-length(vSp.xz)-(n-.5)*.03-(sn(vSp*48.+o)-.5)*.034; if(e>.019) discard; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.15,.07,.028),.85*smoothstep(-.03,-.005,e)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.012,.011,.01),smoothstep(-.009,.003,e)); hotE=smoothstep(.006,0.,abs(e-.001))*uHot*(.35+1.3*sn(vSp*210.+o*3.)); } }`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(3.2,.62,.07)*hotE;')
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor=mix(.96,${rag ? '.38' : '.34'},${rag ? 'wetE' : 'uSoak*uSoak'});`);
    };
  }
  /** Novi raspored pora: sljedeće prljanje izgleda drugačije. */
  reseed() {
    const a = Array.from({ length: 7 }, () => [Math.random() * 6.3, Math.random() * 6.3, 2 + Math.random() * 9, Math.random() * 6.3, 0.4 + Math.random()]); this.u.uSeed.value.set(Math.random(), Math.random());
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let v = 0, s = 0; for (const [c, , f, p, w] of a) { v += w * Math.sin((i / W * Math.cos(c) * 1.5 + j / H * Math.sin(c)) * f + p); s += w; } this.pores[j * W + i] = Math.max(0.12, 0.85 + 1.5 * v / s + (Math.random() - 0.5) * 0.7); }
  }
  /** Mjesto na donjoj strani koje je pokupilo masu; u i w idu od -1 do 1. */
  readonly touch = (u: number, w: number, a: number) => { const i = Math.min(W - 1, Math.max(0, Math.floor((u * 0.5 + 0.5) * W))), j = Math.min(H - 1, Math.max(0, Math.floor((w * 0.5 + 0.5) * H))); this.touchMap[j * W + i] += a; this.sum += a; };
  soakUp(d: number) {
    if (this.sum > 0 && d > 0) {
      const k = d * W * H / this.sum, g = this.grime, t = this.touchMap; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const q = j * W + i, l = t[j * W + Math.max(0, i - 1)], r = t[j * W + Math.min(W - 1, i + 1)], a = t[Math.max(0, j - 1) * W + i], b = t[Math.min(H - 1, j + 1) * W + i]; g[q] = Math.min(1, g[q] + (0.4 * t[q] + 0.15 * (l + r + a + b)) * k * this.pores[q]); }
      this.upload();
    }
    t0(this.touchMap); this.sum = 0;
  }
  /** Voda ispere dio prljavštine, neravnomjerno. */
  rinse(k: number) { for (let i = 0; i < W * H; i++) this.grime[i] *= Math.max(0, 1 - k * (0.7 + 0.5 * Math.random())); this.upload(); }
  clear() { this.grime.fill(0); this.fat = 0; this.reseed(); this.upload(); }
  /** Izgorjeli krug (m) i koliko mu rub žari. */
  burn(r: number, hot: number) { this.b.uChar.value = r; this.b.uHot.value = hot; }
  /** Mrlje nasumce po donjoj strani, za `d` prljavštine. */
  blot(d: number, n = 9) { if (d <= 0) return; for (let i = 0; i < n; i++) { const u = Math.random() * 1.5 - 0.75, w = Math.random() * 1.5 - 0.75; for (let k = 0; k < 6; k++) this.touch(u + (Math.random() - 0.5) * 0.24, w + (Math.random() - 0.5) * 0.3, 0.3 + Math.random()); } this.soakUp(d); }
  set wet(v: number) { this.u.uSoak.value = v; } /** 0 = ravna spužva, 1 = skupljena u uže kroz šake */ set wring(v: number) { this.u.uWring.value = v; } get wring() { return this.u.uWring.value; } set twist(v: number) { this.u.uTwist.value = v; } get twist() { return this.u.uTwist.value; } set press(v: number) { this.u.uPress.value = v; }
  set tint(v: 0 | 1) { this.u.uTint.value.setHex(v ? 0x9b968b : 0x6f6b63).lerp(FAT, this.fat); }
  private upload() { let m = 0; for (let i = 0; i < W * H; i++) { m += this.grime[i]; this.px[i] = this.grime[i] * 255; } this.u.uFull.value = m / (W * H); this.tex.needsUpdate = true; }
}
const FAT = new THREE.Color(0x9a7a3c);
const t0 = (a: Float32Array) => { a.fill(0); };
