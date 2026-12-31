import * as THREE from 'three';
import { ROOM, SURFACES, SUN_DIR, SUN_E, WINDOW } from './layout.ts';

export const ENV_POS = new THREE.Vector3(1.1, 0.42, 1.0);

/** Odrazi se projiciraju na stvarne zidove, pa prozor u pločici stoji gdje treba. */
export function patchChunks(low = false, flat = false) {
  const C = THREE.ShaderChunk;
  const f = (v: number) => v.toFixed(4);
  C.envmap_physical_pars_fragment = C.envmap_physical_pars_fragment
    .replace('vec3 getIBLRadiance(', /* glsl */`
      vec3 roomProject(vec3 dir){
        vec3 wp=cameraPosition+(vec4(-vViewPosition,0.)*viewMatrix).xyz;
        wp=clamp(wp,vec3(.01),vec3(${f(ROOM.w - 0.01)},${f(ROOM.h - 0.01)},${f(ROOM.d - 0.01)}));
        vec3 inv=1./(dir+vec3(1e-5)); vec3 m=max((vec3(${f(ROOM.w)},${f(ROOM.h)},${f(ROOM.d)})-wp)*inv,-wp*inv);
        return normalize(wp+dir*min(min(m.x,m.y),m.z)-vec3(${f(ENV_POS.x)},${f(ENV_POS.y)},${f(ENV_POS.z)}));
      }
      vec3 getIBLRadiance(`)
    .replace('envMapRotation * reflectVec', 'envMapRotation * roomProject( reflectVec )');
  // Sunce nije točka: sjena je oštra uz predmet, a mekša što dalje pada. Prvo se nađe što zaklanja, pa se prema udaljenosti proširi rub.
  const a0 = C.shadowmap_pars_fragment.lastIndexOf('float getShadow( sampler2D shadowMap'), a1 = C.shadowmap_pars_fragment.indexOf('#endif', C.shadowmap_pars_fragment.indexOf('return mix( 1.0, shadow, shadowIntensity )', a0));
  if (a0 < 0 || a1 < a0) throw new Error('shadowmap_pars_fragment');
  const search = low ? 6 : 9, taps = low ? 12 : 18;
  C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.slice(0, a0) + /* glsl */`
    float sunCmp(sampler2D m,vec2 uv,vec2 size,float z){ vec2 p=uv*size-.5,f=fract(p); ivec2 i=ivec2(floor(p)),hi=ivec2(size)-1;
      vec4 d=vec4(texelFetch(m,clamp(i,ivec2(0),hi),0).r,texelFetch(m,clamp(i+ivec2(1,0),ivec2(0),hi),0).r,texelFetch(m,clamp(i+ivec2(0,1),ivec2(0),hi),0).r,texelFetch(m,clamp(i+ivec2(1,1),ivec2(0),hi),0).r);
      vec4 s=step(vec4(z),d); return mix(mix(s.x,s.y,f.x),mix(s.z,s.w,f.x),f.y); }
    float getShadow(sampler2D shadowMap,vec2 shadowMapSize,float shadowIntensity,float shadowBias,float shadowRadius,vec4 shadowCoord){
      vec3 c=shadowCoord.xyz/shadowCoord.w, dx=dFdx(c), dy=dFdy(c); c.z+=shadowBias;
      float det=dx.x*dy.y-dx.y*dy.x; vec2 g=abs(det)>1e-12?vec2(dy.y*dx.z-dx.y*dy.z,dx.x*dy.z-dy.x*dx.z)/det:vec2(0.); g=clamp(g,-1.2,1.2);
      if(c.x<0.||c.x>1.||c.y<0.||c.y>1.||c.z>1.) return 1.-shadowIntensity; // sunce ulazi samo kroz prozor, a taj snop je cijeli u kadru sjene
      const vec2 M=vec2(${(1 / SHADOW.w).toFixed(5)},${(1 / SHADOW.h).toFixed(5)}); const float Z=${(SHADOW.far - SHADOW.near).toFixed(3)};
      float phi=6.28318*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), sum=0., n=0.;
      for(int i=0;i<${search};i++){ float r=sqrt((float(i)+.5)/${search}.),a=float(i)*2.399963+phi; vec2 o=vec2(cos(a),sin(a))*r*.02*M; float d=textureLod(shadowMap,c.xy+o,0.).r; if(d<c.z+dot(o,g)-.0004){ sum+=d; n+=1.; } }
      if(n<.5) return mix(1.,sunCmp(shadowMap,c.xy,shadowMapSize,c.z),shadowIntensity);
      if(n>${search}.-.5) return 1.-shadowIntensity; // duboko u sjeni nema ruba
      float far=max(0.,(c.z-sum/n)*Z), w=clamp(far*.0115,.0006,.02), s=0.; bool wide=w*M.x*shadowMapSize.x>3.;
      for(int i=0;i<${taps};i++){ float r=sqrt((float(i)+.5)/${taps}.),a=float(i)*2.399963+phi; vec2 o=vec2(cos(a),sin(a))*r*w*M; float z=c.z+min(dot(o,g),0.)-.00006; s+=wide?step(z,textureLod(shadowMap,c.xy+o,0.).r):sunCmp(shadowMap,c.xy+o,shadowMapSize,z); }
      return mix(1.,s/${taps}.,shadowIntensity);
    }
  ` + C.shadowmap_pars_fragment.slice(a1);
  // bez teksture sjena: sunce propušta samo otvor prozora, izračunat formulom
  if (flat) {
    const b0 = C.lights_fragment_begin, b1 = b0.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n directLight.color*=sunIn(cameraPosition+(vec4(-vViewPosition,0.)*viewMatrix).xyz);');
    if (b1 === b0) throw new Error('lights_fragment_begin'); C.lights_fragment_begin = b1; C.lights_pars_begin += SUN_IN;
  }
  // gdje postoji izračunato svjetlo, okolina daje samo odraz
  C.lights_fragment_maps = C.lights_fragment_maps.replace(
    'irradiance += getIBLIrradiance( geometryNormal );',
    '#ifndef USE_LIGHTMAP\n irradiance += getIBLIrradiance( geometryNormal );\n#endif');
}

