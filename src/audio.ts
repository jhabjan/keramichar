import { STATIONS } from './stations.ts';
import type { Station } from './stations.ts';

/** Svi zvukovi se sintetiziraju, bez snimki; samo radio može svirati prijenos uživo. */
export class Sound {
  private ctx: AudioContext | null = null; private out!: GainNode; private noise!: AudioBuffer;
  private layers = {} as Record<'wet' | 'teeth' | 'grit' | 'ring' | 'rubber' | 'cloth' | 'knee', { g: GainNode; f: BiquadFilterNode; s: AudioBufferSourceNode }>; private radioG!: GainNode; private next = 0; private step = 0; private timer = 0;
  private _on = true; private _radio = true; private _station: Station = 'max'; private live: HTMLAudioElement | null = null; private liveG!: GainNode; private hiss!: GainNode; private box!: GainNode; private pan!: StereoPannerNode; private shade!: BiquadFilterNode; private face!: GainNode; private dead = false; private lost = false; private wait = 0;
  /** Zove se kad prijenos nije dostupan pa radio prelazi na glazbu iz igre. */
  onLost: () => void = () => {};
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext(); this.out = c.createGain(); this.out.gain.value = this._on ? 0.8 : 0;
    const comp = c.createDynamicsCompressor();
    // kratka jeka prazne kupaonice
    const ir = c.createBuffer(2, c.sampleRate * 0.9, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 5); }
    const rev = c.createConvolver(); rev.buffer = ir; const wet = c.createGain(); wet.gain.value = 0.28;
    this.out.connect(comp); this.out.connect(rev).connect(wet).connect(comp); comp.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const n = this.noise.getChannelData(0); for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    // zrnca pijeska pod metalom
    const sr = c.sampleRate, grit = c.createBuffer(1, sr * 3, sr), gd = grit.getChannelData(0), mush = c.createBuffer(1, sr * 3, sr), wd = mush.getChannelData(0);
    for (let k = 0; k < 2600; k++) { const at = Math.floor(Math.random() * gd.length), len = 20 + Math.random() * 190, amp = Math.random() ** 3; for (let i = 0; i < len && at + i < gd.length; i++) gd[at + i] += (Math.random() * 2 - 1) * amp * (1 - i / len); }
    // gusta pasta: tamni šum koji se sporo i nepravilno opire, sa sitnim pijeskom u sebi
    { let br = 0, drag = 0.7, want = 0.7; const fade = sr * 0.08; for (let i = 0; i < wd.length; i++) { if (i % 900 === 0) want = 0.45 + Math.random() * 0.55; drag += (want - drag) * 0.0009; const w = Math.random() * 2 - 1; br = br * 0.955 + w * 0.045; wd[i] = (br * 3.4 + w * 0.05 + gd[i] * 0.12) * drag * Math.min(1, i / fade, (wd.length - i) / fade); } }
    const layer = (buf: AudioBuffer, type: BiquadFilterType, f: number, q: number) => { const src = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); src.buffer = buf; src.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; src.connect(fl).connect(g).connect(this.out); src.start(0, Math.random() * 2); return { g, f: fl, s: src }; };
    this.layers = { wet: layer(mush, 'lowpass', 900, 0.6), teeth: layer(this.noise, 'bandpass', 3400, 2.2), grit: layer(grit, 'highpass', 1700, 0.5), ring: layer(this.noise, 'bandpass', 5300, 14), rubber: layer(this.noise, 'bandpass', 640, 1.1), cloth: layer(this.noise, 'bandpass', 1500, 0.5), knee: layer(grit, 'lowpass', 850, 0.7) };
    this.radioG = c.createGain(); this.radioG.gain.value = 0; this.box = c.createGain(); this.pan = c.createStereoPanner();
    // iz kutije: izravan zvuk ovisi o tome kamo je glava okrenuta, a odjek kupaonice čuje se sa svih strana jednako
    this.shade = c.createBiquadFilter(); this.shade.type = 'lowpass'; this.shade.frequency.value = 5000; this.shade.Q.value = 0.4; this.face = c.createGain(); this.face.gain.value = 0.4; this.box.gain.value = 0.5; this.box.channelCount = 1; this.box.channelCountMode = 'explicit'; /* jedan zvučnik, dakle mono */
    this.box.connect(this.shade).connect(this.face).connect(this.pan).connect(this.out); const walls = c.createGain(); walls.gain.value = 0.07; this.box.connect(walls).connect(rev);
    this.liveG = c.createGain(); this.liveG.gain.value = 0; const h2 = c.createBiquadFilter(), l2 = c.createBiquadFilter(), pk = c.createBiquadFilter(); h2.type = 'highpass'; h2.frequency.value = 280; l2.type = 'lowpass'; l2.frequency.value = 4800; pk.type = 'peaking'; pk.frequency.value = 1500; pk.gain.value = 5; this.liveG.connect(h2).connect(pk).connect(l2).connect(this.box);
    this.hiss = c.createGain(); this.hiss.gain.value = 0; const hs = c.createBufferSource(), hf = c.createBiquadFilter(); hs.buffer = this.noise; hs.loop = true; hf.type = 'bandpass'; hf.frequency.value = 2100; hf.Q.value = 0.5; hs.connect(hf).connect(this.hiss).connect(this.box); hs.start();
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 420; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; this.radioG.connect(hp).connect(lp).connect(this.box);
    this.next = c.currentTime + 0.3; this.timer = window.setInterval(() => this.tune(), 120); this.applyRadio();
  }
  set on(v: boolean) { this._on = v; if (this.ctx) this.out.gain.setTargetAtTime(v ? 0.8 : 0, this.ctx.currentTime, 0.05); }
  set radio(v: boolean) { if (v !== this._radio) { this._radio = v; this.lost = false; this.applyRadio(); } }
  set station(v: Station) { if (v !== this._station) { this._station = v; this.lost = false; this.applyRadio(); } }
  private mine: { on: boolean; radio: boolean; station: Station; volume: number; dead: boolean; allow: boolean } | null = null;
  /** Gledatelj čuje radio majstora kojeg gleda: stanicu (prazno je ugašen radio) i glasnoću. `null` vraća njegov vlastiti radio. */
  hear(o: { radio: Station | ''; volume: number } | null) {
    const m = this.mine;
    if (!o) { if (!m) return; this.mine = null; this.on = m.on; this._radio = m.radio; this._station = m.station; this.volume = m.volume; this.dead = m.dead; this._allow = m.allow; this.lost = false; this.applyRadio(); return; }
    if (!m) { this.mine = { on: this._on, radio: this._radio, station: this._station, volume: this.volume, dead: this.dead, allow: this._allow }; this._radio = false; this.dead = false; this._allow = true; this.on = true; this.start(); }
    const radio = !!o.radio, station = o.radio || this._station, turn = radio !== this._radio || station !== this._station; this._radio = radio; this._station = station; this.volume = o.volume; this.placeRadio(1, 0, 1); if (turn) { this.lost = false; this.applyRadio(); }
  }
  /** Dok igrač ne odabere što smije, radio šuti i nikoga ne zove. */
  private _allow = false; set allow(v: boolean) { if (v !== this._allow) { this._allow = v; this.applyRadio(); } }
  /** Radio svira tek kad igra krene; na početnom ekranu je tišina. Gledatelj ga čuje i bez svoje igre. */
  private _play = false; set playing(v: boolean) { if (v !== this._play) { this._play = v; this.lost = false; this.applyRadio(); } }
  /** Glasnoća radija od 0 do 1; 0,6 je kako je ugođen. */
  volume = 0.6;
  /** Udaljenost, strana i smjer radija: `front` je 1 kad gledaš ravno u njega, 0 kad je sa strane, a -1 kad ti je iza leđa. Straga je tiši i mukliji. */
  placeRadio(dist: number, side: number, front: number) { if (!this.ctx) return; const t = this.ctx.currentTime, k = Math.max(0, (1 + front) / 2) ** 1.5; this.box.gain.setTargetAtTime(Math.min(1.5, 0.95 / Math.max(0.5, dist)) * (this.volume / 0.6) ** 1.6 * (this.hush ? 0.3 : 1), t, 0.06); this.face.gain.setTargetAtTime(0.17 + 0.58 * k, t, 0.12); this.shade.frequency.setTargetAtTime(1100 + 5400 * k, t, 0.12); this.pan.pan.setTargetAtTime(Math.max(-0.7, Math.min(0.7, side)), t, 0.1); }
  /** Uključi ono što radio treba svirati: prijenos uživo ili glazbu iz igre. */
  private applyRadio() {
    const c = this.ctx; if (!c) return; const t = c.currentTime, on = this._allow && (this._play || !!this.mine) && this._radio && !this.dead, live = on && !this.lost && this._station !== 'game', key = live ? STATIONS[this._station].url : '';
    this.radioG.gain.setTargetAtTime(on && !live ? 0.075 : 0, t, 0.08); clearTimeout(this.wait);
    if (!live) { this.liveG.gain.setTargetAtTime(0, t, 0.04); this.hiss.gain.setTargetAtTime(0, t, 0.05); if (this.live) { this.live.pause(); this.live.removeAttribute('src'); this.live.load(); this.live.dataset.key = ''; } return; }
    if (!this.live) { const a = this.live = new Audio(); a.crossOrigin = 'anonymous'; a.preload = 'none'; c.createMediaElementSource(a).connect(this.liveG); const lose = () => { if (this._radio && !this.dead && a.dataset.key) { this.lost = true; this.applyRadio(); if (!this.mine) this.onLost(); } }; a.addEventListener('error', lose); a.addEventListener('playing', () => { clearTimeout(this.wait); const n = c.currentTime; this.hiss.gain.setTargetAtTime(0.004, n, 0.25); this.liveG.gain.setTargetAtTime(0.6, n, 0.3); }); a.addEventListener('lose', lose); }
    if (this.live.dataset.key !== key) { this.live.dataset.key = key; this.live.src = key; this.liveG.gain.setTargetAtTime(0, t, 0.03); this.hiss.gain.setTargetAtTime(0.09, t, 0.04); }
    const a = this.live; this.wait = window.setTimeout(() => a.dispatchEvent(new Event('lose')), 12000); a.play().catch((e: Error) => { if (e.name === 'NotSupportedError') a.dispatchEvent(new Event('lose')); });
  }
  get radioState() { return { on: this._radio && !this.dead, station: this._station, lost: this.lost, playing: !!this.live && !this.live.paused && this.live.readyState > 2, at: this.live?.currentTime ?? 0, level: this.liveG?.gain.value ?? 0 }; }
  /** Prekidač radija: škljoc. */
  click() { this.tone(2300, 1500, 0.018, 0.12, 'square'); this.burst(3000, 2, 0.02, 0.25); }
  /** Radio se raspada: plastika, zvučnik zakrči i utihne, dijelovi zazvone po pločicama. */
  radioDie() {
    const c = this.ctx; if (c && this._radio && !this.dead) { const t = c.currentTime; this.hiss.gain.cancelScheduledValues(t); this.hiss.gain.setValueAtTime(0.35, t); for (let i = 1; i < 9; i++) this.hiss.gain.setValueAtTime(Math.random() < 0.5 ? 0.3 : 0.01, t + i * 0.045); this.hiss.gain.setValueAtTime(0, t + 0.42); this.tone(880, 70, 0.4, 0.12, 'sawtooth'); }
    this.burst(900, 0.7, 0.14, 1); this.burst(2600, 0.9, 0.09, 0.9); this.tone(150, 60, 0.13, 0.6); for (let i = 0; i < 22; i++) window.setTimeout(() => { const p = Math.random(); this.burst(1500 + p * 3800, 3 + p * 6, 0.03 + 0.03 * p, 0.32 * (1 - i / 26)); if (p > 0.72) this.tone(1500 + p * 2600, 1400 + p * 2500, 0.05, 0.05, 'triangle'); }, 60 + i * 34 + Math.random() * 60);
    this.dead = true; window.setTimeout(() => this.applyRadio(), 430);
  }
  /** Šuplji udarac po plastičnom kućištu. */
  plastic(p: number) { this.burst(780, 1.6, 0.07, 0.5 * p + 0.15); this.tone(210, 130, 0.07, 0.3 * p + 0.08, 'triangle'); if (p > 0.35) { this.burst(3100, 3, 0.05, 0.4 * p); const c = this.ctx; if (c && this._radio) { const t = c.currentTime; this.liveG.gain.setTargetAtTime(0.02, t, 0.01); this.liveG.gain.setTargetAtTime(this._station !== 'game' && !this.lost ? 0.6 : 0, t + 0.25, 0.05); } } }
  /** Ljepilo se opire: tupo škripanje i pucketanje pod naponom. */
  strain(p: number) { this.burst(170 + 160 * Math.random(), 5, 0.12, 0.35 * p + 0.1); if (Math.random() < 0.5) this.tone(95 + 40 * Math.random(), 120 + 60 * p, 0.1, 0.1 * p); if (Math.random() < 0.35 + 0.4 * p) this.burst(2300 + Math.random() * 1500, 6, 0.014, 0.25); }
  /** Popuštanje: dugo, gusto trganje mase od poleđine. */
  peel(len: number) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.noise; f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(240, t); f.frequency.exponentialRampToValueAtTime(1500, t + len); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.75, t + 0.06); for (let i = 1; i < 14; i++) g.gain.linearRampToValueAtTime((0.2 + 0.6 * Math.random()) * (1 - i / 17), t + 0.06 + (len - 0.06) * i / 14); g.gain.linearRampToValueAtTime(0.0001, t + len + 0.05);
    n.connect(f).connect(g).connect(this.out); n.start(t, Math.random()); n.stop(t + len + 0.1); this.tone(70, 130, 0.12, 0.4); for (let i = 0; i < 9; i++) window.setTimeout(() => this.burst(1700 + Math.random() * 2600, 5, 0.012, 0.22), 120 + Math.random() * len * 1000);
  }
  radioGone() { this.dead = true; this.applyRadio(); }
  /** Tanki pucketaj glazure. */
  tick() { this.burst(6200, 5, 0.012, 0.6); window.setTimeout(() => this.burst(4800, 6, 0.016, 0.4), 38); this.tone(3900, 3300, 0.03, 0.08); }
  radioNew() { this.dead = false; this.lost = false; this.applyRadio(); }
  pause(p: boolean) { if (p) this.live?.pause(); else if (this.live?.dataset.key) this.applyRadio(); if (this.ctx) void (p ? this.ctx.suspend() : this.ctx.resume()); }
  private burst(f: number, q: number, dur: number, gain: number, type: BiquadFilterType = 'bandpass') { if (!(gain > 1e-4)) return;
    const c = this.ctx; if (!c) return; const s = c.createBufferSource(); s.buffer = this.noise; const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = c.createGain(), t = c.currentTime;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(b).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + dur);
  }
  private tone(f0: number, f1: number, dur: number, gain: number, type: OscillatorType = 'sine', delay = 0, to: AudioNode = this.out) { if (!(gain > 1e-4)) return;
    const c = this.ctx; if (!c) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay; o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(to); o.start(t); o.stop(t + dur + 0.02);
  }
  private motorO: { o: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode; g: GainNode } | null = null;
  /** Motor mješalice: `speed` 0 do 1, `drag` koliko ga masa koči. */
  motor(speed: number, drag: number) {
    const c = this.ctx; if (!c) return; if (!this.motorO) { if (speed < 0.02) return; const o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), g2 = c.createGain(); o.type = 'sawtooth'; o2.type = 'square'; g2.gain.value = 0.35; f.type = 'lowpass'; f.Q.value = 1.2; g.gain.value = 0; o.connect(f); o2.connect(g2).connect(f); f.connect(g).connect(this.out); o.start(); o2.start(); this.motorO = { o, o2, f, g }; }
    const M = this.motorO, t = c.currentTime, n = 34 + 128 * speed * (1 - 0.32 * drag); M.o.frequency.setTargetAtTime(n, t, 0.07); M.o2.frequency.setTargetAtTime(n * 6.02, t, 0.07); M.f.frequency.setTargetAtTime(300 + 1500 * speed, t, 0.06); M.g.gain.setTargetAtTime(speed < 0.02 ? 0 : 0.055 + 0.07 * speed, t, 0.06); this.lay('wet', speed * (0.3 + 0.5 * drag), 420 + 500 * speed, 0.7 + 0.6 * speed); this.lay('teeth', speed * 0.04, 3600);
  }
  /** Mlaz vode u kantu ili prah s lopatice. */
  pour(v: number, dry = false) { if (!this.ctx) return; if (dry) { this.lay('grit', v * 0.3, 2600, 1.4); this.lay('cloth', v * 0.3, 3000); return; } this.lay('rubber', v * 0.34, 900 + 500 * Math.random(), 1.1); if (v > 0.1 && Math.random() < 0.5) { const f = 420 + 700 * Math.random(); this.tone(f, f * 1.5, 0.05, 0.035 * v); } }
  dig() { this.burst(2300, 0.6, 0.28, 0.4); this.burst(900, 0.5, 0.2, 0.25); this.tone(1500, 1430, 0.12, 0.025); }
  plop() { this.burst(240, 1.1, 0.14, 0.6); this.tone(120, 58, 0.13, 0.25); }
  shard(p: number) { const f = 1500 + Math.random() * 900; this.tone(f, f * 0.97, 0.12, 0.11 * p, 'triangle'); this.tone(f * 2.71, f * 2.6, 0.07, 0.06 * p); this.burst(3300, 2.5, 0.05, 0.4 * p); if (Math.random() < 0.6) window.setTimeout(() => { this.tone(f * 1.2, f * 1.15, 0.06, 0.05 * p, 'triangle'); this.burst(4200, 3, 0.03, 0.2 * p); }, 55 + Math.random() * 60); }
  /** Otvaranje boce: čep i mjehurići. */
  fizz() { this.tick(); const c = this.ctx; if (!c) return; for (let i = 0; i < 16; i++) window.setTimeout(() => this.burst(5200 + Math.random() * 3000, 1.2, 0.05, 0.16 * (1 - i / 16)), 60 + i * 42); }
  /** Staklo dotakne pločicu ili staklo. */
  clink(p: number) { const f = 2350 + 500 * Math.random(); this.tone(f, f * 0.995, 0.22, 0.07 * p, 'sine'); this.tone(f * 2.32, f * 2.31, 0.12, 0.035 * p); this.burst(1500, 2, 0.025, 0.3 * p); }
  /** Mlaz u čašu: što je punija, to je ton viši. */
  fill(v: number, full: number) { if (!this.ctx) return; if (!v && !this.filling) return; this.filling = v > 0; this.lay('rubber', Math.min(1, v) * 0.17, 1000 + 1500 * full + 300 * Math.random(), 1.5); if (v > 0.1 && Math.random() < 0.4) { const f = 520 + 900 * full + 260 * Math.random(); this.tone(f, f * 1.35, 0.045, 0.03 * v); } } private filling = false;
  /** Zagriz: kora zapucketa, a sredina popusti. */
  bite() { for (let i = 0; i < 11; i++) window.setTimeout(() => this.burst(2300 + Math.random() * 3600, 3, 0.016, 0.34 * (1 - i / 14)), i * 13 + Math.random() * 14); this.burst(560, 0.9, 0.15, 0.4); window.setTimeout(() => this.burst(380, 1.2, 0.1, 0.25), 110); }
  chew(p: number) { this.burst(420 + 260 * Math.random(), 1.6, 0.085, 0.24 * p); if (Math.random() < 0.6) window.setTimeout(() => this.burst(1500 + 900 * Math.random(), 2.2, 0.03, 0.09 * p), 30 + 30 * Math.random()); }
  /** Masni papir. */
  paper(p: number) { for (let i = 0; i < 8; i++) window.setTimeout(() => this.burst(3000 + Math.random() * 3800, 1.5, 0.022, 0.17 * p * (0.4 + Math.random())), i * 24 + Math.random() * 26); }
  /** Čep piva: upaljač zapne, škljocne i zašišti. */
  psst() { this.burst(3300, 4, 0.02, 0.7); this.tone(1500, 900, 0.04, 0.16, 'triangle'); this.tone(330, 720, 0.07, 0.2); this.burst(6100, 0.7, 0.4, 0.4); for (let i = 0; i < 14; i++) window.setTimeout(() => this.burst(5400 + Math.random() * 2800, 1.2, 0.05, 0.11 * (1 - i / 14)), 300 + i * 48); }
  /** Lim čepa poskoči po pločici. */
  tinkle() { for (let i = 0; i < 6; i++) window.setTimeout(() => { const f = 3600 + Math.random() * 900; this.tone(f, f * 0.985, 0.05, 0.06 * (1 - i / 7), 'triangle'); this.burst(5200, 5, 0.012, 0.2 * (1 - i / 7)); }, i * 78 - i * i * 6); }
  hic() { this.vocal(0.13, 0.3, 0.9, 205, [560, 1250, 2700], 0.1, 1.5); this.burst(420, 1.5, 0.05, 0.12); }
  gulp() { this.tone(190, 330, 0.09, 0.2); this.burst(420, 2.4, 0.09, 0.28); window.setTimeout(() => this.tone(260, 140, 0.07, 0.12), 90); }
  /** Gumena patkica. */
  squeak() { this.tone(620, 1180, 0.09, 0.16, 'square'); this.tone(1240, 2300, 0.08, 0.05); window.setTimeout(() => { this.tone(1020, 540, 0.13, 0.13, 'square'); this.burst(2600, 1.4, 0.1, 0.12); }, 105); }
  /** Kucanje po limenci u cijevi. */
  knock() { this.tone(410, 380, 0.16, 0.22, 'triangle'); this.tone(1270, 1240, 0.12, 0.08); this.burst(900, 3, 0.05, 0.4); }
  burp() { this.vocal(0.42, 0.26, 0.9, 74, [340, 760, 2100], 0.12, 0.7); }
  sigh(p: number) { this.vocal(0.95, 0.13 * p, 0.05, 90, [620, 1350, 2700], 1); if (this.ctx) this.breathAt = this.ctx.currentTime + 1.3; }
  drag() { const c = this.ctx; if (!c) return; this.vocal(1.1, 0.07, 0, 0, [1500, 2900, 4600], 1); for (let i = 0; i < 9; i++) window.setTimeout(() => this.burst(5200 + Math.random() * 2500, 4, 0.012, 0.1), 100 + Math.random() * 900); this.breathAt = c.currentTime + 1.6; }
  flint(ok: boolean) { this.burst(4600, 1.6, 0.045, 0.42); this.tone(2900, 2500, 0.02, 0.06); if (ok) window.setTimeout(() => this.burst(900, 0.5, 0.3, 0.12), 40); }
  /** Vlažna šnita se odlijepi od donje. */
  unstick() { for (let i = 0; i < 5; i++) window.setTimeout(() => this.burst(900 + 500 * Math.random(), 1.1, 0.035, 0.05 + 0.02 * i), 45 * i); window.setTimeout(() => this.burst(480, 1.3, 0.05, 0.16), 250); }
  /** Vatra pucketa. */
  crackle(p: number) { this.burst(1400 + 3800 * Math.random(), 3.5, 0.012 + 0.02 * Math.random(), 0.32 * p); if (Math.random() < 0.3) this.burst(210 + 120 * Math.random(), 0.7, 0.22, 0.16 * p); }
  /** Voda na vatri. */
  sizzle(p: number) { this.burst(4300 + 1500 * Math.random(), 0.5, 0.35, 0.22 * p); }
  /** Platno padne na pločicu, suho ili mokro. */
  flop(wet: number) { this.burst(420 - 160 * wet, 0.8, 0.09, 0.2 + 0.4 * wet); if (wet > 0.3) this.burst(1500, 0.9, 0.07, 0.2 * wet); }
  hissOut() { this.burst(5200, 0.8, 0.32, 0.2); }
  private lay(k: keyof Sound['layers'], gain: number, freq?: number, rate?: number) {
    const l = this.layers[k], t = this.ctx!.currentTime; l.g.gain.setTargetAtTime(gain, t, 0.028); if (freq) l.f.frequency.setTargetAtTime(freq, t, 0.04); if (rate) l.s.playbackRate.setTargetAtTime(rate, t, 0.05);
  }
  /**
   * Povlačenje alata. `load` je masa na gleteru 0..1: pun gleter gusto i prigušeno klizi, a prazan struže zubcima po betonu.
   * `tile` je dio oštrice koji je na keramici, `kind` 0 gleter, 1 gumena gladilica, 2 spužva.
   */
  scrape(speed: number, load = 0, kind = 0, tile = 0) {
    if (!this.ctx) return; const s = Math.min(1, speed / 0.7), v = s < 0.012 ? 0 : Math.pow(s, 0.6), dry = Math.pow(1 - load, 1.6);
    if (kind === 0) {
      this.lay('wet', v * load * 0.95, 620 + 520 * s, 0.8 + 0.35 * s);
      this.lay('teeth', v * (0.05 + 0.34 * dry) * (1 - tile * 0.5), 2300 + 1900 * s + 500 * dry, 0.8 + 0.5 * s);
      this.lay('grit', v * (0.08 + 0.85 * dry) * (1 - tile * 0.85), 1500 + 900 * dry, 0.7 + 0.8 * s);
      this.lay('ring', v * tile * (0.25 + 0.9 * dry), 4700 + 1500 * s); this.lay('rubber', 0);
    } else if (kind === 3) {
      // kanta po podu: šuplje, hrapavo guranje; load = koliko je teška
      this.lay('rubber', v * (0.35 + 0.4 * load), 190 + 170 * s, 0.6 + 0.4 * s); this.lay('grit', v * (0.3 + 0.35 * load), 900 + 500 * s, 0.55 + 0.4 * s); this.lay('wet', v * 0.12 * (1 - load), 500, 0.8); this.lay('teeth', 0); this.lay('ring', 0);
    } else if (kind === 1) {
      // fugiranje: puna guma gnječi pijesak u masi, a prazna i strma cvili po glazuri (tile = koliko je strma)
      this.lay('wet', v * (0.1 + 0.6 * load), 520 + 380 * s, 0.75 + 0.4 * s); this.lay('grit', v * (0.1 + 0.42 * load), 1700 + 500 * s, 0.8 + 0.3 * s);
      this.lay('rubber', v * (0.16 + 0.34 * tile * (1 - 0.6 * load)), 520 + 460 * s + 260 * tile, 0.9 + 0.3 * s); this.lay('teeth', 0); this.lay('ring', 0);
    } else {
      this.lay('wet', v * (kind === 2 ? 0.5 : 0.32), kind === 2 ? 800 : 600, 1 + 0.5 * s); this.lay('rubber', v * (kind === 1 ? 0.3 : 0.16), kind === 1 ? 560 + 520 * s : 380 + 260 * s);
      this.lay('grit', kind === 1 ? v * 0.22 : 0, 2100, 0.8); this.lay('teeth', 0); this.lay('ring', 0);
    }
  }
  /** Tijelo: šuškanje jakne prati brzinu ruke, koljena se vuku po betonu. */
  motion(armSpeed: number, walk: number) { if (!this.ctx) return; const a = Math.min(1, armSpeed / 1.6); this.lay('cloth', 0.055 * a * a + 0.02 * Math.min(1, walk), 1200 + 900 * a); this.lay('knee', 0.5 * Math.min(1, walk / 0.6), 700, 0.6 + walk * 0.5); }

  // ---- disanje i glas ----
  private breathAt = 0; private inhale = true;
  private vocal(dur: number, gain: number, voice: number, pitch: number, formants: number[], air: number, fall = 0.8) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + 0.01, env = c.createGain(), n = c.createBufferSource(), ng = c.createGain(); n.buffer = this.noise; ng.gain.value = air;
    env.gain.setValueAtTime(0.0001, t); env.gain.linearRampToValueAtTime(gain, t + dur * (voice ? 0.13 : 0.38)); env.gain.setValueAtTime(gain * 0.92, t + dur * 0.45); env.gain.exponentialRampToValueAtTime(0.0002, t + dur);
    const mix = c.createGain(); n.connect(ng).connect(mix); n.start(t, Math.random()); n.stop(t + dur + 0.05);
    if (voice > 0) { const o = c.createOscillator(), og = c.createGain(), jit = c.createOscillator(), jg = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(pitch * 1.12, t); o.frequency.exponentialRampToValueAtTime(pitch * fall, t + dur); jit.frequency.value = 23 + Math.random() * 14; jg.gain.value = pitch * 0.045; jit.connect(jg).connect(o.frequency); og.gain.value = voice; o.connect(og).connect(mix); o.start(t); jit.start(t); o.stop(t + dur + 0.05); jit.stop(t + dur + 0.05); }
    formants.forEach((f, i) => { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f * (0.96 + Math.random() * 0.08); b.Q.value = voice ? 7 - i : 2.4; const g = c.createGain(); g.gain.value = [1, 0.62, 0.3][i]; mix.connect(b).connect(g).connect(env); });
    env.connect(this.out);
  }
  /** Zovi svaki kadar; `effort` 0 miran, 1 zadihan. */
  breathe(effort: number) {
    const c = this.ctx; if (!c || c.state !== 'running' || c.currentTime < this.breathAt) return;
    const cycle = 4.3 - 2.9 * effort, inn = this.inhale, d = cycle * (inn ? 0.36 : 0.44) * (0.9 + Math.random() * 0.2), g = (0.035 + 0.3 * effort * effort) * (0.85 + Math.random() * 0.3);
    if (inn) this.vocal(d, g * 0.7, 0, 0, [980, 2100, 3700], 1); else this.vocal(d, g, effort > 0.72 && Math.random() < 0.4 ? 0.12 : 0, 96, [560, 1250, 2550], 1);
    this.breathAt = c.currentTime + d + cycle * (inn ? 0.03 : 0.17); this.inhale = !inn;
  }
  /** Stenjanje: 0.2 kratko „hm”, 1 pravi „uff”. */
  grunt(power: number) {
    if (!this.ctx) return; const p = 92 + Math.random() * 22, d = 0.16 + 0.32 * power + Math.random() * 0.08; this.vocal(d, 0.1 + 0.26 * power, 0.55, p, power > 0.55 ? [610, 1040, 2450] : [360, 900, 2300], 0.22 + 0.3 * power, 0.72);
    this.inhale = true; this.breathAt = this.ctx.currentTime + d + 0.12;
  }
  kneePop() { this.burst(1500, 2, 0.018, 0.5); this.tone(230, 120, 0.03, 0.25); }
  /** Uzimanje alata: metal, guma ili plastika. */
  pick(kind: 'metal' | 'rubber' | 'soft') { this.burst(kind === 'soft' ? 500 : 1100, 0.7, 0.07, 0.22); if (kind === 'metal') { this.tone(2350, 2310, 0.32, 0.05); this.tone(3870, 3820, 0.2, 0.03); } if (kind === 'rubber') this.tone(170, 110, 0.08, 0.2); }
  suction(on: boolean) { if (on) { this.burst(420, 2, 0.14, 0.5); this.tone(90, 240, 0.09, 0.3); } else { this.tone(260, 640, 0.05, 0.35); this.burst(900, 1.5, 0.05, 0.4); } }
  /** Gleter zareže u gustu masu, izvuče je i okrzne rub kante. */
  scoop() {
    const c = this.ctx; if (!c) return; const t = c.currentTime, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.noise; f.type = 'lowpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(980, t + 0.2); f.frequency.exponentialRampToValueAtTime(300, t + 0.5); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.55, t + 0.14); g.gain.linearRampToValueAtTime(0.3, t + 0.3); g.gain.exponentialRampToValueAtTime(0.0002, t + 0.52);
    n.connect(f).connect(g).connect(this.out); n.start(t, Math.random()); n.stop(t + 0.55); this.tone(105, 62, 0.16, 0.22); window.setTimeout(() => { this.tone(1840, 1790, 0.2, 0.05); this.burst(620, 1.4, 0.07, 0.4); }, 440);
  }
  setDown() { this.burst(900, 0.8, 0.12, 0.45); this.tone(210, 120, 0.16, 0.3); }
  /** Puna pločica zvuči tupo, a šuplja zvoni. */
  tap(power: number, fill: number) {
    const hollow = 1 - fill, g = 0.35 + 0.6 * power; this.tone(120, 58, 0.13, g); this.burst(330, 0.9, 0.06, g * 0.7);
    this.tone(410 + 60 * hollow, 380, 0.05 + 0.3 * hollow, 0.32 * hollow * g, 'triangle'); this.tone(1130, 1090, 0.04 + 0.2 * hollow, 0.13 * hollow * g);
  }
  crack() { for (let i = 0; i < 5; i++) window.setTimeout(() => this.burst(2400 + i * 700, 3, 0.09, 0.9), i * 23); this.tone(300, 90, 0.2, 0.5, 'triangle'); }
  clatter(p: number) { for (let i = 0; i < 4; i++) window.setTimeout(() => { this.tone(1900 - i * 210, 1700 - i * 200, 0.07, 0.16 * p + 0.05, 'triangle'); this.burst(2600, 4, 0.05, 0.3 * p + 0.1); }, i * 48 + i * i * 9); }
  glass() { for (let i = 0; i < 9; i++) window.setTimeout(() => this.tone(3200 + Math.random() * 3600, 3000 + Math.random() * 3000, 0.09 + Math.random() * 0.12, 0.07), i * 19 + Math.random() * 30); this.burst(5200, 1.5, 0.14, 0.5); }
  /** Mobitel na podu: dva kratka trilera i zujanje po betonu. */
  ring() { for (const d of [0, 0.62]) { for (let i = 0; i < 8; i++) this.tone(i % 2 ? 1568 : 1245, i % 2 ? 1566 : 1243, 0.06, 0.1, 'triangle', d + i * 0.056); } for (let i = 0; i < 9; i++) window.setTimeout(() => this.burst(170, 5, 0.06, 0.28), i * 120); }
  /** Glas iz malog zvučnika: riječi se ne razaznaju, samo ton. */
  mumble(text: string) { const n = Math.min(18, Math.round(text.length / 4)), b = 190 + 90 * Math.random(); for (let i = 0; i < n; i++) { if (i % 6 === 5) continue; const f = b * (0.9 + 0.35 * Math.random()), d = i * 0.115; this.tone(f * 2, f * (1.8 + 0.5 * Math.random()), 0.085, 0.045, 'square', d); this.tone(f * 5, f * 4.6, 0.06, 0.02, 'sawtooth', d); } }
  /** Dok traje poziv, radio se stiša. */
  hush = false;
  ding() { this.tone(1320, 1318, 0.16, 0.1); this.tone(1760, 1757, 0.26, 0.1, 'sine', 0.11); }
  /** Spužva uroni u vodu. */
  plunge() { this.burst(420, 0.7, 0.32, 0.6); this.burst(1500, 0.6, 0.2, 0.32); this.tone(190, 90, 0.16, 0.14); for (let i = 0; i < 4; i++) window.setTimeout(() => this.drip('water', 0.002), 160 + i * 90 + Math.random() * 60); }
  /** Gnječenje pod vodom, p = koliko jako. */
  slosh(p: number) { this.burst(360 + Math.random() * 240, 0.8, 0.26, 0.42 * p); window.setTimeout(() => this.burst(900 + Math.random() * 500, 0.7, 0.18, 0.2 * p), 90); }
  /** Cijeđenje: mlaz koji slabi, uz škripu mokre spužve. */
  wring(len: number) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.noise; n.loop = true; f.type = 'bandpass'; f.frequency.setValueAtTime(1900, t); f.frequency.linearRampToValueAtTime(3100, t + len); f.Q.value = 0.6; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.26, t + 0.14); g.gain.exponentialRampToValueAtTime(0.004, t + len); g.gain.linearRampToValueAtTime(0, t + len + 0.05);
    n.connect(f).connect(g).connect(this.out); n.start(t, Math.random()); n.stop(t + len + 0.1); this.burst(520, 3, 0.3, 0.16);
  }
  /** Kap: na pod tupo, u vodu zvonko. */
  drip(where: 'floor' | 'water', r: number) { const k = Math.min(1, r / 0.0024); if (where === 'water') { const f = 900 + Math.random() * 900; this.tone(f, f * 1.7, 0.045, 0.045 * k); } else { this.burst(2400 + Math.random() * 1400, 1.6, 0.018, 0.17 * k); this.tone(330, 210, 0.02, 0.03 * k); } }
  good() { [523, 659, 784].forEach((f, i) => this.tone(f, f, 0.5, 0.1, 'triangle', i * 0.12)); }
  /** Radio svira valcer koji se stalno iznova slaže. */
  private tune() {
    const c = this.ctx!; if (c.state !== 'running') return; if (this.next < c.currentTime) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.4) {
      const d = this.next - c.currentTime, beat = this.step % 3, bar = Math.floor(this.step / 3), chord = [[0, 4, 7], [7, 11, 14], [7, 11, 14], [0, 4, 7], [5, 9, 12], [0, 4, 7], [7, 11, 14], [0, 4, 7]][bar % 8];
      const hz = (n: number) => 220 * 2 ** (n / 12), r = (k: number) => { const s = Math.sin((bar % 16) * 12.9 + beat * 78.2 + k * 3.7 + Math.floor(bar / 32) * 5.1) * 43758; return s - Math.floor(s); };
      if (beat === 0) this.tone(hz(chord[0]), hz(chord[0]), 0.3, 0.5, 'triangle', d, this.radioG); else for (const n of chord) this.tone(hz(n + 12), hz(n + 12), 0.13, 0.14, 'sawtooth', d, this.radioG);
      const reed = (n: number, dl: number, len: number) => { this.tone(hz(n + 24), hz(n + 24), len, 0.2, 'sawtooth', d + dl, this.radioG); this.tone(hz(n + 24) * 1.006, hz(n + 24) * 1.006, len, 0.16, 'square', d + dl, this.radioG); };
      if (r(1) < 0.86) reed(chord[Math.floor(r(2) * 3)], 0, 0.3); if (r(3) < 0.42) reed(chord[Math.floor(r(4) * 3)] + (r(5) < 0.3 ? 2 : 0), 0.18, 0.16);
      this.step++; this.next += 0.36;
    }
  }
}
