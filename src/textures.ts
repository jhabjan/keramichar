import * as THREE from 'three';

/** GLSL knjižnica: periodični šum, pa se svaka tekstura ponavlja bez šava. */
const NOISE = /* glsl */`
float gMetal=0.;
uint hu(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; return v.x; }
float hash(vec2 p,float s){ return float(hu(uvec3(ivec3(int(p.x)+4096,int(p.y)+4096,int(s)))))/4294967295.0; }
vec2 hash2(vec2 p,float s){ return vec2(hash(p,s),hash(p,s+71.)); }
float vn(vec2 p,float per,float s){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  #define H(o) hash(mod(i+o,per),s)
  return mix(mix(H(vec2(0,0)),H(vec2(1,0)),f.x),mix(H(vec2(0,1)),H(vec2(1,1)),f.x),f.y); }
float fbm(vec2 uv,float per,int oct,float s){ float a=.5,r=0.,n=0.; for(int i=0;i<oct;i++){ r+=a*vn(uv*per,per,s+float(i)*13.); n+=a; a*=.52; per*=2.; } return r/n; }
float ridge(vec2 uv,float per,int oct,float s){ float a=.5,r=0.,n=0.; for(int i=0;i<oct;i++){ r+=a*(1.-abs(2.*vn(uv*per,per,s+float(i)*13.)-1.)); n+=a; a*=.5; per*=2.; } return r/n; }
/* x: udaljenost do najbliže točke, y: slučajni broj te ćelije */
vec2 worley(vec2 uv,float per,float s){ vec2 p=uv*per,i=floor(p),f=fract(p); float d=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y),c=mod(i+o,per),q=o+hash2(c,s)-f; float l=dot(q,q); if(l<d){d=l;id=hash(c,s+5.);} } return vec2(sqrt(d),id); }
`;

