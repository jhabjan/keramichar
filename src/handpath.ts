import * as THREE from 'three';

/** Predmet koji šaka mora obići: uspravan valjak. */
export interface Post { x: number; z: number; r: number; top: number }
/** Točke raširene šake u njezinim mjerama. */
export const handPoints = (root: THREE.Group, every: number) => {
  const p = root.position.clone(), q = root.quaternion.clone(), v = new THREE.Vector3(), out: number[] = []; root.position.set(0, 0, 0); root.quaternion.identity(); root.updateWorldMatrix(false, true); const inv = root.matrixWorld.clone().invert();
  root.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const n = m.geometry.attributes.position.count; for (let i = 0; i < n; i += every) { m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).applyMatrix4(inv); out.push(v.x, v.y, v.z); } });
  root.position.copy(p); root.quaternion.copy(q); return Float32Array.from(out);
};
/** Koliko zakrenuti šaku oko boce da se odozgo spusti pokraj svega ostaloga; `yaw` je smjer prema majstoru. */
export const clearTwist = (pts: Float32Array, x: number, y: number, z: number, yaw: number, side: number, posts: Post[]) => {
  let best = 0, least = 9;
  for (let k = 0; k <= 16; k++) {
    const f = (k & 1 ? 1 : -1) * Math.ceil(k / 2) * 0.1, c = Math.cos(yaw + f), s = Math.sin(yaw + f); let cost = 0.0025 * Math.abs(f);
    for (const o of posts) { let hit = 0; for (let i = 0; i < pts.length; i += 3) { if (y + pts[i + 1] > o.top) continue; const a = pts[i] + side, b = pts[i + 2]; hit = Math.max(hit, o.r + 0.004 - Math.hypot(x + a * c + b * s - o.x, z - a * s + b * c - o.z)); } cost += hit; }
    if (cost < least - 1e-6) { least = cost; best = f; }
  } return best;
};
/** Najviši vrh koji stoji na putu od `a` do `b`; ono pokraj čega predmet upravo stoji i od čega se odmiče ne smeta. */
export const overTop = (ax: number, az: number, bx: number, bz: number, low: number, r: number, posts: Post[]) => {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1e-9; let top = -1;
  for (const o of posts) { const t = Math.min(1, Math.max(0, ((o.x - ax) * dx + (o.z - az) * dz) / l)); if (Math.hypot(ax + dx * t - o.x, az + dz * t - o.z) > o.r + r) continue; if (t < 0.03 && low < o.top) continue; top = Math.max(top, o.top); } return top;
};
