import * as THREE from 'three';

/** Komad rublja: raširen je pravokutnik w × h, a `inside` kaže gdje u njemu stvarno ima platna (0 do 1, y prema dolje). */
export interface Laundry {
  w: number; h: number; nx: number; ny: number; steps: number;
  inside?: (u: number, v: number) => boolean;
  /** Šav koji spaja prednji i stražnji dio; bez njega je komad jednoslojan. */
  seam?: (u: number, v: number) => boolean;
  /** Štipaljke: mjesto na platnu i gdje na štriku stoje (m od sredine). */
  pins: [number, number, number][];
  /** Koliko se platno pri dnu skuplja prema sredini; iz toga nastaju uzdužni nabori. */
  gather: number;
  /** Dodatni vjetar po dijelovima, npr. rukavi odmaknuti od tijela: [u stranu, u dubinu], u težinama. */
  blow?: (u: number, v: number) => [number, number];
}

/**
 * Objesi platno na štrik i pusti da padne: točke povezane nitima, teža i lagan povjetarac.
 * Nabori zato nastaju tamo gdje bi i pravi, od štipaljki prema dolje. Vraća mrežu s normalama i zasjenjenjem u naborima.
 */
export function drape(o: Laundry): THREE.BufferGeometry {
  let seed = 31; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const X = o.nx + 1, Y = o.ny + 1, L = o.seam ? 2 : 1, N = X * Y * L, dx = o.w / o.nx, dy = o.h / o.ny, on = new Uint8Array(N), id = (l: number, i: number, j: number) => (l * Y + j) * X + i, tri: number[] = [];
  for (let l = 0; l < L; l++) for (let j = 0; j < o.ny; j++) for (let i = 0; i < o.nx; i++) {
    if (o.inside) { let any = false; for (let a = 0; a <= 4 && !any; a++) for (let b = 0; b <= 4 && !any; b++) any = o.inside((i + a / 4) / o.nx, (j + b / 4) / o.ny); if (!any) continue; }
    const a = id(l, i, j), b = a + 1, c = a + X, d = c + 1; on[a] = on[b] = on[c] = on[d] = 1; if (l) tri.push(a, b, c, b, d, c); else tri.push(a, c, b, b, c, d);
  }
  const p = new Float32Array(N * 3), q = new Float32Array(N * 3), hold = new Uint8Array(N), links: number[] = [], push = (a: number, b: number, len: number, k: number) => { if (on[a] && on[b]) links.push(a, b, len, k); };
  const puff = Array.from({ length: 5 }, () => [6 + rnd() * 26, rnd() * 9, 3 + rnd() * 7]);
  for (let l = 0; l < L; l++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) {
    const a = id(l, i, j), x = (i - o.nx / 2) * dx, y = -j * dy; let z = l ? -0.006 : 0.006; for (const [k, s, m] of puff) z += 0.005 * Math.sin(x * k + s + y * m); p.set([x, y, z], a * 3);
    if (i < o.nx) push(a, id(l, i + 1, j), dx, 1); if (j < o.ny) push(a, id(l, i, j + 1), dy, 1);
    if (i < o.nx && j < o.ny) { const g = Math.hypot(dx, dy); push(a, id(l, i + 1, j + 1), g, 0.35); push(id(l, i + 1, j), id(l, i, j + 1), g, 0.35); }
    if (i < o.nx - 1) push(a, id(l, i + 2, j), dx * 2, 0.03); if (j < o.ny - 1) push(a, id(l, i, j + 2), dy * 2, 0.05);
    if (L > 1 && !l && o.seam!(i / o.nx, j / o.ny)) push(a, id(1, i, j), 0.002, 1);
  }
  const pins = o.pins.map(([u, v, x]) => { const i = Math.round(u * o.nx), j = Math.round(v * o.ny); return { i, j, x }; });
  const air = new Float32Array(N * 2); if (o.blow) for (let i = 0; i < N; i++) air.set(o.blow(i % X / o.nx, Math.floor(i / X) % Y / o.ny), i * 2);
  q.set(p); const from = pins.map(n => p[id(0, n.i, n.j) * 3]), G = 9.81 * 0.012 * 0.012;
  for (let s = 0; s < o.steps; s++) {
    const t = Math.min(1, s / (o.steps * 0.35)), wind = 0.16 * G * (1 + Math.sin(s * 0.09));
    for (let i = 0; i < N; i++) if (on[i]) { const k = i * 3; for (let c = 0; c < 3; c++) { const v = (p[k + c] - q[k + c]) * 0.965; q[k + c] = p[k + c]; p[k + c] += v; } p[k + 1] -= G; p[k] += G * (air[i * 2] + o.gather * p[k] * p[k + 1] / (o.w * o.h) * 4); p[k + 2] += G * air[i * 2 + 1]; p[k + 2] += wind * (0.6 + 0.4 * Math.sin(p[k] * 11 + s * 0.05)); }
    for (let r = 0; r < 11; r++) {
      for (let e = 0; e < links.length; e += 4) { const a = links[e] * 3, b = links[e + 1] * 3, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.sqrt(x * x + y * y + z * z) + 1e-9, f = 0.5 * links[e + 3] * (d - links[e + 2]) / d; p[a] += x * f; p[a + 1] += y * f; p[a + 2] += z * f; p[b] -= x * f; p[b + 1] -= y * f; p[b + 2] -= z * f; }
      if (L > 1) for (let i = 0; i < X * Y; i++) if (on[i] && on[i + X * Y]) { const a = i * 3 + 2, b = (i + X * Y) * 3 + 2, g = 0.004 - (p[a] - p[b]); if (g > 0) { p[a] += g / 2; p[b] -= g / 2; } }
      pins.forEach((n, k) => { for (let l = 0; l < L; l++) for (const [a, b] of [[0, 0], [1, 0]]) { const m = id(l, Math.min(o.nx, n.i + a), n.j + b); if (!on[m]) continue; hold[m] = 1; p[m * 3] = from[k] + (n.x - from[k]) * t + a * dx * 0.8; p[m * 3 + 1] = -0.004; p[m * 3 + 2] = l ? -0.003 : 0.003; } });
    }
  }
  const g = new THREE.BufferGeometry(), uv = new Float32Array(N * 2), ao = new Float32Array(N); for (let l = 0; l < L; l++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { const a = id(l, i, j); uv.set([(i / o.nx + l) / L, 1 - j / o.ny], a * 2); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(tri); g.computeVertexNormals();
  // udubina nabora je tamnija, a hrbat svjetliji
  const n = g.attributes.normal; for (let l = 0; l < L; l++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { const a = id(l, i, j); let s = 0, c = 0; for (const [u, v] of [[1, 0], [-1, 0], [2, 0], [-2, 0], [0, 1], [0, -1]]) { const I = i + u, J = j + v; if (I < 0 || J < 0 || I > o.nx || J > o.ny) continue; const b = id(l, I, J); if (!on[b]) continue; s += ((p[b * 3] - p[a * 3]) * n.getX(a) + (p[b * 3 + 1] - p[a * 3 + 1]) * n.getY(a) + (p[b * 3 + 2] - p[a * 3 + 2]) * n.getZ(a)) / (dx * Math.hypot(u, v)); c++; } ao[a] = c ? Math.max(0.3, Math.min(1.25, 1 - 3.2 * s / c)) : 1; }
  g.setAttribute('aO', new THREE.BufferAttribute(ao, 1)); return g;
}