const SURF = {
  concrete: /* glsl */`void surf(vec2 uv,out vec3 c,out float h,out float r){
    float big=fbm(uv,3.,6,1.), mid=fbm(uv,14.,6,2.), fine=fbm(uv,200.,3,3.);
    vec2 wob=vec2(fbm(uv,40.,4,31.),fbm(uv,40.,4,32.))-.5;
    vec2 p1=worley(uv+.012*wob,38.,4.), p2=worley(uv+.008*wob,120.,5.);
    float where=smoothstep(.48,.66,fbm(uv,5.,4,33.));
    float pits=max(smoothstep(.04+.14*p1.y*p1.y,.0,p1.x)*step(.8,p1.y),smoothstep(.16*p2.y,.0,p2.x)*step(.86-.2*where,p2.y));
    float crack=smoothstep(.988,1.,ridge(uv+.05*vec2(fbm(uv,9.,5,8.),fbm(uv,9.,5,9.)),2.,3,6.))*smoothstep(.48,.6,big);
    float dust=smoothstep(.42,.72,fbm(uv+.06*mid,5.,7,11.));
    vec2 w=worley(uv+.03*(vec2(mid,big)-.5),4.,34.); float sweep=.5+.5*sin(w.x*62.+mid*9.);
    float sm=smoothstep(.58,.66,fbm(uv+.02*wob,11.,6,35.))*smoothstep(.5,.62,fbm(uv,3.,3,36.));
    float drop=smoothstep(.645,.66,fbm(uv+.01*wob,46.,3,37.));
    c=mix(vec3(.225,.212,.193),vec3(.37,.35,.318),clamp(big*.75+mid*.7-.22,0.,1.)); c*=.8+.38*fine; c*=.96+.06*sweep;
    c=mix(c,vec3(.47,.45,.415)*(.9+.2*fine),dust*.42); c=mix(c,vec3(.50,.49,.465)*(.8+.3*fine),max(sm*.5,drop*.75)); c*=1.-.62*pits-.65*crack;
    h=.0016*mid+.0006*fine+.00012*sweep-.0022*pits-.002*crack+.0007*drop+.0003*sm; r=.94-.1*(1.-dust)*big; }`,
  plaster: /* glsl */`void surf(vec2 uv,out vec3 c,out float h,out float r){
    float big=fbm(uv,2.,6,21.), mid=fbm(uv,9.,6,22.), fine=fbm(uv,190.,2,23.);
    vec2 w=worley(uv+.05*vec2(mid,big),5.,24.); float arc=sin(w.x*46.+mid*7.)*.5+.5;
    float ridgeL=smoothstep(.93,1.,ridge(uv+.03*mid,5.,3,29.));
    vec2 pit=worley(uv+.01*mid,70.,25.); float pits=smoothstep(.13*pit.y,.0,pit.x)*step(.955,pit.y);
    float damp=smoothstep(.5,.78,fbm(uv,4.,7,28.)), dirt=smoothstep(.55,.8,fbm(uv+.02*mid,14.,5,27.));
    c=mix(vec3(.47,.45,.415),vec3(.64,.62,.585),clamp(big*.8+mid*.5-.12,0.,1.)); c*=.93+.12*fine; c*=1.-.07*arc; c=mix(c,c*vec3(.78,.75,.7),damp*.6); c=mix(c,c*vec3(.7,.68,.64),dirt*.35); c*=1.-.45*pits;
    h=.001*mid+.0003*arc*(1.-big)+.00014*fine+.0008*ridgeL-.0012*pits; r=.92; }`,
  tile: /* glsl */`void surf(vec2 uv,out vec3 c,out float h,out float r){
    vec2 q=uv+.16*(vec2(fbm(uv,3.,6,41.),fbm(uv,3.,6,42.))-.5);
    float cloud=fbm(q,4.,8,43.), c2=fbm(q+.1*cloud,9.,6,49.);
    float vein=pow(ridge(q+.02*c2,3.,2,44.),34.), v2=pow(ridge(q+.03*cloud,7.,2,45.),46.), hair=pow(ridge(q+.015*c2,16.,1,50.),60.)*smoothstep(.45,.65,c2);
    float fine=fbm(uv,240.,2,46.); vec2 sp=worley(uv,190.,47.); float speck=smoothstep(.3,.1,sp.x)*step(.72,sp.y);
    c=mix(vec3(.335,.305,.268),vec3(.60,.565,.51),smoothstep(.28,.72,cloud*.65+c2*.35));
    c=mix(c,vec3(.20,.165,.13),clamp(vein*.75+hair*.4,0.,.8)); c=mix(c,vec3(.74,.71,.66),v2*.6); c*=.94+.12*fine; c*=1.-.2*speck;
    h=.00005*fbm(uv,18.,3,48.)-.00003*vein; r=.17+.14*c2+.07*fine+.08*vein; }`,
  mortar: /* glsl */`void surf(vec2 uv,out vec3 c,out float h,out float r){
    float mid=fbm(uv,12.,5,61.), fine=fbm(uv,110.,3,62.); vec2 g=worley(uv,130.,63.); float grain=smoothstep(.34,.08,g.x)*step(.6,g.y);
    vec2 a=worley(uv+.004*mid,60.,66.); float air=smoothstep(.17*a.y,.05,a.x)*step(.9,a.y);
    c=vec3(.236,.232,.222)*(.78+.3*mid+.2*fine); c*=1.+.3*grain; c*=1.-.5*air;
    h=.0005*mid+.00025*fine+.00024*grain-.0009*air; r=.62+.2*fine; }`,
  steel: /* glsl */`void surf(vec2 uv,out vec3 c,out float h,out float r){
    float s=0.; for(int i=0;i<4;i++) s+=vn(vec2(uv.x*3.,uv.y*(220.+float(i)*210.)),4096.,70.+float(i)); s/=4.;
    float stain=fbm(uv,4.,7,75.), sc=pow(ridge(uv+.03*stain,5.,1,76.),90.), fine=fbm(uv,90.,4,77.);
    float dry=smoothstep(.565,.63,fbm(uv+.03*fine,6.,7,78.)+.06*fine); gMetal=1.-dry;
    c=mix(vec3(.40,.395,.385),vec3(.31,.30,.28),smoothstep(.4,.7,stain))*(.82+.36*s); c=mix(c,vec3(.33,.325,.31)*(.8+.4*fine),dry);
    r=mix(.24+.2*s+.12*smoothstep(.4,.7,stain)+.25*sc,.95,dry); h=.00004*s-.00006*sc+dry*(.0005+.0007*fine); }`,
  wood: /* glsl */`void surf(vec2 uv,out vec3 c,out float h,out float r){
    vec2 q=vec2(uv.x*2.,uv.y*22.); float w=fbm(uv,4.,4,81.); float g=vn(vec2(q.x,q.y+w*7.),4096.,82.), f=vn(vec2(uv.x*14.,uv.y*260.),4096.,83.);
    c=mix(vec3(.40,.235,.11),vec3(.62,.41,.22),g*.75+f*.25); c*=.82+.25*f; c=mix(c,vec3(.45,.43,.4),smoothstep(.6,.8,fbm(uv,6.,5,85.))*.55); r=.5+.25*f; h=.00012*f; }`,
  knit: /* glsl */`void surf(vec2 uv,out vec3 c,out float h,out float r){
    vec2 p=uv*vec2(64.,64.); float row=floor(p.y); vec2 f=fract(vec2(p.x,p.y+abs(fract(p.x)-.5)))-.5; float lp=1.-smoothstep(.1,.5,length(f*vec2(1.15,.95)));
    float d=fbm(uv,7.,6,91.); c=mix(vec3(.62,.60,.55),vec3(.46,.44,.41),smoothstep(.4,.7,d))*(.55+.5*lp); h=.0007*lp; r=.95; }`,
  // majica: isto pletivo, ali čisto; mrlje od prašine su samo na rukavicama
  jersey: /* glsl */`void surf(vec2 uv,out vec3 c,out float h,out float r){
    vec2 p=uv*vec2(80.,80.); vec2 f=fract(vec2(p.x,p.y+abs(fract(p.x)-.5)))-.5; float lp=1.-smoothstep(.1,.5,length(f*vec2(1.15,.95)));
    c=vec3(.57,.555,.52)*(.62+.42*lp)*(.97+.06*fbm(uv,7.,5,91.)); h=.0005*lp; r=.95; }`,
  rubber: /* glsl */`void surf(vec2 uv,out vec3 c,out float h,out float r){
    float w=fbm(uv,26.,4,101.), k=ridge(uv+.01*w,34.,3,102.), d=smoothstep(.42,.68,fbm(uv,5.,6,103.));
    c=mix(vec3(.70,.25,.045),vec3(.50,.47,.43),d*.62)*(.72+.35*k); h=.0007*k+.0002*w; r=.55+.35*d; }`,
  card: /* glsl */`void surf(vec2 uv,out vec3 c,out float h,out float r){
    float f=fbm(uv,90.,3,111.), l=sin(uv.x*6.2831*70.)*.5+.5, d=fbm(uv,4.,5,112.); c=vec3(.44,.31,.19)*(.8+.25*d+.12*f+.03*l); h=.00008*l+.00007*f; r=.88; }`,
} as const;
export type SurfName = keyof typeof SURF;

