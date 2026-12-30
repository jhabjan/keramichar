import * as THREE from 'three';
import { canvasTex } from './textures.ts';

type Prof = [number, number][];
const TAU = Math.PI * 2, smooth = (p: Prof, n: number): Prof => new THREE.SplineCurve(p.map(q => new THREE.Vector2(...q))).getPoints(n).map(q => [Math.max(0.0001, q.x), q.y]);
/** Pivska boca od pola litre: visina 21,7 cm, promjer 6,8 cm. Niska i zdepasta, da se uz litrenu Radensku odmah vidi koja je manja. Crtana je u omjeru 1 : `KAJ_S`, a trbuh je još širi za `BELLY`. */
export const KAJ_S = 0.85, BELLY = 1.14; const wide = (y: number) => { const q = Math.min(1, Math.max(0, (0.212 - y) / 0.085)); return 1 + (BELLY - 1) * q * q * (3 - 2 * q); }, real = (p: Prof): Prof => p.map(([r, y]) => [r * KAJ_S * wide(y), y * KAJ_S]);
const SIDE: Prof = real(smooth([[0.0351, 0.012], [0.0351, 0.06], [0.0351, 0.118], [0.0342, 0.134], [0.0303, 0.152], [0.0243, 0.169], [0.0208, 0.186], [0.0186, 0.206], [0.0162, 0.23], [0.0152, 0.239]], 60));
const LIP: Prof = real([[0.0153, 0.2395], [0.0162, 0.2412], [0.0163, 0.2436], [0.0154, 0.2452], [0.0148, 0.247], [0.0148, 0.2525], [0.0141, 0.2543], [0.0128, 0.255], [0.0114, 0.2543]]);
export const KAJ_H = 0.255 * KAJ_S, KAJ_GRIP = 0.108 * KAJ_S, KAJ_LIP: [number, number] = [0.0128 * KAJ_S, KAJ_H], CAP_Y = 0.2482 * KAJ_S;
/** Unutrašnjost, za pivo. */
export const KAJ_IN: Prof = [...real([[0.0001, 0.0065], [0.027, 0.005], [0.0318, 0.009]]), ...SIDE.filter((_, i) => i % 3 === 0).map(([r, y]): [number, number] => [r - 0.0024, y]), [0.0116 * KAJ_S, 0.254 * KAJ_S]];
const radius = (y: number) => { for (let i = 1; i < SIDE.length; i++) if (SIDE[i][1] >= y) { const [a, b] = [SIDE[i - 1], SIDE[i]]; return a[0] + (b[0] - a[0]) * Math.max(0, (y - a[1]) / (b[1] - a[1] || 1)); } return SIDE[SIDE.length - 1][0]; };
/** Glavna etiketa: gdje je na boci i koliki luk pokriva. */
export const TAG = { y0: 0.0215 * KAJ_S, y1: 0.1235 * KAJ_S, arc: 2.02 / BELLY };

/** Slova KAJ: debeo zaobljen potez, a iza njih crna sjena s bijelim rubom. `k` je veličina, izvorno široka 640. */
const logo = (g: CanvasRenderingContext2D, x: number, y: number, k: number) => {
  const pen = (dx: number, dy: number, grow: number, c: string) => {
    g.save(); g.translate(x + dx * k, y + dy * k); g.scale(k, k); g.strokeStyle = g.fillStyle = c; g.lineCap = g.lineJoin = 'round';
    const line = (w: number, f: () => void) => { g.lineWidth = w + grow; g.beginPath(); f(); g.stroke(); };
    line(44, () => { g.moveTo(24, 24); g.lineTo(62, 24); g.lineTo(66, 118); g.lineTo(66, 300); }); // stup slova K s prečkom na vrhu
    line(30, () => { g.moveTo(20, 20); g.quadraticCurveTo(22, 46, 46, 62); });
    line(54, () => { g.moveTo(88, 186); g.bezierCurveTo(118, 142, 122, 84, 146, 56); g.bezierCurveTo(166, 34, 192, 48, 188, 82); }); // gornji krak
    line(58, () => { g.moveTo(84, 176); g.lineTo(178, 300); g.bezierCurveTo(196, 326, 230, 326, 246, 292); g.lineTo(326, 64); g.bezierCurveTo(332, 46, 342, 46, 350, 64); g.lineTo(446, 290); g.bezierCurveTo(466, 326, 520, 330, 548, 300); g.bezierCurveTo(566, 280, 568, 262, 568, 240); g.lineTo(568, 40); g.lineTo(502, 40); }); // donji krak prelazi u A, a A u J
    line(50, () => { g.moveTo(290, 236); g.lineTo(404, 236); }); g.restore();
  };
  for (const [grow, c] of [[17, '#f4f6ee'], [6, '#0c1110']] as const) for (let i = 0; i <= 26; i++) pen(i / 26 * 56, i / 26 * 46, grow, c); pen(0, 0, 0, '#f6f6ee');
};
const stripes = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, step: number) => { const q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, '#279248'); q.addColorStop(1, '#17733a'); g.fillStyle = q; g.fillRect(x, y, w, h); for (let a = y + step * 0.5; a < y + h; a += step) { g.fillStyle = '#0b3f27'; g.fillRect(x, a, w, step * 0.3); g.fillStyle = 'rgba(120,214,130,.28)'; g.fillRect(x, a + step * 0.32, w, step * 0.12); } };
const GOLD = '#f0c01c', DEEP = '#0b3531';

