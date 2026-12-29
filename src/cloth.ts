import * as THREE from 'three';

/** Tkanina: sitne dlačice na rubu hvataju svjetlo, a boja je neravna od pranja i prašine s gradilišta. */
export function cloth<T extends THREE.MeshStandardMaterial>(m: T, key: string): T {
  m.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        float cH(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
        float cN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(cH(i),cH(i+vec2(1,0)),f.x),mix(cH(i+vec2(0,1)),cH(i+vec2(1,1)),f.x),f.y); }
        // nabori: dugi, ukošeni grebeni koji se gube i vraćaju
        float cF(vec2 p){ vec2 q=vec2(p.x*.75+p.y*.42,p.y*2.1-p.x*.5); float w=cN(p*vec2(.7,.55)+3.), a=cN(q+w*1.5), b=cN(q*vec2(1.3,1.9)+11.); a=4.*a*(1.-a); b=4.*b*(1.-b); return a*a*a*smoothstep(.3,.75,w)+.35*b*b*smoothstep(.35,.8,cN(p*.8+20.)); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 q=vMapUv; float h0=cF(q), hx=cF(q+dFdx(q))-h0, hy=cF(q+dFdy(q))-h0; vec3 px=dFdx(-vViewPosition), py=dFdy(-vViewPosition), r1=cross(py,normal), r2=cross(normal,px); float dt=dot(px,r1)*(gl_FrontFacing?1.:-1.); normal=normalize(abs(dt)*normal-sign(dt)*.0065*(hx*r1+hy*r2)); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        { vec2 q=vMapUv*vec2(1.7,2.6); float a=cN(q*.22)*.65+cN(q*.6+7.)*.35; diffuseColor.rgb*=.95+.1*a; }`)
      .replace('#include <opaque_fragment>', `{ float e=1.-abs(dot(normalize(vViewPosition),normal)); outgoingLight+=(reflectedLight.indirectDiffuse*.9+reflectedLight.directDiffuse*.35)*pow(e,3.)*.7; }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `cloth:${key}`; return m;
}