export interface TexSet { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }

let gpu: THREE.WebGLRenderer | null = null;
export class TextureForge {
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private renderer: THREE.WebGLRenderer;
  constructor(renderer: THREE.WebGLRenderer) { this.renderer = gpu = renderer; this.scene.add(this.quad); }

  private jobs: { rt: THREE.WebGLRenderTarget; nrt: THREE.WebGLRenderTarget; mat: THREE.ShaderMaterial; bump: THREE.ShaderMaterial }[] = [];
  /** Teksture se odmah mogu dati materijalima, a nacrtaju se u `finish`. worldSize = koliko metara pokriva jedna kopija (određuje jačinu reljefa). */
  make(name: SurfName, size: number, worldSize: number): TexSet {
    const opt = { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping } as const;
    const rt = new THREE.WebGLRenderTarget(size, size, { ...opt, count: 3 }), nrt = new THREE.WebGLRenderTarget(size, size, opt), [map, roughnessMap, high] = rt.textures, normalMap = nrt.texture;
    map.colorSpace = THREE.SRGBColorSpace; for (const t of [map, roughnessMap, normalMap]) t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    high.type = THREE.HalfFloatType; high.format = THREE.RedFormat; high.generateMipmaps = false; high.minFilter = high.magFilter = THREE.NearestFilter;
    // kopije iz `withRepeat` dijele GPU objekt, pa on mora postojati odmah
    this.renderer.initRenderTarget(rt); this.renderer.initRenderTarget(nrt);
    const base = { depthTest: false, depthWrite: false, glslVersion: THREE.GLSL3, vertexShader: 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }' };
    const mat = new THREE.ShaderMaterial({ ...base, fragmentShader: /* glsl */`precision highp float; precision highp int; in vec2 vUv; layout(location=0) out vec4 oC; layout(location=1) out vec4 oR; layout(location=2) out vec4 oH; ${NOISE} ${SURF[name]}
        void main(){ vec3 c; float h,r; surf(vUv,c,h,r); oC=vec4(clamp(c,0.,1.),1.); oR=vec4(1.,clamp(r,.04,1.),gMetal,1.); oH=vec4(h*256.,0.,0.,1.); }` });
    // reljef iz visina susjednih točaka, bez ponovnog računanja cijele površine
    const bump = new THREE.ShaderMaterial({ ...base, uniforms: { tH: { value: high } }, fragmentShader: /* glsl */`precision highp float; precision highp int; in vec2 vUv; uniform highp sampler2D tH; layout(location=0) out vec4 oN;
        float at(ivec2 o){ ivec2 n=textureSize(tH,0); return texelFetch(tH,(ivec2(gl_FragCoord.xy)+o)%n,0).r/256.; }
        void main(){ float h=at(ivec2(0)),k=${(size / worldSize).toFixed(4)}; oN=vec4(normalize(vec3((h-at(ivec2(1,0)))*k,(h-at(ivec2(0,1)))*k,1.))*.5+.5,1.); }` });
    this.jobs.push({ rt, nrt, mat, bump }); return { map, normalMap, roughnessMap };
  }
  /** Pokreni prevođenje svih programa odjednom; grafička ih radi u pozadini. */
  compile() {
    const all = new THREE.Scene(); for (const j of this.jobs) all.add(new THREE.Mesh(this.quad.geometry, j.mat), new THREE.Mesh(this.quad.geometry, j.bump));
    this.renderer.setRenderTarget(this.jobs[0].nrt); this.renderer.compile(all, this.cam); this.renderer.setRenderTarget(null);
  }
  async finish(on: (k: number) => Promise<unknown>) {
    const r = this.renderer, gl = r.getContext();
    for (const [i, { rt, nrt, mat, bump }] of this.jobs.entries()) {
      this.quad.material = mat; r.setRenderTarget(rt); r.render(this.scene, this.cam); this.quad.material = bump; r.setRenderTarget(nrt); r.render(this.scene, this.cam); r.setRenderTarget(null); await on((i + 1) / this.jobs.length);
    }
    // visine više ne trebaju, a zauzimaju memoriju
    for (const j of this.jobs) { gl.deleteTexture((r.properties.get(j.rt.textures[2]) as { __webglTexture: WebGLTexture }).__webglTexture); j.mat.dispose(); j.bump.dispose(); } this.jobs.length = 0;
  }
}

