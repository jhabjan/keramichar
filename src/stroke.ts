/** Trag koji je igrač povukao po podu; alat ga prati točku po točku, pa ne reže početak ni zavoje. */
const smooth = (v: number, a: number, b: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
export class Stroke {
  /** Dokle je alat stigao. */
  x = 0; z = 0; live = false; id = -1; /** Alat je sjeo na početak i smije krenuti. */ seated = false; seat = 0;
  private pts: [number, number][] = []; private rx = 0; private rz = 0; private fx = 0; private fz = 0; private ax = 0; private far = false;
  begin(id: number, x: number, z: number): void { this.id = id; this.live = true; this.seated = this.far = false; this.seat = 0; this.pts = []; this.x = this.rx = this.fx = x; this.z = this.rz = this.fz = z; }
  /** Nova točka pod mišem. `straight` ravna sitno skretanje kad potez ide uz rub pločice; kosi i zavijeni potezi ostaju kakvi jesu. */
  add(x: number, z: number, straight: boolean): void {
    const dx = x - this.rx, dz = z - this.rz, ds = Math.hypot(dx, dz); if (ds < (this.far ? 0.0008 : 0.012)) return; const share = dx * dx / (ds * ds);
    this.ax = this.far ? this.ax + (share - this.ax) * (1 - Math.exp(-ds / 0.03)) : share; this.far = true; this.rx = x; this.rz = z;
    if (straight) {
      const hold = (v: number, f: number, w: number) => { const n = f + (v - f) * (1 - Math.exp(-ds / (0.002 + 0.2 * w))); return Math.min(v + 0.04, Math.max(v - 0.04, n)); };
      this.fx = hold(x, this.fx, 1 - smooth(this.ax, 0.05, 0.18)); this.fz = hold(z, this.fz, 1 - smooth(1 - this.ax, 0.05, 0.18));
    } else { this.fx = x; this.fz = z; }
    this.pts.push([this.fx, this.fz]);
  }
  /** Koliko je traga još ispred alata. */
  get left(): number { let l = 0, x = this.x, z = this.z; for (const [a, b] of this.pts) { l += Math.hypot(a - x, b - z); x = a; z = b; } return l; }
  step(dt: number): void {
    let go = Math.min(1.8, this.left * 14 + 0.05) * dt;
    while (this.pts.length && go > 0) { const [a, b] = this.pts[0], l = Math.hypot(a - this.x, b - this.z); if (l <= go) { this.x = a; this.z = b; go -= l; this.pts.shift(); } else { this.x += (a - this.x) * go / l; this.z += (b - this.z) * go / l; go = 0; } }
  }
}
