// Server za Keramichar: ljestvica, profili, tjedno natjecanje i gledanje uživo. Treba samo Node 24, bez ijednog paketa.
//   node server/index.ts            (PORT, DATA, ORIGINS i ostalo vidi u server/README.md)
import { createHmac, createPublicKey, randomBytes, randomInt, verify } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { Db } from './db.ts';
import type { Player } from './db.ts';
import { Room } from './live.ts';
import { cleanName, decode, encode, fits, isMark, plausible, points, publicId, readPublic, taskOf, toSign, weekEnds, weekOf } from './shared.ts';
import type { Job, Mark } from './shared.ts';
import { accept, refuse } from './ws.ts';

const env = (k: string, d: number) => { const v = Number(process.env[k]); return process.env[k] && Number.isFinite(v) && v >= 0 ? v : d; };
const PORT = env('PORT', 5310), DATA = process.env.DATA ?? join(import.meta.dirname, 'data'), ORIGINS = (process.env.ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean);
mkdirSync(DATA, { recursive: true }); const db = new Db(join(DATA, 'keramichar.db'));
/** Jednom dnevno kopija baze; čuva se zadnjih sedam. */
const backup = () => { try { db.tidy(Date.now() - 90 * 864e5); const dir = join(DATA, 'kopije'); mkdirSync(dir, { recursive: true }); const f = join(dir, `${new Date().toISOString().slice(0, 10)}.db`); if (!existsSync(f)) db.copy(f); for (const q of readdirSync(dir).filter(s => /^\d{4}-\d\d-\d\d\.db$/.test(s)).sort().slice(0, -7)) unlinkSync(join(dir, q)); } catch (e) { console.error('kopija baze', e); } };
backup(); setInterval(backup, 36e5).unref();
/** Otisak adrese uz prijavu. Tajna je u svojoj datoteci, izvan baze i njezinih kopija, pa se iz baze adresa ne može doznati. */
const SALT = join(DATA, 'otisak.key'); if (!existsSync(SALT)) writeFileSync(SALT, randomBytes(32), { mode: 0o600 }); const salt = readFileSync(SALT);
const mark = (id: string, ip: string) => createHmac('sha256', salt).update(`${id}|${ip}`).digest('base64url').slice(0, 22);
/** Riječi koje ne smiju u ime ni u poruku; popis je u zabranjeno.txt, jedna po retku. */
const bad = (() => { const f = join(import.meta.dirname, 'zabranjeno.txt'); return existsSync(f) ? readFileSync(f, 'utf8').split(/\r?\n/).map(s => flat(s)).filter(s => s && !s.startsWith('#')) : []; })();
function flat(s: string) { return s.startsWith('#') ? s : s.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/\p{M}/gu, '').replace(/[013457@$]/g, c => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' })[c]!).replace(/[^\p{L}]/gu, ''); }
const decent = (s: string) => { const q = flat(s); return !bad.some(w => q.includes(w)); };

// ---- potpis ----
const DER = Buffer.from('302a300506032b6570032100', 'hex');
const keyOf = (s: unknown) => { const b = typeof s === 'string' && s.length < 80 ? decode(s) : null; return b?.length === 32 ? b : null; };
const signed = async (key: Uint8Array, sign: unknown, what: string, time: string | number, body = '') => { if (typeof sign !== 'string' || sign.length > 120) return false; try { return verify(null, await toSign(what, time, body), createPublicKey({ key: Buffer.concat([DER, key]), format: 'der', type: 'spki' }), Buffer.from(sign, 'base64url')); } catch { return false; } };
const known = async (key: unknown, sign: unknown, nonce: string): Promise<Player | null> => { const k = keyOf(key); if (!k || !await signed(k, sign, 'live', nonce)) return null; const p = db.player(await publicId(k)); return p && p.key === encode(k) && !p.banned ? p : null; };

// ---- ograničenja po adresi ----
const used = new Map<string, { n: number; w: number; s: number }>(); setInterval(() => { for (const [k, v] of used) { v.n = v.w = 0; if (!v.s) used.delete(k); } }, 60_000).unref();
const from = (ip: string) => { let u = used.get(ip); if (!u) used.set(ip, u = { n: 0, w: 0, s: 0 }); return u; };
const local = (a = '') => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
const ipOf = (q: IncomingMessage) => { const a = q.socket.remoteAddress ?? ''; const x = q.headers['x-real-ip']; return local(a) && typeof x === 'string' ? x : a; };
const READS = env('READS', 240), WRITES = env('WRITES', 30), SOCKS = env('SOCKS', 12), JOBS = env('JOBS', 60);

const room = new Room(db, { hosts: env('HOSTS', 40), perHost: env('PER_HOST', 30), viewers: env('VIEWERS', 150), rate: env('RATE', 260_000) }, known, decent);
/** Prošlotjedni pobjednik nosi zlatni gleter cijeli ovaj tjedan. */
let goldAt = '', goldId: string | null = null, goldTill = 0;
const gold = () => { const t = Date.now(), w = weekOf(t); if (w !== goldAt || t > goldTill) { goldAt = w; goldTill = t + 60_000; goldId = db.board(weekOf(t - 7 * 864e5), null, 1).rows[0]?.id ?? null; } return goldId; };
const dress = <T extends { id: string }>(r: T) => ({ ...r, ...(r.id === gold() ? { gold: true } : {}), ...(room.isLive(r.id) ? { live: true } : {}) });
const cache = new Map<string, { at: number; v: unknown }>(); const soon = <T>(k: string, f: () => T): T => { const c = cache.get(k), t = Date.now(); if (c && t - c.at < 4000) return c.v as T; const v = f(); if (cache.size > 500) cache.clear(); cache.set(k, { at: t, v }); return v; };

/** Koliko ljudi upravo igra: svaka otvorena igra se povremeno javi slučajnim znakom koji vrijedi do osvježavanja. Ništa se ne sprema na disk. */
const beats = new Map<string, { at: number; ip: string }>(); const playing = () => { const t = Date.now() - 100_000; for (const [k, v] of beats) if (v.at < t) beats.delete(k); return beats.size; }; setInterval(playing, 60_000).unref();
const beat = (id: string, ip: string, now: number) => { const b = beats.get(id); if (b) { b.at = now; return; } let n = 0; for (const v of beats.values()) if (v.ip === ip) n++; if (n < 30 && beats.size < 20_000) beats.set(id, { at: now, ip }); };

class Fail extends Error { code: number; why: string; constructor(code: number, why: string) { super(why); this.code = code; this.why = why; } }
const bodyOf = (q: IncomingMessage) => new Promise<string>((ok, no) => { let n = 0; const a: Buffer[] = []; q.on('data', (d: Buffer) => { n += d.length; if (n > 40_000) { no(new Fail(413, 'big')); q.destroy(); } else a.push(d); }); q.on('end', () => ok(Buffer.concat(a).toString('utf8'))); q.on('error', no); });
/** Potpisan zahtjev: ključ, vrijeme do pet minuta staro i potpis cijelog sadržaja. */
const caller = async (q: IncomingMessage, path: string) => {
  const body = await bodyOf(q), key = keyOf(q.headers['x-key']), time = Number(q.headers['x-time']); if (!key) throw new Fail(401, 'key'); if (!(Math.abs(Date.now() - time) < 300_000)) throw new Fail(401, 'time');
  if (!await signed(key, q.headers['x-sign'], path, time, body)) throw new Fail(401, 'sign'); let data: Record<string, unknown>; try { data = JSON.parse(body) as Record<string, unknown>; } catch { throw new Fail(400, 'json'); } if (!data || typeof data !== 'object') throw new Fail(400, 'json');
  const id = await publicId(key), p = db.player(id); if (p?.banned) throw new Fail(403, 'banned'); return { id, key: encode(key), p, data };
};
const code = () => { for (;;) { const c = encode(Uint8Array.from({ length: 5 }, () => randomInt(256))); if (!db.job(c)) return c; } };

const handle = async (q: IncomingMessage): Promise<unknown> => {
  const u = new URL(q.url ?? '/', 'http://x'), path = u.pathname.replace(/^\//, ''), now = Date.now(), me = readPublic(u.searchParams.get('me') ?? ''), ip = ipOf(q), use = from(ip);
  if (q.method === 'GET') {
    if (++use.n > READS) throw new Fail(429, 'slow');
    if (path === 'hello') return { game: 'keramichar', v: 1, now, week: weekOf(now), task: taskOf(now), ends: weekEnds(now), live: room.list(null).length, playing: playing(), gold: gold() };
    if (path === 'top') { const w = u.searchParams.get('by') === 'week' ? weekOf(now) : null, b = soon(`top ${w} ${me}`, () => db.board(w, me)); return { ...b, rows: b.rows.map(dress) }; }
    if (path === 'live') return { rows: room.list(gold()), playing: playing() };
    if (path === 'pulse') { const id = u.searchParams.get('id') ?? ''; if (!/^[\w-]{12,24}$/.test(id)) throw new Fail(400, 'bad'); beat(id, ip, now); return { playing: playing() }; }
    if (path.startsWith('player/')) { const id = readPublic(decodeURIComponent(path.slice(7))), p = id && soon(`p ${id}`, () => db.profile(id)); if (!p) throw new Fail(404, 'none'); return { gold: false, live: false, ...dress(p) }; }
    if (path.startsWith('job/')) { const c = path.slice(4).toUpperCase(), j = /^[0-9A-Z]{8}$/.test(c) ? db.job(c) : null; if (!j) throw new Fail(404, 'none'); return dress(j); }
    throw new Fail(404, 'none');
  }
  if (q.method !== 'POST') throw new Fail(405, 'method'); if (++use.w > WRITES) throw new Fail(429, 'slow');
  if (path === 'me') {
    const c = await caller(q, path), name = cleanName(c.data.name); if (!name || !decent(name)) throw new Fail(400, 'name');
    if (!db.put(c.id, c.key, name, c.data.guest === true, now)) throw new Fail(409, 'taken'); room.rename(c.id, name); cache.clear(); return { id: c.id, name };
  }
  if (path === 'job') {
    const c = await caller(q, path), uid = c.data.uid, j = c.data.job as Job; if (!c.p) throw new Fail(403, 'who'); if (typeof uid !== 'string' || !/^[\w-]{16,40}$/.test(uid) || !plausible(j)) throw new Fail(400, 'job');
    let r = db.byUid(uid); if (r && r.player !== c.id) throw new Fail(409, 'taken');
    if (!r) { if (db.recent(c.id, now - 36e5) >= JOBS) throw new Fail(429, 'slow'); const w = weekOf(now), week = j.week === w && fits(taskOf(now), j) ? w : null, id = code(), pts = points(j); db.addJob(id, uid, c.id, now, j, pts, week); cache.clear(); r = { code: id, player: c.id, points: pts, week }; }
    return { code: r.code, points: r.points, week: !!r.week, all: db.board(null, c.id, 0).me, ...(r.week ? { now: db.board(r.week, c.id, 0).me } : {}) };
  }
  if (path === 'step') { const m = JSON.parse(await bodyOf(q)) as Mark; if (!isMark(m)) throw new Fail(400, 'bad'); db.step(m, now); return { ok: true }; }
  if (path === 'forget') { const c = await caller(q, path); room.stop(c.id); db.forget(c.id); cache.clear(); return { ok: true }; }
  if (path === 'report') { const b = JSON.parse(await bodyOf(q)) as { id?: string }, id = readPublic(String(b?.id ?? '')); if (id && db.player(id)) db.report(id, mark(id, ip), now); return { ok: true }; }
  throw new Fail(404, 'none');
};
const answer = (r: ServerResponse, status: number, o: unknown) => { if (r.headersSent || r.destroyed) return; const b = Buffer.from(JSON.stringify(o)); r.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': b.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); r.end(b); };
const server = createServer((q, r) => { handle(q).then(o => answer(r, 200, o), (e: unknown) => { if (e instanceof Fail) answer(r, e.code, { error: e.why, now: Date.now() }); else if (e instanceof SyntaxError || e instanceof URIError) answer(r, 400, { error: 'bad' }); else { console.error(e); answer(r, 500, { error: 'oops' }); } }); });
server.requestTimeout = 15_000; server.headersTimeout = 10_000;
/** Vezu uživo smije otvoriti samo stranica s iste adrese (ili s popisa ORIGINS). */
const sameSite = (q: IncomingMessage) => { const o = q.headers.origin; if (!o) return true; try { return new URL(o).host === q.headers.host || ORIGINS.includes(o); } catch { return false; } };
server.on('upgrade', (q, s, head) => {
  const ip = ipOf(q), u = from(ip); if ((q.url ?? '').split('?')[0] !== '/live') return refuse(s, 404); if (!sameSite(q)) return refuse(s, 403); if (u.s >= SOCKS) return refuse(s, 429);
  const k = accept(q, s, head, ip, 600_000); if (!k) return; u.s++; s.once('close', () => { u.s--; }); room.join(k);
});
// Sluša samo na ovoj mašini; prema internetu ga otvara nginx.
server.listen(PORT, process.env.HOST ?? '127.0.0.1', () => console.log(`Keramichar server: http://127.0.0.1:${(server.address() as { port: number }).port}  podaci: ${DATA}`));
const stop = () => { server.close(); db.close(); process.exit(0); }; process.on('SIGTERM', stop); process.on('SIGINT', stop);