/** Čeka da grafička u pozadini prevede sve programe i usput javlja koliko ih je gotovo. */
export async function compiled(r: THREE.WebGLRenderer, on: (k: number) => void) {
  for (;;) { const all = r.info.programs as unknown as { isReady(): boolean }[], n = all.filter(p => p.isReady()).length; on(n / Math.max(1, all.length)); if (n >= all.length) return; await new Promise(f => setTimeout(f, 30)); }
}

/** Isti set tekstura s drugim ponavljanjem ili pomakom (dijeli memoriju na GPU-u). */
export const withRepeat = (t: TexSet, x: number, y = x, ox = 0, oy = 0, rot = 0): TexSet => {
  const c = (q: THREE.Texture) => {
    const n = q.clone();
    // kopija teksture iz render targeta nema svoje podatke, pa joj damo isti GPU objekt
    const props = gpu!.properties, own = props.get(n) as Record<string, unknown>, src = props.get(q) as Record<string, unknown>;
    own.__webglTexture = src.__webglTexture; own.__webglInit = true; n.repeat.set(x, y); n.offset.set(ox, oy); n.rotation = rot; return n;
  };
  return { map: c(t.map), normalMap: c(t.normalMap), roughnessMap: c(t.roughnessMap) };
};

const labels: (() => void)[] = [];
/** Ponovno iscrtaj sve natpise u sceni, npr. nakon promjene jezika. */
export const redrawLabels = () => labels.forEach(f => f());
/** Platno za etikete i rukopis. */
export const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); labels.push(() => { const g = c.getContext('2d')!; g.reset(); draw(g); t.needsUpdate = true; }); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
};
