// Pločica položena preko susjedne: nigdje ne tone u gotove pločice ni kroz pod, a leži na barem tri točke.
import { bridge, ledge } from '../src/bridge.ts';
import { TARGET, TILE } from '../src/layout.ts';
const H = TILE.size / 2, TOP = TILE.bed + TILE.thick, bad: string[] = []; let rides = 0;
const at = (p: { y: number; ax: number; az: number }, x: number, z: number) => p.y + p.ax * x + p.az * z;
for (let n = 0; n < 100000; n++) {
  const p = { x: TARGET[0] - 0.3 + 0.5 * Math.random(), z: TARGET[1] - 0.3 + 0.5 * Math.random(), rot: (Math.random() - 0.5) * 0.18, y: 0, ax: 0, az: 0 };
  const soft = [0, 1, 2, 3].map(() => 0.0012 + 0.009 * Math.random()), hard = ledge(p); if (!bridge(p, soft)) { if (hard.length) bad.push('preskočeno'); continue; } rides++;
  const gaps = [...hard.map(([x, z]) => at(p, x, z) - TOP), ...[[-H, -H], [H, -H], [-H, H], [H, H]].map(([x, z], i) => at(p, x, z) - soft[i])];
  if (Math.min(...gaps) < -1e-6) bad.push(`tone ${Math.min(...gaps)}`); if (gaps.filter(g => g < 1e-6).length < 3) bad.push('ne leži na tri točke'); if (!(p.y > 0 && p.y < 0.03)) bad.push(`visina ${p.y}`);
}
const ok = { x: TARGET[0], z: TARGET[1], rot: 0, y: 0, ax: 0, az: 0 }; if (ledge(ok).length) bad.push('dobro postavljena pločica ne smije biti preko susjedne');
const left = { ...ok, x: TARGET[0] - 0.03 }; bridge(left, [0.006, 0.006, 0.006, 0.006]); if (!(left.ax < -0.01)) bad.push('lijevi rub mora biti viši');
console.log(`Preko susjedne: ${rides} položaja, grešaka ${bad.length}`, bad.slice(0, 5)); if (bad.length) process.exit(1);
