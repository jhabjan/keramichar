import * as THREE from 'three';
import type { Safe } from './gpu.ts';
import { ROOM } from './layout.ts';
import { BEAM_GLSL } from './lighting.ts';

const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

/** Kamera kao na filmu: prašina u snopu svjetla, dubinska oštrina, odsjaj, krivulja filma, zrno. */
export class Post {
  private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private main: THREE.WebGLRenderTarget; private lens: THREE.WebGLRenderTarget; private mips: THREE.WebGLRenderTarget[] = [];
  private ao: THREE.WebGLRenderTarget; private ao2: THREE.WebGLRenderTarget; private mAo: THREE.ShaderMaterial; private mSoft: THREE.ShaderMaterial; private mLens: THREE.ShaderMaterial; private mDown: THREE.ShaderMaterial; private mUp: THREE.ShaderMaterial; private mFinal: THREE.ShaderMaterial;
  /** Koliko je pogled mutan i dvostruk, od 0 do 1. */
  drunk = 0;
  focus = 1; aperture = 0.006; exposure = 0.78; shaft = 0.02; fade = 0;
  /** Koliko se dižu tamni dijelovi slike i koliko tamne rubovi. */
  lift = 0; vignette = 0.5;
  private r: THREE.WebGLRenderer;
  /** Bez teksture dubine: nema dubinske oštrine ni zatamnjenih kutova, a snop svjetla ide do zida sobe. */
  private flat: boolean;

