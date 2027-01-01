// Prijenos uživo. Majstor šalje sličice iz igre samo dok ga netko gleda, a gledatelj ih crta. Zvuk i privatni ID se ne šalju; gledatelj samo dozna koja stanica svira.
import type { Online } from './online.ts';
import type { Scene } from '../server/shared.ts';

const FPS = 15, LONG = 960, RATE = 950_000, CODECS = ['avc1.42E01F', 'avc1.42001F', 'vp8', 'vp09.00.31.08'];
type Msg = { t: string; why?: string; n?: number; id?: string; name?: string; text?: string; nonce?: string; scene?: Scene; video?: Video | null; say?: boolean; named?: boolean };
interface Video { codec: string; w: number; h: number }
export const canCast = () => 'VideoEncoder' in window && 'VideoFrame' in window, canWatch = () => 'VideoDecoder' in window && 'WebSocket' in window;

export class Cast {
  on = false; viewers = 0; all = true; say = true; recent: { id: string; name: string }[] = [];
  onChange: () => void = () => {}; onSay: (name: string, text: string) => void = () => {}; onStop: (why: string) => void = () => {};
  private net: Online; private src: HTMLCanvasElement; private ws: WebSocket | null = null; private live = false; private enc: VideoEncoder | null = null; private video: Video | null = null; private cv = document.createElement('canvas'); private g = this.cv.getContext('2d', { alpha: false })!;
  private scene: Scene = { n: 0, of: 1, mode: 'pro', say: '', radio: '', vol: 0.6 }; private due = 0; private key = true; private making = false; private tries = 0; private size = '';
  constructor(net: Online, src: HTMLCanvasElement) { this.net = net; this.src = src; }