export async function loadLightmaps(on: (k: number) => void = () => {}): Promise<Record<string, THREE.DataTexture>> {
  const res = await fetch(`${import.meta.env.BASE_URL}light.bin?v=3`);
  if (!res.ok) throw new Error(`light.bin: ${res.status}`);
  const total = SURFACES.reduce((n, q) => n + q.w * q.h * 8, 0), raw = new Uint8Array(total), rd = res.body!.getReader(); let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; if (got + value.length > total) throw new Error('light.bin: veličina'); raw.set(value, got); got += value.length; on(got / total); }
  if (got !== total) throw new Error('light.bin: nepotpuno'); const buf = raw.buffer;
  const out: Record<string, THREE.DataTexture> = {};
  let off = 0;
  for (const s of SURFACES) {
    const n = s.w * s.h * 4;
    const t = new THREE.DataTexture(new Uint16Array(buf, off, n), s.w, s.h, THREE.RGBAFormat, THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    out[s.name] = t; off += n * 2;
  }
  return out;
}

/** Položaj pločice koju držiš: središte x, z, kut i visina donje strane. Baca meku sjenu na okolinu. */
/** Kante, vreća i hrpa: x, z, polumjer dna, visina. Zaklanjaju svjetlo podu ispod i oko sebe. */
export const bucketAO = { value: [new THREE.Vector4(0, 0, 0.1, 0), new THREE.Vector4(0, 0, 0.1, 0), new THREE.Vector4(0, 0, 0.1, 0), new THREE.Vector4(0, 0, 0.1, 0), new THREE.Vector4(0, 0, 0.1, 0), new THREE.Vector4(0, 0, 0.1, 0)] };
export const tileShade = { value: new THREE.Vector4(0, 0, 0, 10) }, tileHalf = { value: new THREE.Vector2(0.2, 0.2) };

/**
 * Materijal na podu prima svjetlo poda prema svom položaju u prostoriji, pa se slaže s okolinom i dok se pomiče.
 * `extra` omogućuje dodatne izmjene shadera.
 */
