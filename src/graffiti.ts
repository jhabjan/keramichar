/** Grafit sprejem: slova su potezi ruke, pa izgledaju isto na svakom uređaju, bez posebnog fonta. */
type P = [number, number]; const G: Record<string, [number, P[][]]> = {
  D: [0.98, [[[0, 1.6], [0.02, 0]], [[-0.12, 1.55], [0.5, 1.45], [0.85, 0.8], [0.5, 0.1], [-0.1, 0.02]]]],
  H: [0.95, [[[0, 1.6], [0.02, 0]], [[0.76, 1.62], [0.74, 0]], [[-0.05, 0.78], [0.82, 0.86]]]],
  R: [0.92, [[[0, 1.6], [0.02, 0]], [[-0.1, 1.55], [0.5, 1.56], [0.75, 1.2], [0.5, 0.82], [0.03, 0.75]], [[0.28, 0.78], [0.86, 0]]]],
  a: [0.82, [[[0.6, 0.86], [0.34, 1], [0.06, 0.68], [0.09, 0.2], [0.3, 0], [0.58, 0.32]], [[0.62, 1], [0.6, 0.25], [0.76, 0.02]]]],
  d: [0.8, [[[0.6, 0.85], [0.3, 1], [0.05, 0.65], [0.08, 0.15], [0.3, 0], [0.58, 0.3]], [[0.63, 1.62], [0.61, 0]]]],
  e: [0.72, [[[0.05, 0.5], [0.6, 0.56], [0.54, 0.9], [0.3, 1], [0.05, 0.72], [0.06, 0.28], [0.3, 0], [0.64, 0.17]]]],
  k: [0.7, [[[0.05, 1.6], [0.05, 0]], [[0.56, 1], [0.08, 0.45]], [[0.2, 0.56], [0.62, 0]]]],
  l: [0.42, [[[0.1, 1.6], [0.08, 0.3], [0.2, 0], [0.34, 0.09]]]],
  o: [0.76, [[[0.36, 1], [0.06, 0.7], [0.08, 0.22], [0.35, 0], [0.63, 0.26], [0.62, 0.76], [0.36, 1], [0.2, 0.93]]]],
  p: [0.76, [[[0.05, 1], [0.05, -0.58]], [[0.05, 0.82], [0.35, 1], [0.62, 0.7], [0.55, 0.2], [0.3, 0], [0.05, 0.2]]]],
  r: [0.54, [[[0.05, 1], [0.05, 0]], [[0.05, 0.6], [0.24, 0.94], [0.5, 0.95]]]],
  s: [0.64, [[[0.55, 0.88], [0.3, 1], [0.08, 0.8], [0.3, 0.52], [0.52, 0.28], [0.3, 0], [0.01, 0.12]]]],
  t: [0.56, [[[0.2, 1.42], [0.18, 0.25], [0.32, 0], [0.5, 0.09]], [[-0.02, 1], [0.5, 1.04]]]],
  v: [0.7, [[[0, 1], [0.3, 0]], [[0.3, 0], [0.62, 1.06]]]],
  x: [0.68, [[[0, 1], [0.56, 0]], [[0.57, 1.03], [0, 0]]]],
};

export const GRAFFITI = 'Developers Hrvatska Relaxed';
export const drawGraffiti = (g: CanvasRenderingContext2D, W: number, H: number) => {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, k = W / 1024;
  const dab = (x: number, y: number, r: number, a: number) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(255,205,38,${a})`); q.addColorStop(0.62, `rgba(255,200,34,${a * 0.85})`); q.addColorStop(1, 'rgba(255,196,30,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
  const mist = (x: number, y: number, r: number, n: number) => { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, d = r * (0.8 + 1.9 * rnd() ** 2.2), q = k * (0.5 + 1.3 * rnd() ** 3); g.fillStyle = `rgba(255,206,46,${0.25 + 0.5 * rnd()})`; g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, q, 0, 7); g.fill(); } };
  const drips: [number, number, number][] = [];
  const stroke = (pts: P[], r: number) => {
    const at = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))]; let n = 0;
    for (let i = 0; i < pts.length - 1; i++) { const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], m = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / (r * 0.16)));
      for (let j = 0; j < m; j++, n++) { const t = j / m, f = (u: 0 | 1) => 0.5 * (2 * b[u] + (c[u] - a[u]) * t + (2 * a[u] - 5 * b[u] + 4 * c[u] - d[u]) * t * t + (3 * b[u] - a[u] - 3 * c[u] + d[u]) * t ** 3), x = f(0), y = f(1); dab(x, y, r * (0.96 + 0.08 * Math.sin(n * 0.21)), 0.5); if (n % 3 === 0) mist(x, y, r, 1); } }
    const e = pts[pts.length - 1]; dab(e[0], e[1], r * 1.08, 0.7); if (rnd() < 0.42) drips.push([e[0] + (rnd() - 0.5) * r * 0.5, e[1], k * (26 + 95 * rnd() ** 1.6)]);
  };
  const lines = GRAFFITI.split(' '), size = [0.2, 0.19, 0.205], base = [0.265, 0.57, 0.875];
  lines.forEach((word, li) => {
    const raw = [...word].reduce((s, c) => s + G[c][0], 0), u = Math.min(H * size[li] * 0.72, W * 0.9 / raw), sx = Math.min(W * 0.9 / (raw * u), 1.22), left = (W - raw * u * sx) / 2 + (li === 2 ? W * 0.02 : 0); let x = left;
    for (const c of word) { const dy = (rnd() - 0.5) * u * 0.1, tilt = 0.1 + (rnd() - 0.5) * 0.06; for (const s of G[c][1]) stroke(s.map(([px, py]) => [x + (px + py * tilt) * u * sx, H * base[li] - py * u + dy] as P), u * 0.135); x += G[c][0] * u * sx; }
  });
  stroke([[W * 0.16, H * 0.945], [W * 0.45, H * 0.925], [W * 0.88, H * 0.955]], H * 0.013);
  // boja se nakupi na kraju poteza i iscuri niz zid
  for (const [x, y, len] of drips) { let px = x; for (let q = 0; q < len; q += k) { px += (rnd() - 0.5) * 0.25 * k; dab(px, y + q, k * (4.6 - 1.9 * q / len), 0.62); } dab(px, y + len, k * 5.6, 0.95); }
  // žbuka i premaz su hrapavi, pa boja u udubinama malo nedostaje
  g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.45})`; const q = k * (0.6 + 1.6 * rnd()); g.fillRect(rnd() * W, rnd() * H, q, q); } g.globalCompositeOperation = 'source-over';
};
