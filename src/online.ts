// Veza sa serverom igre. Ako ga nema, igra radi kao i prije, samo bez ljestvice i gledanja.
import { keyOf, signWith } from './ed25519.ts';
import { read, write } from './save.ts';
import { encode, publicId, secretText, readSecret, toSign } from '../server/shared.ts';
import type { Board, Job, Live, Mark, Profile, Row, Task } from '../server/shared.ts';

/** Što se pamti u pregledniku. Ključ (`seed`) nikad ne napušta uređaj. */
interface Kept { seed: Uint8Array; name: string; guest: boolean; /** server zna za ovo ime */ told: boolean; /** poslovi koji još nisu poslani */ queue: { uid: string; job: Job }[]; link: string }
export interface Hello { week: string; task: Task; ends: number; live: number; /** prošlotjedni pobjednik */ gold: string | null }
export interface Placed { code: string; points: number; week: boolean; all?: { rank: number; points: number }; now?: { rank: number; points: number } }
export class NetError extends Error { why: string; constructor(why: string) { super(why); this.why = why; } }

const BASE = new URL('api/', document.baseURI), bytes = (n: number) => crypto.getRandomValues(new Uint8Array(n)), b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export class Online {
  hello: Hello | null = null; id = ''; key = ''; private me: Kept | null = null; private skew = 0; private subs = new Set<() => void>();
  on(f: () => void) { this.subs.add(f); } private tell() { this.subs.forEach(f => f()); }
  /** Server odgovara i preglednik zna potpisivati. */
  get up() { return !!this.hello; }
  get name() { return this.me?.name ?? ''; } get guest() { return this.me?.guest ?? true; } get link() { return this.me?.link ?? ''; }

  async start() {
    if (!globalThis.crypto?.subtle) return; const m = await read<Kept>('me'); if (m?.seed?.length === 32) await this.use(m); await this.ping();
  }
  /** Ima li servera i koji je zadatak ovog tjedna. */
  async ping() {
    try { const h = await this.get<Hello & { game: string; now: number }>('hello'); if (h.game !== 'keramichar') throw new Error(); this.skew = h.now - Date.now(); this.hello = h; } catch { this.hello = null; }
    this.tell(); if (this.hello) void this.flush();
  }
  private async use(m: Kept) { const k = await keyOf(m.seed); this.me = m; this.key = encode(k); this.id = await publicId(k); }
  private keep() { return this.me ? write('me', this.me) : Promise.resolve(false); }
  private async ensure() { if (!this.me) { await this.use({ seed: bytes(32), name: '', guest: true, told: false, queue: [], link: b64(bytes(9)) }); await this.keep(); } return this.me!; }

  private async get<T>(path: string): Promise<T> { return this.take<T>(await fetch(new URL(path, BASE), { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(8000) })); }
  private async take<T>(r: Response): Promise<T> { let o: { error?: string; now?: number } & T; try { o = await r.json() as typeof o; } catch { throw new NetError('net'); } if (!r.ok) { if (o.now) this.skew = o.now - Date.now(); throw new NetError(o.error ?? 'net'); } return o; }
  private async post<T>(path: string, data: unknown, again = true): Promise<T> {
    const m = await this.ensure(), body = JSON.stringify(data), time = Math.round(Date.now() + this.skew), sign = b64(await signWith(m.seed, await toSign(path, time, body)));
    try { return await this.take<T>(await fetch(new URL(path, BASE), { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-key': this.key, 'x-time': String(time), 'x-sign': sign }, credentials: 'omit', signal: AbortSignal.timeout(12000) })); }
    catch (e) { if (again && e instanceof NetError && e.why === 'time') return this.post<T>(path, data, false); throw e; }
  }
  /** Predstavi se serveru pod ovim imenom. */
  async setName(name: string, guest = this.guest) {
    const m = await this.ensure();
    try { ({ name } = await this.post<{ name: string }>('me', { name, guest })); }
    catch (e) { if (!(e instanceof NetError) || e.why !== 'taken' || m.told) throw e; /* kratki ID već ima netko drugi: napravi novi ključ */ await this.use({ ...m, seed: bytes(32) }); ({ name } = await this.post<{ name: string }>('me', { name, guest })); }
    Object.assign(this.me!, { name, guest, told: true }); await this.keep(); this.tell();
  }
  async secret() { return secretText((await this.ensure()).seed); }
  /** Gost je spremio privatni ID i postaje stalni majstor. */
  async claim() { const m = await this.ensure(); if (m.name) await this.setName(m.name, false); else { m.guest = false; await this.keep(); this.tell(); } }
  /** Prijava privatnim ID-em s drugog uređaja. */
  async restore(text: string) {
    const seed = await readSecret(text); if (!seed) return false; let name = ''; const id = await publicId(await keyOf(seed));
    try { name = (await this.player(id)).name; } catch (e) { if (!(e instanceof NetError) || e.why !== 'none') throw e; }
    await this.use({ seed, name, guest: false, told: !!name, queue: [], link: b64(bytes(9)) }); await this.keep(); this.tell(); return true;
  }
  /** Briše majstora sa servera i s ovog uređaja. */
  async forget() { if (this.me?.told) await this.post('forget', {}); this.me = null; this.id = this.key = ''; await this.ensure(); this.tell(); }
  async newLink() { const m = await this.ensure(); m.link = b64(bytes(9)); await this.keep(); return m.link; }

  /** Pošalji gotov posao. Bez veze čeka u pregledniku do idućeg puta. */
  async send(uid: string, job: Job): Promise<Placed> {
    const m = await this.ensure(); if (!m.queue.some(q => q.uid === uid)) { m.queue.push({ uid, job }); if (m.queue.length > 20) m.queue.shift(); await this.keep(); } if (!m.told) throw new NetError('who'); return this.sendOne(uid, job);
  }
  private async sendOne(uid: string, job: Job) {
    let r: Placed | null = null, err: unknown; try { r = await this.post<Placed>('job', { uid, job }); } catch (e) { err = e; }
    if (this.me && (r || err instanceof NetError && ['job', 'taken', 'banned'].includes(err.why))) { this.me.queue = this.me.queue.filter(q => q.uid !== uid); await this.keep(); } if (r) return r; throw err;
  }
  private busy = false; private async flush() { if (this.busy || !this.me?.told) return; this.busy = true; try { for (const q of [...this.me.queue]) await this.sendOne(q.uid, q.job); } catch { /* drugi put */ } finally { this.busy = false; } }

  top(by: 'week' | 'all') { return this.get<Board>(`top?by=${by}${this.me?.told ? `&me=${this.id}` : ''}`); }
  lives() { return this.get<{ rows: Live[]; playing: number }>('live'); }
  /** Javi serveru da netko igra. Znak je slučajan i vrijedi samo dok je stranica otvorena. */
  private beat = b64(bytes(12)); pulse() { return this.get<{ playing: number }>(`pulse?id=${this.beat}`); }
  /** Poveća dnevni zbroj „dokle igre stižu”. Ne šalje ni ime ni ID, a ako ne uspije, ništa. */
  step(m: Mark) { if (this.hello) void fetch(new URL('step', BASE), { method: 'POST', body: JSON.stringify(m), credentials: 'omit', signal: AbortSignal.timeout(8000) }).catch(() => undefined); }
  player(id: string) { return this.get<Profile>(`player/${encodeURIComponent(id)}`); }
  job(code: string) { return this.get<Row>(`job/${encodeURIComponent(code)}`); }
  async report(id: string) { await fetch(new URL('report', BASE), { method: 'POST', body: JSON.stringify({ id }), credentials: 'omit', signal: AbortSignal.timeout(8000) }); }
  socket() { const u = new URL('live', BASE); u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'; const s = new WebSocket(u); s.binaryType = 'arraybuffer'; return s; }
  /** Dokaz za vezu uživo: potpis slučajnog broja koji je poslao server. */
  async prove(nonce: string) { return this.me?.told ? { key: this.key, sign: b64(await signWith(this.me.seed, await toSign('live', nonce))) } : null; }

  /** Poveznice idu iza znaka #, pa se tajni dio linka ne zapisuje ni na jednom serveru. */
  static url(hash: string) { return `${location.origin}${location.pathname}#${hash}`; }
}