export function floorLit<T extends THREE.MeshStandardMaterial>(
  mat: T, lightMap: THREE.Texture, opts: { shade?: boolean; key?: string; extra?: (s: THREE.WebGLProgramParametersWithUniforms) => void } = {},
): T {
  mat.lightMap = lightMap;
  mat.onBeforeCompile = s => {
    s.uniforms.uTileShade = tileShade; s.uniforms.uTileHalf = tileHalf; s.uniforms.uBuckets = bucketAO;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vWp=(modelMatrix*vec4(transformed,1.)).xyz; vLightMapUv=vWp.xz/vec2(${ROOM.w.toFixed(4)},${ROOM.d.toFixed(4)});`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWp; uniform vec4 uTileShade; uniform vec2 uTileHalf; uniform vec4 uBuckets[6];
        float bucketShade(){ float a=1.; for(int i=0;i<6;i++){ vec4 b=uBuckets[i]; float l=distance(vWp.xz,b.xy),d=max(l-b.z,0.); float occ=.9*(1.-d/sqrt(d*d+b.w*b.w+1e-5))*mix(1.,asin(min(1.,b.z/max(l,b.z)))*.637,.75); a*=1.-occ*step(.01,b.w); } return a; }
        float tileAO(){ vec2 q=vWp.xz-uTileShade.xy; float c=cos(uTileShade.z),s=sin(uTileShade.z); q=vec2(c*q.x-s*q.y,s*q.x+c*q.y);
          vec2 e=abs(q)-uTileHalf; float d=length(max(e,0.))+min(max(e.x,e.y),0.); float h=max(uTileShade.w-vWp.y,.0004);
          if(uTileShade.w<vWp.y-.004) return 1.;
          return mix(1.,smoothstep(-1.6,1.,d/(h+.004)),1./(1.+h*7.)); }
        ${flatSun.on ? SUN_CAST : ''}`)
      .replace('#include <aomap_fragment>', opts.shade
        ? '#include <aomap_fragment>\n float tAO=tileAO()*bucketShade(); reflectedLight.indirectDiffuse*=tAO; reflectedLight.indirectSpecular*=tAO;' + (flatSun.on ? '\n float tS=tileSun()*bucketSun(); reflectedLight.directDiffuse*=tS; reflectedLight.directSpecular*=tS;' : '')
        : '#include <aomap_fragment>\n float tAO=bucketShade(); reflectedLight.indirectDiffuse*=tAO; reflectedLight.indirectSpecular*=tAO;' + (flatSun.on ? '\n float tS=bucketSun(); reflectedLight.directDiffuse*=tS; reflectedLight.directSpecular*=tS;' : ''));
    opts.extra?.(s);
  };
  mat.customProgramCacheKey = () => `floorLit:${!!opts.shade}:${opts.key ?? ''}`;
  return mat;
}

/** Uključeno na grafici koja ne smije čitati teksturu sjena. Postavlja se prije prvog materijala. */
export const flatSun = { on: false };
const D = `vec3(${SUN_DIR.map(v => v.toFixed(5)).join(',')})`, hole = (q: string) => `(smoothstep(${WINDOW.y0.toFixed(3)}-s,${WINDOW.y0.toFixed(3)}+s,${q}.y)*(1.-smoothstep(${WINDOW.y1.toFixed(3)}-s,${WINDOW.y1.toFixed(3)}+s,${q}.y))*smoothstep(${WINDOW.z0.toFixed(3)}-s,${WINDOW.z0.toFixed(3)}+s,${q}.z)*(1.-smoothstep(${WINDOW.z1.toFixed(3)}-s,${WINDOW.z1.toFixed(3)}+s,${q}.z)))`;
/** Dolazi li sunce kroz prozor do točke p; rub je mekši što je točka dalje od zida. */
const SUN_IN = /* glsl */`
float sunIn(vec3 p){ const vec3 D=${D}; float s=.0015+max(p.x,0.)*.0058,k=1.; vec3 a=p-D*(p.x/D.x),b=p-D*((p.x+${WINDOW.depth.toFixed(3)})/D.x),m=p-D*((p.x-(${WINDOW.frameX.toFixed(3)}))/D.x);
  if(p.x>0.) k*=${hole('a')}; if(p.x>-${WINDOW.depth.toFixed(3)}) k*=${hole('b')};
  if(p.x>.075) k*=smoothstep(-s,s,p.y-D.y*((p.x-.0755)/D.x)-${(WINDOW.y0 + 0.013).toFixed(3)}); // klupčica viri u sobu
  if(p.x>${(WINDOW.frameX + 0.03).toFixed(3)}) k*=smoothstep(-s,s,m.z-${(WINDOW.z0 + 0.045).toFixed(3)})*smoothstep(-s,s,${(WINDOW.z1 - 0.045).toFixed(3)}-m.z)*smoothstep(-s,s,${(WINDOW.y1 - 0.045).toFixed(3)}-m.y)*smoothstep(${(WINDOW.mullion / 2).toFixed(3)}-s,${(WINDOW.mullion / 2).toFixed(3)}+s,abs(m.z-${((WINDOW.z0 + WINDOW.z1) / 2).toFixed(3)})); return k; }
`;
/** Sjena pločice u ruci te kanti i vreće na suncu, bez teksture sjena. */
const SUN_CAST = /* glsl */`
        float tileSun(){ const vec3 S=-${D}; float h=uTileShade.w-vWp.y; if(h<.0006) return 1.; vec2 q=vWp.xz+S.xz*(h/S.y)-uTileShade.xy; float c=cos(uTileShade.z),s=sin(uTileShade.z); q=vec2(c*q.x-s*q.y,s*q.x+c*q.y);
          vec2 e=abs(q)-uTileHalf; float d=length(max(e,0.))+min(max(e.x,e.y),0.),w=.0008+h*.0075; return smoothstep(-w,w,d); }
        float bucketSun(){ const vec3 S=-${D}; float a=1.; for(int i=0;i<6;i++){ vec4 b=uBuckets[i]; float h=b.w-vWp.y; if(b.w<.01||h<.002) continue; vec2 T=S.xz*(h/S.y),r=b.xy-vWp.xz; float t=clamp(dot(r,T)/dot(T,T),0.,1.),w=.002+t*h*.0075; a*=smoothstep(-w,w,length(r-T*t)-b.z*mix(1.,1.22,t)); } return a; }`;