const label = (g: CanvasRenderingContext2D) => {
  const W = 820, H = 1180, rr = (m: number, r: number) => { g.beginPath(); g.roundRect(m, m, W - 2 * m, H - 2 * m, r); };
  g.fillStyle = GOLD; g.fillRect(0, 0, W, H); g.fillStyle = '#10201b'; rr(30, 34); g.fill(); g.fillStyle = '#f7dd6a'; rr(34, 32); g.fill(); g.save(); rr(41, 26); g.clip(); g.fillStyle = DEEP; g.fillRect(0, 0, W, H); stripes(g, 0, 41, W, 624, 29); g.restore();
  // gornji zlatni pojas i štit s kulom
  g.fillStyle = GOLD; g.fillRect(41, 24, W - 82, 40); g.fillStyle = '#10201b'; g.fillRect(41, 64, W - 82, 4); g.fillStyle = '#f7dd6a'; g.fillRect(41, 68, W - 82, 6);
  const shield = (m: number) => { g.beginPath(); g.moveTo(218 + m, 34 + m); g.lineTo(602 - m, 34 + m); g.lineTo(602 - m, 300); g.bezierCurveTo(602 - m, 440, 510, 512 - m, 410, 512 - m); g.bezierCurveTo(310, 512 - m, 218 + m, 440, 218 + m, 300); g.closePath(); }; g.fillStyle = '#10201b'; shield(-4); g.fill(); g.fillStyle = GOLD; shield(0); g.fill(); g.fillStyle = '#122b33'; shield(12); g.fill();
  const gold = g.createLinearGradient(0, 110, 0, 220); gold.addColorStop(0, '#f8dc78'); gold.addColorStop(0.5, '#d79a1e'); gold.addColorStop(1, '#9c6510');
  g.fillStyle = gold; g.beginPath(); g.moveTo(352, 200); g.lineTo(326, 122); g.lineTo(364, 158); g.lineTo(378, 104); g.lineTo(402, 154); g.lineTo(410, 88); g.lineTo(418, 154); g.lineTo(442, 104); g.lineTo(456, 158); g.lineTo(494, 122); g.lineTo(468, 200); g.closePath(); g.fill(); g.beginPath(); g.ellipse(410, 202, 60, 15, 0, 0, TAU); g.fill(); g.fillStyle = '#5b3a0a'; g.beginPath(); g.ellipse(410, 201, 46, 7, 0, 0, TAU); g.fill(); g.fillStyle = '#f8dc78'; for (const [x, y, r] of [[326, 120, 7], [378, 102, 7], [410, 84, 9], [442, 102, 7], [494, 120, 7]]) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  // ljiljani, dva i dva
  const lily = (x: number, y: number) => { g.fillStyle = '#e2a82a'; g.beginPath(); g.ellipse(x, y - 8, 7, 22, 0, 0, TAU); g.fill(); for (const s of [-1, 1]) { g.lineWidth = 7; g.strokeStyle = '#e2a82a'; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + s * 4, y + 6); g.quadraticCurveTo(x + s * 24, y - 22, x + s * 23, y + 2); g.stroke(); } g.fillRect(x - 15, y + 5, 30, 6); g.beginPath(); g.ellipse(x, y + 18, 5, 10, 0, 0, TAU); g.fill(); }; for (const x of [284, 536]) for (const y of [246, 296]) lily(x, y);
  // kula od klesanca
  const stone = (x: number, y: number, w: number, h: number, bw: number, bh: number) => { g.fillStyle = '#eef0ea'; g.fillRect(x, y, w, h); g.strokeStyle = '#122b33'; g.lineWidth = 3; g.beginPath(); for (let a = 0, r = 0; a <= h + 0.1; a += bh, r++) { g.moveTo(x, y + a); g.lineTo(x + w, y + a); if (a + bh > h + 0.1) break; for (let b = r & 1 ? bw / 2 : bw; b < w; b += bw) { g.moveTo(x + b, y + a); g.lineTo(x + b, y + a + bh); } } g.stroke(); };
  stone(354, 268, 112, 150, 28, 18.75); g.fillStyle = '#eef0ea'; for (let i = 0; i < 4; i++) g.fillRect(343 + i * 36.6, 232, 24, 36); g.fillRect(343, 254, 134, 18); stone(292, 392, 236, 40, 47.2, 20); stone(292, 352, 34, 44, 34, 22); stone(494, 352, 34, 44, 34, 22); g.fillStyle = '#122b33'; g.beginPath(); g.roundRect(398, 372, 24, 48, [12, 12, 0, 0]); g.fill();
  logo(g, 78, 520, 1.02); g.fillStyle = '#f4f6ee'; g.font = '900 45px "Arial Black",Arial'; g.textAlign = 'center'; const w = 'SVIJETLO PIVO', gap = 9; let x = 418 - ([...w].reduce((s, c) => s + g.measureText(c).width + gap, 0) - gap) / 2; for (const c of w) { const q = g.measureText(c).width; g.fillText(c, x + q / 2, 966); x += q + gap; }
  // hmelj u zlatnom polukrugu
  g.fillStyle = '#10201b'; g.beginPath(); g.arc(410, 1134, 97, Math.PI, 0); g.lineTo(507, H); g.lineTo(313, H); g.fill(); g.fillStyle = GOLD; g.beginPath(); g.arc(410, 1134, 92, Math.PI, 0); g.lineTo(502, H); g.lineTo(318, H); g.fill();
  const hop = (cx: number, cy: number, s: number) => { for (let r = 4; r >= 0; r--) for (let i = 0; i <= Math.min(r, 3); i++) { g.fillStyle = '#f3efe0'; g.strokeStyle = '#2a2a20'; g.lineWidth = 2.4; g.beginPath(); g.ellipse(cx + (i - Math.min(r, 3) / 2) * 13 * s, cy + (r - 2) * 11 * s, 8.4 * s, 10 * s, 0, 0, TAU); g.fill(); g.stroke(); } }; hop(378, 1136, 0.98); hop(442, 1136, 0.98); hop(410, 1096, 1.08);
};
const neck = (g: CanvasRenderingContext2D) => {
  const W = 1000, H = 300; g.fillStyle = GOLD; g.fillRect(0, 0, W, H); g.fillStyle = DEEP; g.fillRect(12, 34, W - 24, H - 68); stripes(g, 12, 34, W - 24, 122, 30); logo(g, 96, 62, 0.46); g.fillStyle = '#f6f6ee'; g.textAlign = 'left'; g.font = '900 78px "Arial Black",Arial'; g.fillText('buš ti,', 508, 130, 380); g.fillText('bum i ja!', 470, 226, 450);
};

