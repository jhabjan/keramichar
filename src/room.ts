import * as THREE from 'three';
import { RADENSKA } from './logo.ts';
import { drawLord } from './lord.ts';
import type { RadioParts } from './radio.ts';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CELLS, COLS, HALL, LAID, PIECE, PROPS, ROOM, ROWS, SURFACES, TARGET, TILE, WINDOW, cellD, cellW, colOf, rowOf, tileCenter } from './layout.ts';
import { floorLit } from './lighting.ts';
import { list, t } from './i18n/index.ts';
import { lump, meshSdf } from './sdf.ts';
import { drawGraffiti } from './graffiti.ts';
import { canvasTex, withRepeat } from './textures.ts';
import type { SurfName, TexSet } from './textures.ts';

export type Tex = Record<SurfName, TexSet>;
export const HAND_FONT = '"Segoe Print","Bradley Hand","Noteworthy","Comic Sans MS",cursive';

/** Cijela pločica ili komad odrezan po mjeri; uzorak se ne rasteže nego odreže. */
export const tileGeometry = (w = TILE.size, d = TILE.size) => {
  const g = new RoundedBoxGeometry(w, TILE.thick, d, 3, 0.0013);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / TILE.size + 0.5, p.getZ(i) / TILE.size + 0.5);
  return g;
};
export const tileMaterial = (tex: Tex, lm: THREE.Texture, seed: number) => {
  const r = (k: number) => { const s = Math.sin(seed * 91.7 + k * 37.3) * 4375.5; return s - Math.floor(s); };
  const m = new THREE.MeshPhysicalMaterial({ ...withRepeat(tex.tile, 0.45, 0.45, r(1), r(2), Math.floor(r(3) * 4) * Math.PI / 2), specularIntensity: 1, ior: 1.52 });
  return floorLit(m, lm, { shade: false, key: 'tile' });
};

const decal = (w: number, h: number, tex: THREE.Texture, lm?: THREE.Texture) => {
  const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 });
  if (lm) m.lightMap = lm;
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.receiveShadow = true;
  return o;
};
const cyl = (r0: number, r1: number, h: number, seg = 24) => new THREE.CylinderGeometry(r0, r1, h, seg);

export interface Room { group: THREE.Group; crosses: THREE.Object3D; radio: RadioParts; bucket: THREE.Object3D; mortarMat: THREE.MeshStandardMaterial; bottle: { group: THREE.Group; cap: THREE.Object3D; juice: THREE.Object3D }; cigs: THREE.Group; tag: THREE.Object3D; can: THREE.Object3D; pipe: THREE.Object3D; tileMats: THREE.Material[]; tiles: THREE.Mesh[]; /** pokaži položene pločice, križiće i crte za sljedeću */ follow: () => void; /** premjesti hrpu pločica s bocom, odnosno vreću */ moveStack: (x: number, z: number) => void; moveBag: (x: number, z: number) => void }

