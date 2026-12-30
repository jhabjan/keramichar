import * as THREE from 'three';
import { HALL, PROPS, ROOM } from './layout.ts';

/** Čvrsti predmet: kutija (hx, hz) ili valjak (r), od visine y0 do y1. */
export interface Solid { x: number; z: number; hx: number; hz: number; r: number; y0: number; y1: number; yaw: number }
const box = (p: { x: number; z: number; w: number; h: number; d: number }, yaw = 0): Solid => ({ x: p.x, z: p.z, hx: p.w / 2, hz: p.d / 2, r: 0, y0: 0, y1: p.h, yaw }), cyl = (p: { x: number; z: number; r: number; h: number }): Solid => ({ x: p.x, z: p.z, hx: 0, hz: 0, r: p.r, y0: 0, y1: p.h, yaw: 0 });
/** Sve kroz što ruka ne smije: kante i radio se miču pa im se položaj osvježava. */
export const solids = { bucket: cyl(PROPS.bucket), water: cyl(PROPS.water), skip: cyl(PROPS.skip), pot: { ...cyl(PROPS.pot), y1: -1 }, radio: box(PROPS.radio, -0.32), stack: box(PROPS.stack), bag: box(PROPS.bag), btl: cyl({ x: 0, z: 0, r: 0.043, h: -1 }), glass: cyl({ x: 0, z: 0, r: 0.04, h: -1 }), jug: cyl({ x: 0, z: 0, r: 0.06, h: -1 }), cigs: box({ x: 0, z: 0, w: 0.056, h: -1, d: 0.087 }), gablec: box({ x: 0, z: 0, w: 0.22, h: -1, d: 0.086 }), beer: cyl({ x: 0, z: 0, r: 0.035, h: -1 }), slices: cyl({ x: 0, z: 0, r: 0.045, h: -1 }), krpa: cyl({ x: 0, z: 0, r: 0.05, h: -1 }), pipe: { x: 1.16, z: 0.045, hx: 0.056, hz: 0.048, r: 0, y0: 0.144, y1: 0.256, yaw: 0 } as Solid };
export const refresh = (radio: THREE.Object3D, broken: boolean, pot: boolean) => { solids.pot.y1 = pot ? PROPS.pot.h : -1; for (const k of ['bucket', 'water', 'pot', 'skip', 'stack', 'bag'] as const) { solids[k].x = PROPS[k].x; solids[k].z = PROPS[k].z; } solids.bag.y1 = PROPS.bag.h; const r = solids.radio; r.x = radio.position.x; r.z = radio.position.z; r.yaw = radio.rotation.y; r.y1 = broken ? 0.02 : PROPS.radio.h + 0.013; };
/** Boca, čaša, vrč, kutija, kruh ili pivo: gdje stoji i postoji li uopće. */
export const standAt = (k: 'btl' | 'glass' | 'jug' | 'cigs' | 'gablec' | 'beer' | 'slices' | 'krpa', p: THREE.Vector3, h: number, yaw: number, gone: boolean) => Object.assign(solids[k], { x: p.x, z: p.z, y0: gone ? 9 : p.y, y1: gone ? -1 : p.y + h, yaw });

const o = { nx: 0, nz: 0 };
/** Udaljenost točke od plašta u tlocrtu (negativno = unutra) i smjer prema van u `o`. */
export const flat = (s: Solid, x: number, z: number) => {
  const c = Math.cos(s.yaw), q = Math.sin(s.yaw), dx = x - s.x, dz = z - s.z, lx = c * dx - q * dz, lz = q * dx + c * dz, ax = Math.abs(lx) - s.hx, az = Math.abs(lz) - s.hz, mx = Math.max(ax, 0), mz = Math.max(az, 0), out = Math.hypot(mx, mz); let nx: number, nz: number, d: number;
  if (out > 1e-6) { nx = mx / out * Math.sign(lx); nz = mz / out * Math.sign(lz); d = out - s.r; } else if (ax > az) { nx = Math.sign(lx) || 1; nz = 0; d = ax - s.r; } else { nx = 0; nz = Math.sign(lz) || 1; d = az - s.r; }
  o.nx = c * nx + q * nz; o.nz = -q * nx + c * nz; return d;
};
export const outward = o;

/** Izgurni kuglu (polumjer `m`) iz predmeta najkraćim putem: u stranu ili gore. Vraća je li nešto dotaknula. */
export const eject = (p: THREE.Vector3, v: THREE.Vector3, m: number, skip?: Solid) => {
  let hit = false; for (const s of Object.values(solids)) {
    if (s === skip || p.y >= s.y1 + 0.004 || p.y < s.y0 - m) continue; const d = flat(s, p.x, p.z) - m; if (d >= 0) continue; hit = true;
    const up = s.y1 + 0.004 - p.y; if (up < -d) { p.y += up; if (v.y < 0) v.y = 0; } else { p.x -= o.nx * d; p.z -= o.nz * d; const k = v.x * o.nx + v.z * o.nz; if (k < 0) { v.x -= k * o.nx; v.z -= k * o.nz; } }
  }
  return hit;
};
/** Koliko kugla ulazi u zid, pod ili predmet. */
export const inside = (p: THREE.Vector3, r: number) => {
  let t = Math.max(0, r - p.x, p.x + r - ROOM.w) + Math.max(0, r - p.z, p.z + r - HALL.end) + Math.max(0, r - p.y);
  for (const s of Object.values(solids)) { if (p.y > s.y1 + r || p.y < s.y0 - r) continue; const d = flat(s, p.x, p.z) - r; if (d < 0) t += Math.min(-d, Math.max(0, s.y1 + r - p.y)); } return t;
};