  constructor(r: THREE.WebGLRenderer, low: boolean, safe: Safe = 0) {
    this.r = r; this.flat = safe > 0; this.scene.add(this.quad); this.quad.frustumCulled = false;
    const opt = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const;
    this.main = new THREE.WebGLRenderTarget(4, 4, { ...opt, samples: safe > 1 ? 0 : low ? 2 : 4 });
    if (!this.flat) this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.lens = new THREE.WebGLRenderTarget(4, 4, { ...opt, depthBuffer: false });
    for (let i = 0; i < 6; i++) this.mips.push(new THREE.WebGLRenderTarget(4, 4, { ...opt, depthBuffer: false }));
    const mk = (fs: string, u: Record<string, THREE.IUniform>, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, ...extra });
    this.ao = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); this.ao2 = this.ao.clone();
    // Svjetlo teže dolazi u kutove i pod predmete: mjeri se koliko okolina svake točke strši iznad nje.
    this.mAo = mk(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tD; uniform vec2 uPx; uniform float uNear,uFar; uniform vec2 uTan;
      float lin(float d){ return uNear*uFar/(uFar-d*(uFar-uNear)); }
      vec3 at(vec2 uv){ float z=lin(texture2D(tD,uv).r); return vec3((uv*2.-1.)*uTan*z,-z); }
      float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
      void main(){ vec3 p=at(vUv); vec3 r=at(vUv+vec2(uPx.x,0.))-p,l=p-at(vUv-vec2(uPx.x,0.)),u=at(vUv+vec2(0.,uPx.y))-p,d=p-at(vUv-vec2(0.,uPx.y));
        vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(d.z)?u:d)); float a0=ign(gl_FragCoord.xy)*6.28318,o=0.,o2=0.;
        for(int i=0;i<TAPS;i++){ float f=(float(i)+.6)/float(TAPS),a=a0+float(i)*2.399963; vec2 q=vec2(cos(a),sin(a)); 
          vec3 v=at(vUv+q*f*.075/(-p.z*uTan)*.5)-p; float m=length(v)+1e-5; o+=max(0.,dot(v,n)/m-.12)*smoothstep(.11,.02,m);
          v=at(vUv+q*f*.016/(-p.z*uTan)*.5)-p; m=length(v)+1e-5; o2+=max(0.,dot(v,n)/m-.16)*smoothstep(.026,.006,m); }
        float A=clamp(1.-1.5*o/float(TAPS)-1.1*o2/float(TAPS),0.,1.); gl_FragColor=vec4(A,min(1.,-p.z*.25),0.,1.); }`,
      { tD: { value: null }, uPx: { value: new THREE.Vector2() }, uNear: { value: 0 }, uFar: { value: 0 }, uTan: { value: new THREE.Vector2() } }, { defines: { TAPS: low ? 7 : 14 } });
    this.mSoft = mk(/* glsl */`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; void main(){ vec2 c=texture2D(tC,vUv).rg; float s=0.,w=0.; for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ vec2 q=texture2D(tC,vUv+vec2(x,y)*uPx).rg; float k=exp(-abs(q.g-c.g)*160.); s+=q.r*k; w+=k; } gl_FragColor=vec4(s/w,c.g,0.,1.); }`, { tC: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.mLens = mk(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tC,tD,tA; uniform vec2 uPx; uniform float uNear,uFar,uFocus,uAp,uShaft,uTime; uniform mat4 uInvP,uCamW; uniform vec3 uCam;
      ${BEAM_GLSL}
      float lin(float d){ return uNear*uFar/(uFar-d*(uFar-uNear)); }
      float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
      float coc(float z){ return clamp(uAp*(z-uFocus)/(z*max(uFocus,.05)),-.02,.02)/uPx.y; }
      // izravno sunce ne ovisi o okolini, pa se svijetli dijelovi manje zatamne; tamniji i obojeni ostaju topli
      vec3 pick(vec2 uv){ vec3 c=texture2D(tC,uv).rgb; float a=texture2D(tA,uv).r, y=dot(c,vec3(.2126,.7152,.0722)); a=mix(a,1.,.6*smoothstep(.25,1.6,y)); return c*pow(vec3(a),vec3(1.,1.06,1.12)); }
      void main(){ float n=ign(gl_FragCoord.xy);
      #ifdef FLAT
        vec3 col=texture2D(tC,vUv).rgb;
      #else
        float z=lin(texture2D(tD,vUv).r), c=abs(coc(z)); vec3 col=pick(vUv); float w=1.;
        float maxR=min(.02/uPx.y,max(c,3.)); 
        int N=c<2.5?TAPS/3:TAPS; for(int i=0;i<N;i++){ float f=(float(i)+.5)/float(N), a=(float(i)+(c<2.5?.37:n))*2.39996; /* sitno zamućenje bez zrna */ float r=sqrt(f)*maxR; vec2 uv=vUv+vec2(cos(a),sin(a))*r*uPx;
          float zz=lin(texture2D(tD,uv).r), cc=abs(coc(zz)); if(zz>z) cc=min(cc,c*1.5); float k=smoothstep(r-1.,r+1.,cc)*smoothstep(.35,1.5,cc); /* ono što je oštro ne razmazuje se u zrno */ col+=min(pick(uv),vec3(14.))*k; w+=k; }
        col/=w;
      #endif
        vec4 v=uInvP*vec4(vUv*2.-1.,1.,1.); vec3 dir=normalize((uCamW*vec4(v.xyz/v.w,0.)).xyz); vec3 fw=normalize((uCamW*vec4(0.,0.,-1.,0.)).xyz);
      #ifdef FLAT
        vec3 inv=1./(dir+vec3(1e-5)), far3=max((vec3(${ROOM.w.toFixed(3)},${ROOM.h.toFixed(3)},${ROOM.d.toFixed(3)})-uCam)*inv,-uCam*inv); float z=min(min(far3.x,far3.y),far3.z)*dot(dir,fw)*.8; // predmeti su bliže od zida
      #endif
        float L=min(z/dot(dir,fw),3.6), s=0.; 
        for(int i=0;i<STEPS;i++){ vec3 p=uCam+dir*L*(float(i)+n)/float(STEPS); float haze=.7+.3*sin(p.x*9.+uTime*.13+2.*sin(p.y*7.-uTime*.1))*sin(p.z*8.+uTime*.09); s+=inBeam(p)*haze; }
        float g=dot(dir,${'normalize(vec3(-1.,1.3,.3))'}); float ph=.55+.9*pow(max(g*.5+.5,0.),3.);
        if(uCam.x+dir.x*z/dot(dir,fw)<-.3) s*=.4; /* oko gleda van, pa prašina u snopu manje smeta */ col+=vec3(1.,.84,.62)*uShaft*10.5*ph*s*L/float(STEPS); col+=vec3(.7,.85,1.)*uShaft*.22*L;
        gl_FragColor=vec4(col,1.); }`, {
      tC: { value: null }, tD: { value: null }, tA: { value: null }, uPx: { value: new THREE.Vector2() }, uNear: { value: 0 }, uFar: { value: 0 }, uFocus: { value: 1 }, uAp: { value: 0 }, uShaft: { value: 0 }, uTime: { value: 0 },
      uInvP: { value: new THREE.Matrix4() }, uCamW: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() },
    }, { defines: { TAPS: low ? 14 : 40, STEPS: low ? 10 : 22, ...(safe ? { FLAT: 1 } : {}) } });
    this.mDown = mk(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; uniform float uFirst; void main(){ vec3 c=vec3(0.); for(int y=0;y<4;y++)for(int x=0;x<4;x++){ vec3 s=texture2D(tC,vUv+(vec2(x,y)-1.5)*uPx).rgb; if(uFirst>.5) s=min(s,vec3(30.)); c+=s; } gl_FragColor=vec4(c/16.,1.); }`, { tC: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.mUp = mk(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; void main(){ vec3 c=vec3(0.); float w=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float k=(x==0?2.:1.)*(y==0?2.:1.); c+=k*texture2D(tC,vUv+vec2(x,y)*uPx).rgb; w+=k; } gl_FragColor=vec4(c/w,.62); }`, { tC: { value: null }, uPx: { value: new THREE.Vector2() } }, { transparent: true, blending: THREE.NormalBlending });
    this.mFinal = mk(/* glsl */`varying vec2 vUv; uniform sampler2D tC,tB; uniform float uExp,uTime,uFade,uAspect,uLift,uVig,uDrunk; uniform vec2 uPx;
      vec3 aces(vec3 v){ v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.432951)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
      float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      void main(){ vec2 d=vUv-.5; vec3 c; vec2 o=d*dot(d,d)*.004; c=vec3(texture2D(tC,vUv+o).r,texture2D(tC,vUv).g,texture2D(tC,vUv-o).b);
        vec3 l=(texture2D(tC,vUv+vec2(uPx.x,0.)).rgb+texture2D(tC,vUv-vec2(uPx.x,0.)).rgb+texture2D(tC,vUv+vec2(0.,uPx.y)).rgb+texture2D(tC,vUv-vec2(0.,uPx.y)).rgb)*.25; c=max(c+clamp(c-l,-.25*c,.25*c)*.55,0.);
        vec3 b=texture2D(tB,vUv).rgb;
        // popio je previše: slika se udvostruči, zamuti i polako valja, najviše uz rubove
        if(uDrunk>.002){ float T=uTime; vec2 w=vUv+uDrunk*vec2(.0045*sin(vUv.y*7.+T*1.1),.006*sin(vUv.x*5.+T*.8)), s=uDrunk*vec2(.011+.011*sin(T*.55),.004*sin(T*.73)); vec3 two=.5*(texture2D(tC,w+s).rgb+texture2D(tC,w-s).rgb), soft=.5*(texture2D(tB,w+s).rgb+texture2D(tB,w-s).rgb); float e=clamp(.42+.24*sin(T*.4)+length(d)*1.1,0.,1.); c=mix(c,mix(two,soft,clamp(e*min(1.,uDrunk*1.5),0.,.88)),min(1.,uDrunk*3.)); }
        c=mix(c,b,.06); c+=vec3(1.,.36,.12)*max(0.,dot(b,vec3(.3333))-.9)*.03; c*=uExp; /* oko se privikne na mrak: tamna okolina se posvijetli, sunce ostaje isto */ float dim=mix(dot(b,vec3(.2126,.7152,.0722))*uExp,dot(c,vec3(.2126,.7152,.0722)),.35); c*=1.+uLift*(exp(-6.*dim)+1.3*exp(-32.*dim)); d.x*=mix(1.,uAspect,.4); c*=1.-uVig*smoothstep(.2,1.08,length(d)*1.25);
        c=aces(c*1.12); float y=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(y),c,1.1); /* hladnije sjene, topla svjetla, nježno podignuta crna */ c=mix(c*vec3(.9,1.01,1.1),c*vec3(1.045,1.,.92),smoothstep(.02,.42,y)); c=c*.988+vec3(.0022,.0032,.0042); c=mix(c,c*c*(3.-2.*c),.12);
        c=mix(12.92*c,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c)); c+=(h(gl_FragCoord.xy+fract(uTime)*619.)-.5)*.026*(1.-.5*y); gl_FragColor=vec4(c*(1.-uFade),1.); }`,
      { tC: { value: null }, tB: { value: null }, uExp: { value: 1 }, uTime: { value: 0 }, uFade: { value: 0 }, uLift: { value: 0 }, uVig: { value: 0.5 }, uDrunk: { value: 0 }, uAspect: { value: 1 }, uPx: { value: new THREE.Vector2() } });
  }
  /** Pripremi programe prije prvog kadra. */
  compile() {
    const off = new THREE.Scene(), on = new THREE.Scene(); for (const m of [...(this.flat ? [] : [this.mAo, this.mSoft]), this.mLens, this.mDown, this.mUp]) off.add(new THREE.Mesh(this.quad.geometry, m)); on.add(new THREE.Mesh(this.quad.geometry, this.mFinal));
    this.r.setRenderTarget(this.lens); this.r.compile(off, this.cam); this.r.setRenderTarget(null); this.r.compile(on, this.cam);
  }
  setSize(w: number, h: number) {
    this.main.setSize(w, h); this.lens.setSize(w, h); for (const t of [this.ao, this.ao2]) t.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1));
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }
  private blit(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, time: number) {
    const { r, main, lens, mips } = this, { width: w, height: h } = main;
    r.setRenderTarget(main); r.render(scene, cam);
    const shadows = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; const clear = r.autoClear;
    if (!this.flat) {
    const A = this.mAo.uniforms, tan = Math.tan(cam.fov * Math.PI / 360); A.tD.value = main.depthTexture; A.uPx.value.set(1 / w, 1 / h); A.uNear.value = cam.near; A.uFar.value = cam.far; A.uTan.value.set(tan * cam.aspect, tan); this.blit(this.mAo, this.ao);
    this.mSoft.uniforms.tC.value = this.ao.texture; this.mSoft.uniforms.uPx.value.set(1 / this.ao.width, 1 / this.ao.height); this.blit(this.mSoft, this.ao2);
    }
    const u = this.mLens.uniforms; u.tA.value = this.ao2.texture;
    u.tC.value = main.texture; u.tD.value = this.flat ? null : main.depthTexture; u.uPx.value.set(1 / w, 1 / h); u.uNear.value = cam.near; u.uFar.value = cam.far; u.uFocus.value = this.focus; u.uAp.value = this.aperture;
    u.uShaft.value = this.shaft; u.uTime.value = time; u.uInvP.value.copy(cam.projectionMatrixInverse); u.uCamW.value.copy(cam.matrixWorld); u.uCam.value.copy(cam.position);
    this.blit(this.mLens, lens);
    let src: THREE.WebGLRenderTarget = lens;
    mips.forEach((m, i) => { this.mDown.uniforms.tC.value = src.texture; this.mDown.uniforms.uPx.value.set(1 / src.width, 1 / src.height); this.mDown.uniforms.uFirst.value = i ? 0 : 1; this.blit(this.mDown, m); src = m; });
    r.autoClear = false;
    for (let i = mips.length - 1; i > 0; i--) { this.mUp.uniforms.tC.value = mips[i].texture; this.mUp.uniforms.uPx.value.set(1 / mips[i].width, 1 / mips[i].height); this.blit(this.mUp, mips[i - 1]); }
    r.autoClear = clear;
    const f = this.mFinal.uniforms; f.tC.value = lens.texture; f.tB.value = mips[0].texture; f.uExp.value = this.exposure; f.uTime.value = time; f.uFade.value = this.fade; f.uLift.value = this.lift; f.uVig.value = this.vignette; f.uDrunk.value = this.drunk; f.uAspect.value = w / h; f.uPx.value.set(1 / w, 1 / h);
    this.blit(this.mFinal, null); r.shadowMap.autoUpdate = shadows;
  }
}
