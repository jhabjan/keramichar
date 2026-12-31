// Prijenos uživo: majstorov preglednik šalje sličice, a server ih samo prosljeđuje gledateljima. Ništa se ne snima.
import { randomBytes } from 'node:crypto';
import type { Db, Player } from './db.ts';
import { cleanSay, readPublic } from './shared.ts';
import type { Live, Mode, Scene } from './shared.ts';
import type { Sock } from './ws.ts';

export interface Limits { hosts: number; perHost: number; viewers: number; /** najveći promet jednog majstora, bajtova u sekundi */ rate: number }
interface Viewer { s: Sock; who: Player | null; wait: boolean; saidAt: number }
interface Host { s: Sock; p: Player; all: boolean; link: string; say: boolean; scene: Scene; video: unknown; viewers: Set<Viewer>; since: number; askAt: number; blocked: Set<string>; left: number; at: number }
const LATE = 700_000;

export class Room {
  private hosts = new Map<string, Host>(); private all = 0; private db: Db; private lim: Limits; private check: (key: unknown, sign: unknown, nonce: string) => Promise<Player | null>; private clean: (s: string) => boolean;
  constructor(db: Db, lim: Limits, check: Room['check'], clean: Room['clean']) { this.db = db; this.lim = lim; this.check = check; this.clean = clean; }
  isLive(id: string) { return !!this.hosts.get(id)?.all; }
  list(gold: string | null): Live[] { return [...this.hosts.values()].filter(h => h.all).map(h => ({ id: h.p.id, name: h.p.name, tiles: h.scene.n, of: h.scene.of, mode: h.scene.mode, viewers: h.viewers.size, since: h.since, ...(h.p.id === gold ? { gold: true } : {}) })).sort((a, b) => b.viewers - a.viewers || b.since - a.since).slice(0, 60); }
  stop(id: string) { this.hosts.get(id)?.s.close(); }
  rename(id: string, name: string) { const h = this.hosts.get(id); if (h) h.p.name = name; }

  join(s: Sock) {
    const nonce = randomBytes(18).toString('base64url'); let started = false; const late = setTimeout(() => s.close(1008), 10_000);
    s.onClose = () => clearTimeout(late); s.send({ t: 'hi', nonce });
    s.onText = raw => { if (started) return; started = true; clearTimeout(late); const m = parse(raw); void (m?.t === 'host' ? this.host(s, m, nonce) : m?.t === 'watch' ? this.watch(s, m, nonce) : Promise.reject(new Error())).catch(() => s.close(1008)); };
  }
  private no(s: Sock, why: string) { s.send({ t: 'no', why }); s.close(); }

  private async host(s: Sock, m: Msg, nonce: string) {
    const p = await this.check(m.key, m.sign, nonce); if (!s.open) return; if (!p) return this.no(s, 'key'); const link = typeof m.link === 'string' && /^[\w-]{8,40}$/.test(m.link) ? m.link : null, scene = asScene(m.scene); if (!link || !scene) return this.no(s, 'bad');
    const old = this.hosts.get(p.id); if (!old && this.hosts.size >= this.lim.hosts) return this.no(s, 'full'); if (old) { this.hosts.delete(p.id); old.s.send({ t: 'no', why: 'other' }); old.s.close(); }
    const h: Host = { s, p, all: m.open === 'all', link, say: m.say === true, scene, video: null, viewers: new Set(), since: Date.now(), askAt: 0, blocked: old?.blocked ?? new Set(), left: this.lim.rate * 2, at: Date.now() };
    this.hosts.set(p.id, h); s.send({ t: 'ok' });
    s.onClose = () => { if (this.hosts.get(p.id) === h) this.hosts.delete(p.id); for (const v of [...h.viewers]) { v.s.send({ t: 'end' }); v.s.close(); } };
    s.onText = raw => {
      const q = parse(raw); if (!q) return;
      if (q.t === 'scene') { const c = asScene(q.scene); if (c) { h.scene = c; this.tell(h, { t: 'scene', scene: c }); } }
      else if (q.t === 'video') { h.video = asVideo(q.video); for (const v of h.viewers) v.wait = true; this.tell(h, { t: 'video', video: h.video }); }
      else if (q.t === 'set') { h.all = q.open === 'all'; h.say = q.say === true; this.tell(h, { t: 'can', say: h.say }); }
      else if (q.t === 'block' && typeof q.id === 'string') { h.blocked.add(q.id); for (const v of [...h.viewers]) if (v.who?.id === q.id) { v.s.send({ t: 'no', why: 'block' }); v.s.close(); } }
    };
    s.onData = b => {
      const t = Date.now(); h.left = Math.min(this.lim.rate * 2, h.left + (t - h.at) / 1000 * this.lim.rate); h.at = t; if (b.length < 10) return; if ((h.left -= b.length) < 0) { for (const v of h.viewers) v.wait = true; this.ask(h); return; }
      const key = b[0] === 1; let need = false;
      // tko kasni preskače sličice do sljedeće cijele, da ne gleda prošlost
      for (const v of h.viewers) { if (v.s.waiting > LATE) v.wait = true; if (v.wait && (!key || v.s.waiting > LATE / 2)) { need = true; continue; } v.wait = false; v.s.data(b); }
      if (need) this.ask(h);
    };
  }
  private ask(h: Host) { const t = Date.now(); if (t - h.askAt < 1500) return; h.askAt = t; h.s.send({ t: 'key' }); }
  private tell(h: Host, o: unknown) { for (const v of h.viewers) v.s.send(o); }
  private count(h: Host) { const n = h.viewers.size; h.s.send({ t: 'count', n }); this.tell(h, { t: 'count', n }); }

