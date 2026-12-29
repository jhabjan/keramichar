/** Prednja strana kutije Lord Extra, precrtana s fotografije. Mjere su iz predloška: kutija je 433 × 743, platno 560 × 870. */
export const drawLord = (g: CanvasRenderingContext2D) => {
  const gold = '#a8853c', red = '#d2202c', navy = '#1c2350'; g.fillStyle = '#f3efe3'; g.fillRect(0, 0, 560, 870); g.save(); g.scale(560 / 433, 870 / 743);
  // poklopac, sjena pod njim i zlatna crta
  g.fillStyle = 'rgba(60,50,40,.55)'; g.fillRect(0, 208, 433, 2.6); g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(0, 210.6, 433, 2); g.fillStyle = gold; g.fillRect(0, 231, 433, 13);
  g.textAlign = 'center'; const text = (s: string, x: number, y: number, w: number, font: string, c: string) => { g.font = font; g.fillStyle = c; const n = [...s], ws = n.map(q => g.measureText(q).width), gap = (w - ws.reduce((a, b) => a + b, 0)) / Math.max(1, n.length - 1); let p = x - w / 2; g.textAlign = 'left'; n.forEach((q, i) => { g.fillText(q, p, y); p += ws[i] + gap; }); };
  text('KRISTINUS', 212, 288, 112, '400 13px Arial', gold); text('IM RAUCH NIKOTINARM', 215, 671, 280, '400 14px Arial', red);
  g.save(); g.translate(216, 594); g.scale(1.45, 1); text('EXTRA', 0, 0, 134, '900 25px Georgia,serif', navy); g.restore();
  // natpis: uska slova s jakim okomicama i tankim serifima
  const y0 = 333, y1 = 541; g.fillStyle = red;
  const serif = (a: number, b: number, y: number) => g.fillRect(a, y, b - a, 5), shape = (f: () => void) => { g.beginPath(); f(); g.fill('evenodd'); };
  g.fillRect(78, y0, 27, y1 - y0); serif(67, 111, y0); serif(66, 134, y1 - 5); shape(() => { g.moveTo(104, y1); g.lineTo(136, y1); g.lineTo(135, 428); g.lineTo(132, 428); g.bezierCurveTo(131, 492, 122, 532, 104, 537); });
  shape(() => { g.ellipse(179, 464, 34, 79, 0, 0, 7); g.ellipse(179, 464, 8.5, 72, 0, 0, 7); });
  g.fillRect(232, 390, 25, y1 - 390); serif(221, 257, 390); serif(221, 268, y1 - 5); shape(() => { g.moveTo(256, 424); g.bezierCurveTo(259, 398, 268, 387, 279, 387); g.lineTo(279, 392); g.bezierCurveTo(268, 394, 261, 410, 257, 440); }); shape(() => { g.ellipse(271, 414, 11, 27, 0, 0, 7); }); shape(() => { g.ellipse(268, 427, 13, 13, 0, 0, 7); });
  g.fillRect(323, y0, 25, y1 - y0); serif(314, 348, y0); serif(323, 361, y1 - 5); shape(() => { g.ellipse(311, 464, 30, 79, 0, 0, 7); g.ellipse(316, 464, 9.5, 71, 0, 0, 7); }); g.fillRect(324, 390, 24, 150);
  crest(g, 208, 116, gold, navy); g.restore();
  // papir na dodir: sitna zrnca i izlizani rubovi
  for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(120,100,70,${Math.random() * 0.06})`; g.fillRect(Math.random() * 560, Math.random() * 870, 2, 2); } g.strokeStyle = 'rgba(120,105,80,.25)'; g.lineWidth = 5; g.strokeRect(1, 1, 558, 868);
};

/** Grb: štit na četiri polja, kruna i dva lava. */
const crest = (g: CanvasRenderingContext2D, cx: number, cy: number, gold: string, navy: string) => {
  g.save(); g.translate(cx, cy); g.fillStyle = gold; g.strokeStyle = gold;
  // kruna
  g.beginPath(); g.moveTo(-20, -48); g.lineTo(-25, -64); g.lineTo(-13, -56); g.lineTo(-9, -68); g.lineTo(0, -57); g.lineTo(9, -68); g.lineTo(13, -56); g.lineTo(25, -64); g.lineTo(20, -48); g.closePath(); g.fill(); for (const [x, y] of [[-25, -66], [-9, -70], [9, -70], [25, -66], [0, -60]]) { g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); }
  for (const s of [-1, 1]) {
    g.save(); g.scale(s, 1); g.lineCap = g.lineJoin = 'round';
    const limb = (w: number, ...p: number[]) => { g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo(p[2], p[3], p[4], p[5]); g.stroke(); };
    g.beginPath(); g.ellipse(55, -45, 14, 13, 0.2, 0, 7); g.fill(); g.beginPath(); g.ellipse(45, -41, 6, 5, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(54, -13, 13, 25, 0.12, 0, 7); g.fill();
    limb(8, 50, -24, 40, -24, 30, -32); limb(8, 48, -10, 38, -6, 31, -12); limb(11, 55, 8, 66, 20, 52, 32); limb(8, 52, 32, 48, 40, 40, 42); limb(9, 48, 10, 40, 18, 40, 30); limb(4, 63, 12, 92, 14, 78, -14); limb(7, 79, -12, 70, -30, 81, -36);
    g.strokeStyle = '#f3efe3'; limb(1.4, 48, -34, 56, -30, 62, -36); limb(1.2, 47, -16, 54, -10, 62, -14); limb(1.2, 48, -2, 54, 4, 62, 0); g.strokeStyle = gold; g.restore();
  }
  // podnožje i štit
  g.lineWidth = 9; g.beginPath(); g.moveTo(-74, 42); g.quadraticCurveTo(-40, 34, -28, 46); g.quadraticCurveTo(0, 66, 28, 46); g.quadraticCurveTo(40, 34, 74, 42); g.stroke();
  const shield = (k: number) => { g.beginPath(); g.moveTo(-26 * k, -36 * k); g.lineTo(26 * k, -36 * k); g.lineTo(26 * k, 8 * k); g.quadraticCurveTo(24 * k, 28 * k, 0, 36 * k); g.quadraticCurveTo(-24 * k, 28 * k, -26 * k, 8 * k); g.closePath(); };
  shield(1.2); g.fill(); g.save(); shield(1); g.clip(); for (const [x, y, c] of [[-27, -37, navy], [0, -37, '#cf2630'], [-27, 0, '#cf2630'], [0, 0, navy]] as const) { g.fillStyle = c; g.fillRect(x, y, 27, 37); } g.fillStyle = gold; g.fillRect(-1.3, -37, 2.6, 75); g.fillRect(-27, -1.3, 54, 2.6);
  g.fillStyle = '#f3efe3'; for (const [x, y] of [[-13, -18], [13, -18], [-12, 13], [12, 13]]) { g.beginPath(); g.ellipse(x, y, 3, 9, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(x - 5, y, 2.2, 6, -0.6, 0, 7); g.ellipse(x + 5, y, 2.2, 6, 0.6, 0, 7); g.fill(); g.fillRect(x - 6, y + 2, 12, 2); } g.restore(); g.restore();
};
