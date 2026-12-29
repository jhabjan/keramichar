import assert from 'node:assert/strict';
import { calculate } from '../src/quantities.ts';
const base = { joint: 3, edge: 8, thick: 9, bed: 4, reservePct: 10 };
// ručno provjeren primjer: soba iz igre, 2400 x 2200, pločica 400 x 400
// 2384 = 5*400 + 4*3 + 3 + 369 ; 2184 = 5*400 + 4*3 + 3 + 169
const a = calculate({ roomW: 2400, roomD: 2200, tileW: 400, tileD: 400, ...base });
assert.deepEqual([a.cols, a.rows, a.cutW, a.cutD, a.full, a.cutPieces], [6, 6, 369, 169, 25, 11]);
// 25 cijelih + 5 za desni rub + 3 za donji (po dvije trake iz pločice), kut iz viška donjih
assert.equal(a.tiles, 33); assert.equal(a.buy, 37);
let n = 0;
for (let k = 0; k < 200000; k++) {
  const r = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1));
  const i = { roomW: r(400, 9000), roomD: r(400, 9000), tileW: r(50, 1200), tileD: r(50, 1200), joint: r(1, 10), edge: r(0, 15), thick: r(6, 20), bed: r(2, 10), reservePct: r(0, 20) };
  const q = calculate(i);
  assert.equal(q.tilesAreaMm2 + q.jointsMm2 + q.edgesMm2, q.areaMm2);
  assert.ok(q.wasteMm2 >= 0 && q.cutW <= i.tileW && q.cutD <= i.tileD && q.jointsMm2 >= 0 && q.edgesMm2 >= 0);
  assert.ok(q.edgeRight >= i.edge && q.edgeRight <= i.edge + i.joint, JSON.stringify([i, q]));
  assert.ok(q.tiles <= q.full + q.cutPieces && q.buy >= q.tiles); n++;
}
console.log(`Kvadratura: ručni primjer i ${n} nasumičnih prostorija u redu.`);