  private async watch(s: Sock, m: Msg, nonce: string) {
    const id = typeof m.id === 'string' ? readPublic(m.id) : null, who = m.key ? await this.check(m.key, m.sign, nonce) : null; if (!s.open) return;
    const h = id ? this.hosts.get(id) : undefined; if (!h || !h.all && m.link !== h.link) return this.no(s, 'off'); if (who && h.blocked.has(who.id)) return this.no(s, 'block'); if (h.viewers.size >= this.lim.perHost || this.all >= this.lim.viewers) return this.no(s, 'full');
    const v: Viewer = { s, who, wait: true, saidAt: 0 }; h.viewers.add(v); this.all++; s.onClose = () => { if (h.viewers.delete(v)) { this.all--; this.count(h); } };
    s.send({ t: 'on', name: h.p.name, id: h.p.id, scene: h.scene, video: h.video, say: h.say, named: !!who }); this.count(h); h.askAt = 0; this.ask(h);
    s.onText = raw => {
      const q = parse(raw); if (q?.t !== 'say') return; const t = Date.now(), text = cleanSay(q.text);
      const why = !v.who ? 'name' : !h.say ? 'off' : h.blocked.has(v.who.id) ? 'block' : t - v.saidAt < 5000 ? 'fast' : !text || !this.clean(text) ? 'text' : null; if (why) { s.send({ t: 'said', why }); return; }
      v.saidAt = t; h.s.send({ t: 'say', id: v.who!.id, name: v.who!.name, text }); s.send({ t: 'said' });
    };
  }
}
type Msg = Record<string, unknown> & { t: string };
const parse = (raw: string): Msg | null => { if (raw.length > 8000) return null; try { const m = JSON.parse(raw) as Msg; return m && typeof m === 'object' && typeof m.t === 'string' ? m : null; } catch { return null; } };
const asScene = (q: unknown): Scene | null => { const s = q as Scene; return s && Number.isInteger(s.n) && Number.isInteger(s.of) && s.n >= 0 && s.n < 100 && s.of > 0 && s.of < 100 && typeof s.say === 'string' && s.say.length < 30 ? { n: s.n, of: s.of, mode: (s.mode === 'it' ? 'it' : 'pro') as Mode, say: s.say, radio: typeof s.radio === 'string' && /^[a-z0-9]{1,12}$/.test(s.radio) ? s.radio : '', vol: s.vol >= 0 && s.vol <= 1 ? Number(s.vol) : 0.6 } : null; };
const asVideo = (q: unknown) => { const v = q as { codec: string; w: number; h: number }; return v && typeof v.codec === 'string' && /^[\w.-]{3,30}$/.test(v.codec) && v.w > 0 && v.w <= 1920 && v.h > 0 && v.h <= 1920 ? { codec: v.codec, w: Math.round(v.w), h: Math.round(v.h) } : null; };