/** Smeđa boca piva KAJ s krunskim čepom. Etiketa gleda prema +Z. */
export function makeKaj(edge: (m: THREE.Material) => void) {
  const group = new THREE.Group(), lathe = (p: Prof, n = 72) => new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), n);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x4a1c06, roughness: 0.045, transparent: true, opacity: 0.6, envMapIntensity: 1.1, emissive: 0x7a3408, emissiveIntensity: 0.075, depthWrite: false }); edge(glass);
  const body = new THREE.Mesh(lathe([...real([[0.0001, 0.004], [0.022, 0.0025], [0.0285, 0], [0.032, 0.0008], [0.0345, 0.005]]), ...SIDE, ...LIP]), glass); body.receiveShadow = body.castShadow = true; group.add(body);
  // smeđe staklo oboji sve što se kroz njega vidi, pa je smeđa i prazna boca
  const tint = new THREE.Mesh(body.geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.66, 0.31, 0.1), blending: THREE.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, toneMapped: false })); tint.scale.set(0.985, 1, 0.985); group.add(tint);
  const paper = (draw: (g: CanvasRenderingContext2D) => void, w: number, h: number) => new THREE.MeshPhysicalMaterial({ map: canvasTex(w, h, draw), roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.3, side: THREE.DoubleSide }), wrap = (y0: number, y1: number, arc: number, m: THREE.Material, slant = 0) => {
    const NX = 40, NY = 14, g = new THREE.PlaneGeometry(1, 1, NX, NY), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i), a = u * arc, y = y0 + (p.getY(i) + 0.5) * (y1 - y0) + slant * u, r = radius(y) + 0.0003; p.setXYZ(i, Math.sin(a) * r, y, Math.cos(a) * r); } g.computeVertexNormals(); const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; group.add(o); return m;
  };
  const tag = wrap(TAG.y0, TAG.y1, TAG.arc, paper(label, 820, 1180)); wrap(0.178 * KAJ_S, 0.2045 * KAJ_S, 3.5, paper(neck, 1000, 300));
  // krunski čep: 21 zubac
  const cg = lathe([[0.0001, 0.0089], [0.0105, 0.0088], [0.0138, 0.0078], [0.0152, 0.0058], [0.0157, 0.0034], [0.0164, 0.0009], [0.0168, 0], [0.0158, 0.0004], [0.015, 0.0036], [0.0135, 0.0064], [0.0001, 0.0074]], 168), p = cg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z); if (r < 0.013) continue; const k = 1 + 0.05 * Math.cos(21 * Math.atan2(z, x)) * Math.min(1, Math.max(0, (0.0066 - y) / 0.004)); p.setXYZ(i, x * k, y, z * k); } cg.computeVertexNormals();
  const cap = new THREE.Mesh(cg, new THREE.MeshPhysicalMaterial({ color: 0x0c6a58, metalness: 0.35, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.15, side: THREE.DoubleSide })); cap.position.y = CAP_Y; cap.scale.setScalar(KAJ_S); cap.castShadow = cap.receiveShadow = true; group.add(cap);
  return { group, cap, glass, tag };
}