  start() { if (this.on) return; this.on = true; this.tries = 0; this.recent = []; this.open(); this.onChange(); }
  stop(why = '') { if (!this.on) return; this.on = this.live = false; this.viewers = 0; this.ws?.close(); this.ws = null; this.drop(); this.onChange(); if (why) this.onStop(why); }
  set() { this.send({ t: 'set', open: this.all ? 'all' : 'link', say: this.say }); this.onChange(); }
  block(id: string) { this.send({ t: 'block', id }); this.recent = this.recent.filter(q => q.id !== id); this.onChange(); }
  /** Veza sa serverom stoji, dakle stvarno je uživo. */ get ready() { return this.on && this.live; }
  setScene(s: Scene) { const k = this.scene; if (k.n === s.n && k.of === s.of && k.mode === s.mode && k.say === s.say && k.radio === s.radio && k.vol === s.vol) return; this.scene = s; this.send({ t: 'scene', scene: s }); }
  private send(o: unknown) { if (this.live && this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }

  private open() {
    const ws = this.ws = this.net.socket();
    ws.onmessage = e => { if (this.ws !== ws || typeof e.data !== 'string') return; void this.hear(ws, JSON.parse(e.data) as Msg); };
    ws.onclose = () => { if (this.ws !== ws) return; this.ws = null; this.live = false; this.viewers = 0; this.drop(); if (!this.on) return; if (++this.tries > 6) { this.stop('net'); return; } this.onChange(); setTimeout(() => { if (this.on && !this.ws) this.open(); }, Math.min(15000, 1000 * 2 ** this.tries)); };
  }
  private async hear(ws: WebSocket, m: Msg) {
    if (m.t === 'hi') { const p = await this.net.prove(m.nonce ?? ''); if (this.ws !== ws || ws.readyState !== 1) return; if (!p) { this.stop('who'); return; } ws.send(JSON.stringify({ t: 'host', ...p, open: this.all ? 'all' : 'link', link: this.net.link, say: this.say, scene: this.scene })); }
    else if (m.t === 'ok') { this.live = true; this.tries = 0; this.set(); this.send({ t: 'scene', scene: this.scene }); /* što se promijenilo dok se veza uspostavljala */ }
    else if (m.t === 'no') this.stop(m.why ?? 'net');
    else if (m.t === 'key') this.key = true;
    else if (m.t === 'count') { this.viewers = m.n ?? 0; if (!this.viewers) this.drop(); this.onChange(); }
    else if (m.t === 'say' && m.id && m.name && m.text) { const { id, name } = m; this.recent = [{ id, name }, ...this.recent.filter(q => q.id !== id)].slice(0, 5); this.onSay(name, m.text); }
  }
  private drop() { if (this.enc && this.enc.state !== 'closed') this.enc.close(); this.enc = null; this.video = null; this.size = ''; }
  private async make(w: number, h: number) {
    this.making = true; const size = `${w}x${h}`;
    try {
      for (const codec of CODECS) {
        const cfg: VideoEncoderConfig = { codec, width: w, height: h, bitrate: RATE, framerate: FPS, latencyMode: 'realtime', ...(codec.startsWith('avc1') ? { avc: { format: 'annexb' } } : {}) }; let ok = false; try { ok = !!(await VideoEncoder.isConfigSupported(cfg)).supported; } catch { /* ne poznaje taj format */ } if (!ok) continue; if (!this.viewers) return;
        this.drop(); this.cv.width = w; this.cv.height = h; const enc: VideoEncoder = new VideoEncoder({ output: c => { if (this.enc === enc) this.push(c); }, error: () => { if (this.enc === enc) { CODECS.splice(CODECS.indexOf(codec), 1); this.drop(); if (!CODECS.length) this.stop('video'); } } }); enc.configure(cfg);
        this.enc = enc; this.size = size; this.key = true; this.video = { codec, w, h }; this.send({ t: 'video', video: this.video }); return;
      }
      this.stop('video');
    } finally { this.making = false; }
  }
  private push(c: EncodedVideoChunk) { if (this.ws?.readyState !== 1) return; const b = new Uint8Array(9 + c.byteLength); b[0] = c.type === 'key' ? 1 : 0; new DataView(b.buffer).setFloat64(1, c.timestamp); c.copyTo(b.subarray(9)); this.ws.send(b); }
  /** Zove se odmah nakon crtanja kadra. */
  frame(ms: number) {
    if (!this.live || !this.viewers || this.making || ms < this.due) return; this.due = Math.max(this.due + 1000 / FPS, ms - 30); const { width: W, height: H } = this.src, k = Math.min(1, LONG / Math.max(W, H)), w = Math.max(2, Math.round(W * k / 2) * 2), h = Math.max(2, Math.round(H * k / 2) * 2);
    if (this.size !== `${w}x${h}`) { void this.make(w, h); return; } const E = this.enc!; if (E.encodeQueueSize > 2) return; if ((this.ws?.bufferedAmount ?? 0) > 400_000) { this.key = true; return; }
    this.g.drawImage(this.src, 0, 0, w, h); const f = new VideoFrame(this.cv, { timestamp: Math.round(ms * 1000) }); E.encode(f, { keyFrame: this.key }); this.key = false; f.close();
  }
}

export class Watch {
  readonly canvas = document.createElement('canvas'); name = ''; id = ''; viewers = 0; scene: Scene | null = null; can = false; named = false; seenAt = 0;
  onChange: () => void = () => {}; onEnd: (why: string) => void = () => {}; onSaid: (why: string | null) => void = () => {};
  private ws: WebSocket; private g = this.canvas.getContext('2d', { alpha: false })!; private dec: VideoDecoder | null = null; private video: Video | null = null; private wait = true; private over = false; private fails = 0;
  constructor(net: Online, id: string, link: string | null) {
    const ws = this.ws = net.socket();
    ws.onmessage = e => { if (this.over) return; if (typeof e.data !== 'string') { this.show(new Uint8Array(e.data as ArrayBuffer)); return; } const m = JSON.parse(e.data) as Msg;
      if (m.t === 'hi') void net.prove(m.nonce ?? '').then(p => { if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'watch', id, ...(link ? { link } : {}), ...p })); });
      else if (m.t === 'on') { this.name = m.name ?? ''; this.id = m.id ?? id; this.scene = m.scene ?? null; this.can = !!m.say; this.named = !!m.named; this.setup(m.video ?? null); this.onChange(); }
      else if (m.t === 'video') this.setup(m.video ?? null); else if (m.t === 'scene') { this.scene = m.scene ?? null; this.onChange(); } else if (m.t === 'can') { this.can = !!m.say; this.onChange(); } else if (m.t === 'count') { this.viewers = m.n ?? 0; this.onChange(); }
      else if (m.t === 'said') this.onSaid(m.why ?? null); else if (m.t === 'no') this.end(m.why ?? 'net'); else if (m.t === 'end') this.end('end'); };
    ws.onclose = () => this.end('net');
  }
  say(text: string) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'say', text })); }
  stop() { this.over = true; this.ws.close(); this.shut(); }
  private end(why: string) { if (this.over) return; this.stop(); this.onEnd(why); }
  private shut() { if (this.dec && this.dec.state !== 'closed') this.dec.close(); this.dec = null; }
  private setup(v: Video | null) {
    this.shut(); this.video = v; this.wait = true; if (!v) return;
    const dec: VideoDecoder = new VideoDecoder({ output: f => { if (this.dec === dec) { const c = this.canvas; if (c.width !== f.displayWidth || c.height !== f.displayHeight) { c.width = f.displayWidth; c.height = f.displayHeight; } this.g.drawImage(f, 0, 0); this.fails = 0; this.seenAt = performance.now(); } f.close(); }, error: () => { if (this.dec !== dec) return; if (++this.fails > 3) this.end('video'); else this.setup(this.video); } });
    try { dec.configure({ codec: v.codec, codedWidth: v.w, codedHeight: v.h, optimizeForLatency: true }); this.dec = dec; } catch { this.end('video'); }
  }
  private show(b: Uint8Array) { const key = b[0] === 1, D = this.dec; if (!D || D.state !== 'configured' || this.wait && !key) return; this.wait = false; D.decode(new EncodedVideoChunk({ type: key ? 'key' : 'delta', timestamp: new DataView(b.buffer).getFloat64(1), data: b.subarray(9) })); }
}
