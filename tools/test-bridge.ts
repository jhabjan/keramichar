// Pločica položena preko susjedne: nigdje ne tone u gotove pločice ni kroz pod, a leži na barem tri točke.
import { bridge, ledge } from '../src/bridge.ts';
import { CELLS, LAID, PIECE, START, TARGET, TILE, laidAt, laidCount, setFloor, tileCenter } from '../src/layout.ts';
const TOP = TILE.bed + TILE.thick, bad: string[] = []; let rides = 0;
const at = (p: { y: number; ax: number; az: number }, x: number, z: number) => p.y + p.ax * x + p.az * z;
for (let n = 0; n < 140000; n++) {
  // svako mjesto na podu, i cijele i odrezane pločice
  if (n % 5000 === 0) setFloor(START + n / 5000); const { hx, hz } = PIECE;
  const p = { x: TARGET[0] - 0.3 + 0.5 * Math.random(), z: TARGET[1] - 0.3 + 0.5 * Math.random(), rot: (Math.random() - 0.5) * 0.18, y: 0, ax: 0, az: 0 };
  const soft = [0, 1, 2, 3].map(() => 0.0012 + 0.009 * Math.random()), hard = ledge(p); if (!bridge(p, soft)) { if (hard.length) bad.push('preskočeno'); continue; } rides++;
  const gaps = [...hard.map(([x, z]) => at(p, x, z) - TOP), ...[[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]].map(([x, z], i) => at(p, x, z) - soft[i])];
  if (Math.min(...gaps) < -1e-6) bad.push(`tone ${Math.min(...gaps)}`); if (gaps.filter(g => g < 1e-6).length < 3) bad.push('ne leži na tri točke'); if (!(p.y > 0 && p.y < 0.03)) bad.push(`visina ${p.y}`);
}
setFloor(START); if (laidCount() !== START) bad.push('početni broj pločica');
for (let i = 0; i < CELLS; i++) { setFloor(i); const p = { x: TARGET[0], z: TARGET[1], rot: 0, y: 0, ax: 0, az: 0 }, [x, z] = tileCenter(i % 6, Math.floor(i / 6)); if (laidAt(x, z) !== -1 || LAID[i]) bad.push(`mjesto ${i} mora biti prazno`); if (ledge(p).length) bad.push(`mjesto ${i} se preklapa`); if (x + PIECE.hx > 2.3921 || z + PIECE.hz > 2.1921 || x - PIECE.hx < 0.0079 || z - PIECE.hz < 0.0079) bad.push(`mjesto ${i} ulazi u zid`); if (i && laidAt(...tileCenter((i - 1) % 6, Math.floor((i - 1) / 6))) !== i - 1) bad.push(`pločica ${i - 1} se ne prepoznaje`); }
setFloor(START);
const ok = { x: TARGET[0], z: TARGET[1], rot: 0, y: 0, ax: 0, az: 0 }; if (ledge(ok).length) bad.push('dobro postavljena pločica ne smije biti preko susjedne');
const left = { ...ok, x: TARGET[0] - 0.03 }; bridge(left, [0.006, 0.006, 0.006, 0.006]); if (!(left.ax < -0.01)) bad.push('lijevi rub mora biti viši');
console.log(`Preko susjedne: ${rides} položaja, grešaka ${bad.length}`, bad.slice(0, 5)); if (bad.length) process.exit(1);