const SHADOW = { w: 1.5, h: 1.7, near: 0.5, far: 6 };
export function makeSun(shadowSize: number): THREE.DirectionalLight {
  const sun = new THREE.DirectionalLight(new THREE.Color(SUN_E[0], SUN_E[1], SUN_E[2]).multiplyScalar(1 / SUN_E[0]), SUN_E[0]);
  const target = new THREE.Vector3(0.95, 0, 0.72);
  sun.target.position.copy(target);
  sun.position.copy(target).addScaledVector(new THREE.Vector3(...SUN_DIR), -4);
  sun.castShadow = !flatSun.on;
  const c = sun.shadow.camera;
  c.left = -SHADOW.w / 2; c.right = SHADOW.w / 2; c.top = SHADOW.h / 2; c.bottom = -SHADOW.h / 2; c.near = SHADOW.near; c.far = SHADOW.far;
  sun.shadow.mapSize.setScalar(shadowSize);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.0012; sun.shadow.radius = 2.2;
  return sun;
}

/** GLSL: je li točka u sunčevom snopu koji prolazi kroz prozor (0..1, meki rub). */
export const BEAM_GLSL = /* glsl */`
float inBeam(vec3 p){
  const vec3 D=vec3(${SUN_DIR.map(v => v.toFixed(5)).join(',')});
  if(p.x<0.) return 0.;
  vec3 a=p-D*(p.x/D.x), b=p-D*((p.x+${WINDOW.depth.toFixed(3)})/D.x), m=p-D*((p.x-(${WINDOW.frameX.toFixed(3)}))/D.x);
  float s=.004+p.x*.006;
  #define IN(q) smoothstep(${WINDOW.y0.toFixed(3)}-s,${WINDOW.y0.toFixed(3)}+s,q.y)*(1.-smoothstep(${WINDOW.y1.toFixed(3)}-s,${WINDOW.y1.toFixed(3)}+s,q.y))*smoothstep(${WINDOW.z0.toFixed(3)}-s,${WINDOW.z0.toFixed(3)}+s,q.z)*(1.-smoothstep(${WINDOW.z1.toFixed(3)}-s,${WINDOW.z1.toFixed(3)}+s,q.z))
  return IN(a)*IN(b)*smoothstep(${(WINDOW.mullion / 2).toFixed(3)}-s,${(WINDOW.mullion / 2).toFixed(3)}+s,abs(m.z-${((WINDOW.z0 + WINDOW.z1) / 2).toFixed(3)}));
}`;