export function buildRoom(tex: Tex, lm: Record<string, THREE.Texture>, lowEnd: boolean): Room {
  const group = new THREE.Group();
  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0, cast = true) => {
    o.position.set(x, y, z);
    o.traverse(c => { if ((c as THREE.Mesh).isMesh) { c.castShadow = cast; c.receiveShadow = true; } });
    group.add(o); return o;
  };
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);

  // ---- ovojnica prostorije ----
  const wallTex = tex.plaster;
  for (const s of SURFACES) {
    // pod, strop i bočni zidovi nastavljaju se u hodnik, a prednji zid je na njegovu kraju
    const hall = HALL.end / ROOM.d, parts = s.name === 'front' || s.name === 'back' ? [[0, 1, 0, 1]] : s.name === 'floor' || s.name === 'ceiling' ? [[0, 1, 0, 1], [0, 1, 1, hall]] : s.name === 'right' ? [[0, 1, 0, 1], [1, hall, 0, 1]] : (() => {
      const a = WINDOW.z0 / ROOM.d, b = WINDOW.z1 / ROOM.d, c = WINDOW.y0 / ROOM.h, d = WINDOW.y1 / ROOM.h;
      return [[0, a, 0, 1], [b, 1, 0, 1], [a, b, 0, c], [a, b, d, 1], [1, hall, 0, 1]];
    })();
    const pos: number[] = [], uv: number[] = [], uv1: number[] = [], nor: number[] = [], idx: number[] = [];
    const lu = Math.hypot(...s.U), lv = Math.hypot(...s.V);
    const cross = new THREE.Vector3(...s.U).cross(new THREE.Vector3(...s.V)).dot(new THREE.Vector3(...s.n)) > 0;
    for (const [u0, u1, v0, v1] of parts) {
      const o = pos.length / 3;
      for (const [u, v] of [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]) {
        pos.push(...[0, 1, 2].map(k => s.o[k] + s.U[k] * u + s.V[k] * v)); nor.push(...s.n); uv.push(u * lu, v * lv); uv1.push(Math.min(1, u), Math.min(1, v));
      }
      idx.push(...(cross ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map(i => i + o));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2)); g.setIndex(idx);
    let m: THREE.MeshStandardMaterial;
    if (s.name === 'floor') m = floorLit(std({ ...withRepeat(tex.concrete, 1 / 1.5) }), lm.floor, { shade: true, key: 'floor' });
    else {
      m = std({ ...withRepeat(wallTex, 1 / 1.7) }); lm[s.name].channel = 1; m.lightMap = lm[s.name];
      if (s.name === 'back') {
        // hidroizolacijski premaz do visine od 30 cm
        m.onBeforeCompile = sh => {
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp=transformed;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; float memb;')
            .replace('#include <map_fragment>', `#include <map_fragment>
              float brush=texture2D(map,vec2(vWp.x*.42,.31)).r*2.-1.+texture2D(map,vec2(vWp.x*.35,.77)).r-.5;
              memb=1.-smoothstep(-.0025,.0025,vWp.y-.3-.06*brush+.02*(diffuseColor.r-.45)); float layer=texture2D(map,vec2(vWp.y*.9,vWp.x*.11)).r;
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.155,.20)*(.5+1.3*layer),memb*.96);`)
            .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.42,memb);');
        };
      }
    }
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; if (s.name === 'front') mesh.position.z = HALL.end - ROOM.d; group.add(mesh);
  }

  // zidovi koji zaklanjaju sunce i špalete prozora
  const W = WINDOW, reveal = std({ color: 0xbdb8ae, roughness: 0.9 });
  const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
    add(new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), reveal), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const e = 0.002, far = HALL.end + 0.3;
  slab(-W.depth, -e, -0.1, W.y0, -0.3, far); slab(-W.depth, -e, W.y1, ROOM.h + 0.3, -0.3, far);
  slab(-W.depth, -e, W.y0, W.y1, -0.3, W.z0); slab(-W.depth, -e, W.y0, W.y1, W.z1, far);
  slab(-W.depth, ROOM.w, ROOM.h + e, ROOM.h + 0.2, -0.3, far); slab(-W.depth, ROOM.w + 0.2, 0, ROOM.h, HALL.end + e, HALL.end + 0.2);
  const frame = std({ color: 0xd9d8d3, roughness: 0.35 });
  const bar = (y: number, z: number, hy: number, hz: number) => add(new THREE.Mesh(new RoundedBoxGeometry(0.06, hy, hz, 2, 0.005), frame), W.frameX, y, z);
  const my = (W.y0 + W.y1) / 2, mz = (W.z0 + W.z1) / 2, f = 0.045;
  bar(my, mz, W.y1 - W.y0, W.mullion); bar(my, W.z0 + f / 2, W.y1 - W.y0, f); bar(my, W.z1 - f / 2, W.y1 - W.y0, f);
  bar(W.y0 + f / 2, mz, f, W.z1 - W.z0); bar(W.y1 - f / 2, mz, f, W.z1 - W.z0);

  // pogled kroz prozor: susjedova fasada i nebo
  const out = canvasTex(256, 256, g => {
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#a9c8ec'); gr.addColorStop(0.55, '#dbe6ee'); gr.addColorStop(0.6, '#d8c09a'); gr.addColorStop(1, '#b89a74');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256); g.filter = 'blur(3px)';
    g.fillStyle = '#a4553a'; g.beginPath(); g.moveTo(20, 150); g.lineTo(110, 105); g.lineTo(200, 150); g.fill();
    g.fillStyle = '#6d6a60'; for (const x of [55, 95, 135]) g.fillRect(x, 165, 20, 28);
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshBasicMaterial({ map: out, color: new THREE.Color(5, 5, 5) }));
  sky.position.set(-2.6, 1.4, 0.95); sky.rotation.y = Math.PI / 2; group.add(sky);

  // ---- postavljene pločice ----
  const tg = tileGeometry(), tileMats: THREE.Material[] = [], tiles: THREE.Mesh[] = [], looks = Array.from({ length: 13 }, (_, i) => tileMaterial(tex, lm.floor, i + 1));
  for (let i = 0; i < CELLS; i++) {
    const c = colOf(i), r = rowOf(i), m = looks[i % 13]; tileMats.push(m);
    const q = new THREE.Mesh(c < COLS - 1 && r < ROWS - 1 ? tg : tileGeometry(cellW(c), cellD(r)), m), [x, z] = tileCenter(c, r);
    q.rotation.set((i % 3 - 1) * 0.0004, 0, (i % 2 - 0.5) * 0.0005);
    tiles.push(q); add(q, x, TILE.bed + TILE.thick / 2, z);
  }
  // križići
  const crosses = new THREE.Group(); group.add(crosses);
  const cm = std({ color: 0xe8e6df, roughness: 0.45 });
  const crossGeo = [new THREE.BoxGeometry(0.026, 0.0095, 0.0026), new THREE.BoxGeometry(0.0026, 0.0095, 0.026)];
  const pitch = TILE.size + TILE.joint, ox = 0.008 + TILE.size + TILE.joint / 2;
  for (let j = 0; j < ROWS - 1; j++) for (let i = 0; i < COLS - 1; i++) {
    const cg = new THREE.Group(); crossGeo.forEach(g => { const q = new THREE.Mesh(g, cm); q.castShadow = q.receiveShadow = true; cg.add(q); });
    cg.position.set(ox + i * pitch, 0.0102, ox + j * pitch); crosses.add(cg);
  }

  // plava linija od špage i sitni otpad
  const chalk = (len: number) => decal(len, 0.012, canvasTex(1024, 16, g => {
    for (let i = 0; i < 5200; i++) { g.fillStyle = `rgba(28,62,150,${Math.random() * 0.5})`; const y = 8 + (Math.random() + Math.random() + Math.random() - 1.5) * 5; g.fillRect(Math.random() * 1024, y, 2 + Math.random() * 5, 1); }
  }));
  const l1 = chalk(1.6); l1.material = floorLit(l1.material as THREE.MeshStandardMaterial, lm.floor, { key: 'chalk' }); l1.rotation.x = -Math.PI / 2; l1.scale.x = 1.49; add(l1, 1.2, 0.0006, 0, false);
  const l2 = chalk(1.4); l2.material = l1.material; l2.rotation.set(-Math.PI / 2, 0, Math.PI / 2); add(l2, 0, 0.0006, 0, false);
  // traka na pragu: dokle ide pod
  const tape = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, 0.045), floorLit(std({ color: 0x2f6f9f, roughness: 0.7 }), lm.floor, { key: 'tape' })); tape.rotation.x = -Math.PI / 2; add(tape, ROOM.w / 2, 0.0008, ROOM.d + 0.024, false);
  const follow = () => {
    tiles.forEach((q, i) => { q.visible = !!LAID[i]; }); crosses.children.forEach((q, k) => { q.visible = !!LAID[Math.floor(k / (COLS - 1)) * COLS + k % (COLS - 1)]; });
    l1.position.z = TARGET[1] + PIECE.hz + 0.0015; l1.visible = PIECE.r < ROWS - 1; l2.position.x = TARGET[0] + PIECE.hx + 0.0015; l2.position.z = Math.min(TARGET[1] + 0.51, ROOM.d - 0.7); l2.visible = PIECE.c < COLS - 1;
  };
  follow();

  const crumbs = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), floorLit(std({ ...withRepeat(tex.mortar, 0.3), color: 0xd8d2c6 }), lm.floor, { key: 'crumb' }), lowEnd ? 260 : 900);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  for (let i = 0; i < crumbs.count; i++) {
    const near = i % 3 === 0; let x = Math.random() * 2.35, z = 0.85 + Math.random() * 1.3;
    if (near) { x = 1.24 + Math.random() * 0.35; z = 0.42 + Math.random() * 0.5; }
    const r = 0.0006 + Math.pow(Math.random(), 7) * 0.0062; Q.setFromEuler(E.set(Math.random() * 6, Math.random() * 6, 0));
    crumbs.setMatrixAt(i, M.compose(new THREE.Vector3(x, r * 0.5, z), Q, new THREE.Vector3(r, r * (0.5 + Math.random() * 0.5), r * (0.7 + Math.random() * 0.6))));
  }
  add(crumbs);

  // ---- kanta ----
  const B = PROPS.bucket, bucket = new THREE.Group();
  const plastic = std({ color: 0x1b1c1d, roughness: 0.48, normalMap: tex.rubber.normalMap, normalScale: new THREE.Vector2(0.08, 0.08), side: THREE.DoubleSide });
  const prof = [[0, 0.004], [B.r * 0.78, 0.004], [B.r * 0.8, 0.01], [B.r * 0.9, B.h * 0.55], [B.r * 0.91, B.h * 0.8], [B.r * 0.965, B.h * 0.8], [B.r * 0.97, B.h * 0.86], [B.r * 0.94, B.h * 0.865], [B.r * 0.955, B.h * 0.96], [B.r * 1.01, B.h * 0.97], [B.r * 1.01, B.h], [B.r * 0.95, B.h], [B.r * 0.9, B.h * 0.6], [B.r * 0.78, 0.012]];
  bucket.add(new THREE.Mesh(new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), lowEnd ? 40 : 72), plastic));
  const mortarMat = std({ ...withRepeat(tex.mortar, 3.2), roughness: 0.75, color: 0xffffff });
  const splashes = meshSdf((x, y, z) => { const r = Math.hypot(x, z), wall = B.r * (0.8 + 0.18 * y / B.h); return Math.max(Math.abs(r - wall) - 0.002 - 0.003 * lump(x, y, z, 55), 0.42 - lump(x * 1.3, y * 0.7, z * 1.3, 38) - y * 0.6); },
    [-0.165, 0.02, -0.165], [0.165, B.h - 0.004, 0.165], lowEnd ? 0.008 : 0.0052);
  bucket.add(new THREE.Mesh(splashes, mortarMat));
  const wire = new THREE.Mesh(new THREE.TorusGeometry(B.r * 1.03, 0.0022, 8, 60, Math.PI), std({ color: 0x9a9a98, metalness: 1, roughness: 0.38 }));
  wire.rotation.set(-1.32, 0, 0); wire.position.y = B.h * 0.9; bucket.add(wire);
  bucket.rotation.y = 0.5; add(bucket, B.x, 0, B.z);

  // ---- vreća ljepila ----
  const G = PROPS.bag;
  const bagTex = canvasTex(768, 1024, g => {
    g.fillStyle = '#d8d0bf'; g.fillRect(0, 0, 768, 1024);
    g.fillStyle = '#b5301c'; g.fillRect(0, 130, 768, 330); g.fillStyle = '#1d2a35'; g.fillRect(0, 460, 768, 90);
    g.textAlign = 'center'; g.fillStyle = '#f3ecdc'; g.font = '900 132px "Arial Black",Arial,sans-serif'; g.fillText(t('w.bag'), 384, 290, 700);
    g.font = '700 58px Arial,sans-serif'; g.fillText(t('w.bag1'), 384, 390, 690); g.font = 'italic 700 50px Georgia,serif'; g.fillText(t('w.bag2'), 384, 522, 690);
    g.fillStyle = '#2b2620'; g.font = '700 40px Arial,sans-serif'; g.fillText(t('w.bag3'), 384, 640, 690);
    g.font = '32px Arial,sans-serif'; list('w.bagL').forEach((q, i) => g.fillText(q, 384, 720 + i * 52, 690));
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${190 + Math.random() * 50},${185 + Math.random() * 50},175,${Math.random() * 0.16})`; g.fillRect(Math.random() * 768, Math.random() * 1024, Math.random() * 10, Math.random() * 5); }
  });
  const bg = new RoundedBoxGeometry(G.d, G.h, G.w, 14, 0.055), bp = bg.attributes.position, bu = bg.attributes.uv;
  for (let i = 0; i < bp.count; i++) {
    let x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i); bu.setXY(i, x / G.d + 0.5, y / G.h + 0.5);
    const t = y / G.h + 0.5, pinch = 1 - 0.55 * Math.pow(Math.max(0, t - 0.72) / 0.28, 1.6);
    z = z * pinch * (1.05 - 0.15 * t) + 0.02 * Math.sin(t * 5) + 0.006 * lump(x, y, z, 26); x += 0.006 * lump(z, x, y, 22); y += 0.012 * Math.sin(x * 14) * t;
    bp.setXYZ(i, x, y, z);
  }
  bg.computeVertexNormals();
  const bag = new THREE.Mesh(bg, std({ map: bagTex, roughness: 0.86, normalMap: tex.plaster.normalMap, normalScale: new THREE.Vector2(0.5, 0.5) }));
  bag.rotation.y = -Math.PI / 2 + 0.38; add(bag, G.x - 0.02, G.h / 2, G.z);
  // vreća je rasparana na vrhu, a unutra se vidi prah
  const torn = new THREE.Group(), rimG = new THREE.CylinderGeometry(1, 1, 1, 64, 3, true), rp = rimG.attributes.position; for (let i = 0; i < rp.count; i++) { const a = Math.atan2(rp.getZ(i), rp.getX(i)), k = rp.getY(i) + 0.5, jag = 0.6 + 0.3 * Math.sin(a * 7 + 1) * Math.sin(a * 3) + 0.22 * Math.sin(a * 17); rp.setXYZ(i, Math.cos(a) * (0.13 + 0.014 * k * k), -0.02 + k * (0.022 + 0.026 * jag), Math.sin(a) * (0.058 + 0.016 * k * k)); } rimG.computeVertexNormals();
  torn.add(new THREE.Mesh(rimG, std({ color: 0xb9a888, roughness: 0.92, side: THREE.DoubleSide }))); const pg = new THREE.CircleGeometry(1, 48); pg.rotateX(-Math.PI / 2); pg.scale(0.131, 1, 0.059); torn.add(new THREE.Mesh(pg, std({ color: 0xb4b1a8, roughness: 1 }))); torn.children[1].position.y = 0.008; torn.rotation.y = bag.rotation.y; add(torn, G.x - 0.02, G.h - 0.002, G.z);
  const moveBag = (x: number, z: number) => { G.x = x; G.z = z; for (const o of [bag, torn]) { o.position.x = x - 0.02; o.position.z = z; } };

  // ---- složene pločice u kartonu ----
  const S = PROPS.stack, stack = new THREE.Group();
  const count = 9, th = TILE.thick + 0.0012;
  for (let i = 0; i < count; i++) {
    const t = new THREE.Mesh(tg, i === count - 1 ? tileMaterial(tex, lm.floor, 40) : tileMats[i % tileMats.length]);
    t.position.set(Math.sin(i * 5) * 0.002, 0.004 + i * th + th / 2, Math.cos(i * 3) * 0.002); t.rotation.y = Math.sin(i * 7) * 0.006; stack.add(t);
  }
  const cardTex = canvasTex(1024, 220, g => {
    g.fillStyle = '#a98558'; g.fillRect(0, 0, 1024, 220); g.fillStyle = '#2a1d10'; g.font = '900 74px "Arial Black",Arial'; g.fillText(t('w.box'), 40, 92, 700);
    g.font = '700 40px Arial'; g.fillText(t('w.box1'), 42, 160, 700); g.strokeStyle = '#2a1d10'; g.lineWidth = 7; g.strokeRect(800, 36, 170, 140); g.font = '900 52px Arial'; g.fillText(list('w.frag')[0], 828, 98); g.fillText(list('w.frag')[1], 828, 152);
  });
  const card = std({ map: cardTex, roughness: 0.9 }), box = new THREE.Mesh(new RoundedBoxGeometry(0.412, 0.062, 0.412, 2, 0.003), [card, card, std({ ...tex.card }), card, card, card]);
  box.position.y = 0.0312; stack.add(box); stack.rotation.y = 0.09; add(stack, S.x, 0, S.z);

  // boca mineralne i gemišt na pločicama
  const glassM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.03, transparent: true, opacity: 0.16, specularIntensity: 1, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false });
  const wineM = new THREE.MeshPhysicalMaterial({ color: 0xe9d778, roughness: 0.02, transparent: true, opacity: 0.55, depthWrite: false });
  const top = 0.004 + count * th;
  const gem = new THREE.Group();
  gem.add(new THREE.Mesh(new THREE.LatheGeometry([[0, 0.002], [0.027, 0.002], [0.029, 0.006], [0.035, 0.115], [0.0338, 0.115], [0.0272, 0.012], [0, 0.011]].map(p => new THREE.Vector2(...p as [number, number])), 40), glassM));
  const wine = new THREE.Mesh(cyl(0.0318, 0.0271, 0.068, 40), wineM); wine.position.y = 0.0465; gem.add(wine);
  add(gem, S.x + 0.12, top, S.z - 0.11, false);
  const btl = new THREE.Group(), bm = new THREE.MeshPhysicalMaterial({ color: 0x1f6b3a, roughness: 0.05, transparent: true, opacity: 0.62 });
  btl.add(new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.036, 0], [0.039, 0.006], [0.039, 0.17], [0.034, 0.205], [0.015, 0.25], [0.0135, 0.285], [0, 0.286]].map(p => new THREE.Vector2(...p as [number, number])), 40), bm));
  const lab = new THREE.Mesh(new THREE.CylinderGeometry(0.0394, 0.0394, 0.075, 40, 1, true), std({ roughness: 0.6, map: canvasTex(2048, 640, g => {
    // etiketa prema pravom logu: zelena podloga, bijeli natpis s crnim rubom i tri srca, srednje niže
    const bgG = g.createLinearGradient(0, 0, 0, 640); bgG.addColorStop(0, '#3b9a6b'); bgG.addColorStop(1, '#2f8459'); g.fillStyle = bgG; g.fillRect(0, 0, 2048, 640); g.fillStyle = '#ffffff'; g.fillRect(0, 14, 2048, 7); g.fillRect(0, 619, 2048, 7);
    const run = (x: number, y: number, k: number, polys: number[][], c: string) => { g.fillStyle = c; g.beginPath(); for (const p of polys) { g.moveTo(x + p[0] * k, y + p[1] * k); for (let i = 2; i < p.length; i += 2) g.lineTo(x + p[i] * k, y + p[i + 1] * k); g.closePath(); } g.fill('evenodd'); };
    const heart = (x: number, y: number, q: number) => { g.beginPath(); g.moveTo(x, y + q); g.lineTo(x - q * 0.88, y + q * 0.1); g.bezierCurveTo(x - q * 1.45, y - q * 0.55, x - q * 0.62, y - q * 1.25, x, y - q * 0.52); g.bezierCurveTo(x + q * 0.62, y - q * 1.25, x + q * 1.45, y - q * 0.55, x + q * 0.88, y + q * 0.1); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = '#ffffff'; g.stroke(); g.fillStyle = '#bd3e38'; g.fill(); };
    g.textAlign = 'center'; for (const x of [512, 1536]) {
      const k = 0.262, ox = x - 1750 * k, oy = 62; run(ox, oy, k, RADENSKA.edge, '#16201b'); run(ox, oy, k, RADENSKA.fill, '#ffffff'); const px = (v: number) => ox + (v - 40) * 10 * k, py = (v: number) => oy + (v - 50) * 10 * k;
      heart(px(172), py(171), 50); heart(px(215.5), py(184), 50); heart(px(259), py(171), 50); g.fillStyle = '#eef6f0'; g.font = '700 46px Georgia,"Times New Roman",serif'; g.fillText(t('w.water'), x, 532, 700); g.font = '500 32px Arial'; g.fillText(t('w.water1'), x, 580, 860);
    }
  }) }));
  lab.position.y = 0.105; btl.add(lab);
  const cap = new THREE.Mesh(cyl(0.0148, 0.0148, 0.013, 24), std({ color: 0xc23a30, roughness: 0.4 })); cap.position.y = 0.285; btl.add(cap); const juice = new THREE.Mesh(cyl(0.0355, 0.0355, 1, 32), new THREE.MeshPhysicalMaterial({ color: 0x9fc4ae, roughness: 0.02, transparent: true, opacity: 0.4, depthWrite: false })); juice.scale.y = 0.165; juice.position.y = 0.088; btl.add(juice);
  add(btl, S.x - 0.09, top, S.z - 0.1); btl.rotation.y = -0.75;
  const cg = new THREE.Group(), front = canvasTex(560, 870, drawLord);
  const plain = std({ color: 0xf0ebde, roughness: 0.55 }), face1 = std({ map: front, roughness: 0.4 }), pk = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.022, 0.087), [plain, plain, face1, plain, plain, plain]); pk.position.y = 0.011; cg.add(pk); cg.rotation.y = 0.38; add(cg, S.x + 0.02, top, S.z + 0.09);
  const moveStack = (x: number, z: number) => { S.x = x; S.z = z; stack.position.set(x, 0, z); gem.position.set(x + 0.12, top, z - 0.11); btl.position.set(x - 0.09, top, z - 0.1); cg.position.set(x + 0.02, top, z + 0.09); };

  // ---- radio ----
  const R = PROPS.radio, radio = new THREE.Group();
  const face = canvasTex(1024, 600, g => {
    g.fillStyle = '#8e2119'; g.fillRect(0, 0, 1024, 600); g.fillStyle = '#16130f'; g.beginPath(); g.arc(300, 330, 215, 0, 7); g.fill();
    g.fillStyle = '#57524a'; for (let y = -200; y <= 200; y += 22) for (let x = -200; x <= 200; x += 22) if (x * x + y * y < 40000) { g.beginPath(); g.arc(300 + x, 330 + y, 7, 0, 7); g.fill(); }
    g.fillStyle = '#e9dcae'; g.fillRect(570, 120, 400, 130); g.fillStyle = '#2c2519'; g.font = '700 34px Arial'; g.fillText('88   92   96  100  104', 588, 180); g.fillStyle = '#c22'; g.fillRect(842, 128, 6, 112);
    g.fillStyle = '#f0e3c0'; g.font = '900 54px "Arial Black",Arial'; g.fillText(t('w.radio'), 580, 340, 390); g.fillStyle = '#1a1714'; for (const x of [650, 790, 910]) { g.beginPath(); g.arc(x, 460, 44, 0, 7); g.fill(); }
    for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(210,205,195,${Math.random() * 0.22})`; g.fillRect(Math.random() * 1024, Math.random() * 600, Math.random() * 6, Math.random() * 4); }
  });
  const rm = std({ color: 0x6d1912, roughness: 0.5 }), rb = new THREE.Mesh(new RoundedBoxGeometry(R.w, R.h, R.d, 3, 0.012), rm); radio.add(rb);
  const fp = new THREE.Mesh(new THREE.PlaneGeometry(R.w - 0.02, R.h - 0.016), std({ map: face, roughness: 0.55 })); fp.position.z = R.d / 2 + 0.0006; radio.add(fp);
  const chrome = std({ color: 0xc9c9c6, metalness: 1, roughness: 0.2 });
  const ant = new THREE.Mesh(cyl(0.0015, 0.0025, 0.34, 8), chrome); ant.position.set(-0.06, 0.2, -0.03); ant.rotation.z = 0.5; radio.add(ant);
  radio.rotation.y = -0.32; add(radio, R.x, R.h / 2 + 0.013, R.z);

  // ---- odvod začepljen limenkom ----
  const pipeM = std({ color: 0x9a9a96, roughness: 0.55 }), pipe = new THREE.Mesh(cyl(0.05, 0.05, 0.09, 40), pipeM); pipe.rotation.x = Math.PI / 2; add(pipe, 1.16, 0.2, 0.045);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.006, 12, 48), pipeM); add(collar, 1.16, 0.2, 0.088);
  const canM = std({ roughness: 0.28, metalness: 0.75, map: canvasTex(1024, 512, g => { g.fillStyle = '#d8b13a'; g.fillRect(0, 0, 1024, 512); g.fillStyle = '#7d1512'; g.fillRect(0, 150, 1024, 210); g.fillStyle = '#fff3d0'; g.font = '900 130px "Arial Black",Arial'; for (const x of [20, 530]) g.fillText(t('w.can'), x, 300, 480); }) });
  const can = new THREE.Mesh(cyl(0.033, 0.033, 0.115, 40), [canM, chrome, chrome]); can.rotation.set(Math.PI / 2 - 0.12, 0.7, 0); add(can, 1.158, 0.196, 0.1);

  // ---- ostavština prethodnog majstora ----
  const bad = new THREE.Group(); const bt = new THREE.Mesh(tg, std({ ...withRepeat(tex.tile, 0.4, 0.4, 0.3, 0.6), color: 0xc9d8cf })); bt.scale.setScalar(0.5); bt.rotation.x = Math.PI / 2; bt.position.z = 0.004; bad.add(bt);
  const sil = meshSdf((x, y, z) => {
    const q = Math.max(Math.abs(x), Math.abs(y)) - 0.1; const along = Math.abs(x) > Math.abs(y) ? y : x;
    const r = 0.009 + 0.0045 * Math.sin(along * 90 + x * 30) + 0.004 * lump(x, y, z, 70) + (y < -0.05 && Math.abs(x - 0.03) < 0.02 ? 0.008 : 0);
    const drip = Math.hypot(x - 0.03, z - 0.004, Math.max(0, -y - 0.17)) - 0.007 - 0.004 * Math.exp(-(((y + 0.165) / 0.01) ** 2));
    return Math.min(Math.hypot(q, z - 0.003) - r, y < -0.09 ? drip : 1);
  }, [-0.13, -0.2, -0.004], [0.13, 0.13, 0.03], lowEnd ? 0.0045 : 0.003);
  bad.add(new THREE.Mesh(sil, std({ color: 0xe6e3da, roughness: 0.22 }))); bad.rotation.z = 0.13; add(bad, 0.62, 0.34, 0.004);

  const scribble = (w: number, h: number, lines: () => string[], size: number, x: number, y: number, rot = 0, wall = 'back') => {
    const d = decal(w, h, canvasTex(1024, Math.round(1024 * h / w), g => {
      g.fillStyle = 'rgba(35,33,38,.86)'; g.font = `${size}px ${HAND_FONT}`; g.textBaseline = 'top'; lines().forEach((q, i) => g.fillText(q, 20 + i * 6, 14 + i * size * 1.35, 980));
      g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.5})`; g.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2); }
    }));
    d.rotation.z = rot; if (wall === 'right') { d.rotation.y = -Math.PI / 2; add(d, ROOM.w - 0.002, y, x, false); } else add(d, x, y, 0.002, false);
  };
  // grafit stoji u visini koja se vidi dok majstor kleči, između ogledala i cijevi
  const tagW = lowEnd ? 768 : 1536, tag = decal(0.345, 0.27, canvasTex(tagW, Math.round(tagW * 0.27 / 0.345), g => drawGraffiti(g, g.canvas.width, g.canvas.height))); (tag.material as THREE.MeshStandardMaterial).roughness = 0.5; tag.rotation.z = 0.035; add(tag, 0.925, 0.158, 0.0016, false);
  scribble(0.42, 0.16, () => list('w.sil'), 78, 0.92, 0.5, 0.03);
  scribble(0.4, 0.15, () => list('w.drain'), 100, 1.2, 0.36, -0.03);
  scribble(0.62, 0.3, () => list('w.power'), 88, 1.7, 0.62, 0.02);
  scribble(0.6, 0.3, () => list('w.flat'), 96, 1.15, 0.95, -0.04, 'right');

  // žice s izolir-trakom
  const wireM = [0x8a4a25, 0x2a5aa8, 0x7fa32a];
  wireM.forEach((c, i) => {
    const cu = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.01 * i, -0.01, 0.04), new THREE.Vector3(0.02 * i - 0.02, -0.05 - i * 0.01, 0.06), new THREE.Vector3(0.03 * (i - 1), -0.09, 0.045 + i * 0.01)]);
    add(new THREE.Mesh(new THREE.TubeGeometry(cu, 24, 0.0022, 8), std({ color: c, roughness: 0.4 })), 1.52, 0.52, 0);
  });

  return { tag, can, pipe, group, crosses, radio: { group: radio, face: fp.material, shell: rm, chrome, antenna: ant }, bucket, mortarMat, bottle: { group: btl, cap, juice }, cigs: cg, tileMats, tiles, follow, moveStack, moveBag };
}
