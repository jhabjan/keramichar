// Pravila koja moraju biti ista u igri i na serveru: oblik ID-a, potpis, bodovi i tjedni zadatak.

/** Crockfordova abeceda: nema slova I, L, O i U, da se ID može pročitati i prepisati. */
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const encode = (b: Uint8Array) => { let s = '', v = 0, n = 0; for (const x of b) { v = v << 8 | x; n += 8; while (n >= 5) { n -= 5; s += ABC[v >> n & 31]; v &= (1 << n) - 1; } } return n ? s + ABC[v << 5 - n & 31] : s; };
export const decode = (s: string): Uint8Array | null => {
  const q = s.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1'), out = new Uint8Array(Math.floor(q.length * 5 / 8)); let v = 0, n = 0, k = 0;
  for (const c of q) { const i = ABC.indexOf(c); if (i < 0) return null; v = v << 5 | i; n += 5; if (n >= 8) { n -= 8; out[k++] = v >> n & 255; v &= (1 << n) - 1; } } return out;
};
const by4 = (s: string) => s.replace(/(.{4})(?=.)/g, '$1-');
const sha = async (...p: (string | Uint8Array)[]) => { const b = p.map(q => typeof q === 'string' ? new TextEncoder().encode(q) : q), all = new Uint8Array(b.reduce((n, q) => n + q.length, 0)); let at = 0; for (const q of b) { all.set(q, at); at += q.length; } return new Uint8Array(await crypto.subtle.digest('SHA-256', all)); };

/** Javni ID: KM-7F3K-9Q2D. Smije ga znati svatko. */
export const publicId = async (key: Uint8Array) => `KM-${by4(encode((await sha('keramichar id', key)).subarray(0, 5)))}`;
export const readPublic = (s: string) => { const q = s.trim().toUpperCase().replace(/^KM-?/, ''), b = decode(q); return b && b.length === 5 && q.replace(/[\s-]/g, '').length === 8 ? `KM-${by4(encode(b))}` : null; };
/** Privatni ID: 32 bajta ključa i 8 bajtova provjere, zajedno točno 64 znaka. Nikad ne ide na server. */
export const secretText = async (seed: Uint8Array) => { const b = new Uint8Array(40); b.set(seed); b.set((await sha('keramichar tajno', seed)).subarray(0, 8), 32); return `TAJNO-${by4(encode(b))}`; };
export const readSecret = async (s: string) => { const b = decode(s.trim().replace(/^tajno/i, '')); if (!b || b.length !== 40) return null; const seed = b.slice(0, 32), c = (await sha('keramichar tajno', seed)).subarray(0, 8); return c.every((v, i) => v === b[32 + i]) ? seed : null; };

/** Tekst koji se potpisuje. Vrijeme i sažetak sadržaja su unutra, pa se tuđi zahtjev ne može ni promijeniti ni kasnije ponoviti. */
export const toSign = async (what: string, time: number | string, body = '') => new TextEncoder().encode(`keramichar|${what}|${time}|${encode(await sha(body))}`);

export type Mode = 'pro' | 'it';
/** Jedna gotova pločica: ispunjenost, nagib, stepenica i odstupanje fuge (m), prljavo (cm²), razbijeno, udarci, Štefova pomoć. */
export interface TileNote { f: number; t: number; l: number; j: number; m: number; r: number; h: number; s: number }
/** Dokle je stigla jedna igra. Broji se samo zbroj po danu, bez imena i bez ikakve oznake igrača. */
export const STEPS = ['start', 'place', 'bed', 'tile', 'grout', 'wash', 'done', 'help'] as const;
export type Step = typeof STEPS[number];
export interface Mark { step: Step; mode: Mode; /** koliko je pločica igrač odabrao */ tiles: number; /** vrijeme u igri do ovog koraka */ secs: number }
export const isMark = (m: Mark) => !!m && typeof m === 'object' && STEPS.includes(m.step) && (m.mode === 'pro' || m.mode === 'it') && Number.isInteger(m.tiles) && m.tiles >= 1 && m.tiles <= 60 && Number.isFinite(m.secs) && m.secs >= 0;
export interface Job {
  mode: Mode; tiles: TileNote[]; /** fuge: prosjek, najtanje mjesto, veo */ grout: [number, number, number];
  /** sekunde rada */ secs: number; stars: number; /** kvadraturu je igrač izračunao sam i točno */ order: boolean; lates: number; debt: number; wrecks: number;
  /** oznaka tjedna ako je igrao tjedni zadatak */ week?: string;
}
const k01 = (v: number) => Math.max(0, Math.min(1, v));
export const tilePoints = (q: TileNote) => {
  const clean = 25 * k01((q.f - 0.6) / 0.38) + 25 * k01(1 - (q.t - 0.0003) / 0.003) + 20 * k01(1 - (Math.abs(q.l) - 0.0002) / 0.0018) + 20 * k01(1 - (q.j - 0.0002) / 0.0015) + 10 * k01(1 - q.m / 12);
  return Math.max(0, clean - 15 * q.r) * (q.s ? 0.4 : 1);
};
export const groutPoints = (g: Job['grout'], tiles: number) => tiles * 30 * k01((g[0] - 0.5) / 0.46) * (0.5 + 0.5 * k01(g[1] / 0.75)) * k01(1 - (g[2] - 0.02) / 0.3);
export const points = (j: Job) => Math.max(0, Math.round(j.tiles.reduce((s, q) => s + tilePoints(q), 0) + groutPoints(j.grout, j.tiles.length) + (j.order ? 20 : 0) - 10 * j.lates - 5 * j.debt));
/** Brže od ovoga ne može nitko, ni uz Štefa. */
export const FASTEST = 12, MOST = 40;
export const plausible = (j: Job) => {
  const ok = (v: unknown, a: number, b: number) => typeof v === 'number' && v >= a && v <= b;
  return !!j && (j.mode === 'pro' || j.mode === 'it') && Array.isArray(j.tiles) && j.tiles.length > 0 && j.tiles.length <= MOST && Array.isArray(j.grout) && j.grout.length === 3 && j.grout.every(v => ok(v, 0, 1.5))
    && j.tiles.every(q => q && ok(q.f, 0, 1.01) && ok(q.t, 0, 1) && ok(q.l, -0.1, 0.1) && ok(q.j, 0, 1) && ok(q.m, 0, 1e5) && ok(q.r, 0, 99) && ok(q.h, 0, 1e4) && ok(q.s, 0, 1))
    && ok(j.stars, 1, 5) && typeof j.order === 'boolean' && ok(j.lates, 0, MOST + 1) && ok(j.debt, 0, 999) && ok(j.wrecks, 0, 9999) && ok(j.secs, j.tiles.length * FASTEST, 1e7) && (j.week === undefined || typeof j.week === 'string');
};

/** Tjedni zadatak: svima isti, mijenja se u ponedjeljak u ponoć po UTC-u. */
export interface Task { id: 'solo' | 'one' | 'quiet' | 'clean' | 'fast'; tiles: number }
const TASKS: Task[] = [{ id: 'solo', tiles: 4 }, { id: 'one', tiles: 1 }, { id: 'quiet', tiles: 3 }, { id: 'clean', tiles: 3 }, { id: 'fast', tiles: 4 }];
const DAY = 864e5, MON = Date.UTC(2026, 0, 5);
const weekNo = (at: number) => Math.floor((at - MON) / DAY / 7);
export const weekOf = (at: number) => `T${weekNo(at)}`;
export const weekEnds = (at: number) => MON + (weekNo(at) + 1) * 7 * DAY;
export const taskOf = (at: number) => TASKS[((weekNo(at) % TASKS.length) + TASKS.length) % TASKS.length];
/** Tihi rad: najviše udaraca po pločici. Brzo: najviše sekundi za cijeli posao. */
export const QUIET = 6, FAST = 1200;
export const fits = (t: Task, j: Job) => j.tiles.length === t.tiles && j.tiles.every(q => !q.s) && (t.id !== 'quiet' || j.tiles.every(q => q.h <= QUIET)) && (t.id !== 'clean' || j.wrecks === 0 && j.tiles.every(q => q.m < 4)) && (t.id !== 'fast' || j.secs <= FAST);

export const NAME = 20, SAY = 140;
/** Ime majstora: slova, brojke i malo interpunkcije, bez poveznica. */
export const cleanName = (s: unknown) => { const q = typeof s === 'string' ? s.normalize('NFC').replace(/\s+/g, ' ').trim() : ''; return [...q].length >= 2 && [...q].length <= NAME && /^[\p{L}\p{N} .,'’_\-!]+$/u.test(q) && /[\p{L}\p{N}]/u.test(q) && !LINK.test(q) ? q : null; };
const LINK = /https?:|www\.|\.(com|net|org|hr|io|ru|xyz|info|me|tk|biz)\b/i;
export const cleanSay = (s: unknown) => { const q = typeof s === 'string' ? s.normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim() : ''; return q && [...q].length <= SAY && !LINK.test(q) ? q : null; };

/** Što server vraća. */
export interface Row { id: string; name: string; guest: boolean; code: string; points: number; tiles: number; stars: number; mode: Mode; secs: number; /** sad ga svi mogu gledati */ live?: boolean; /** prošlotjedni pobjednik */ gold?: boolean }
export interface Board { rows: Row[]; total: number; me?: { rank: number; points: number } }
export interface Profile { id: string; name: string; guest: boolean; since: number; jobs: number; tiles: number; sum: number; best: Row | null; rank: number; gold: boolean; live: boolean; last: Row[] }
export interface Live { id: string; name: string; tiles: number; of: number; mode: Mode; viewers: number; since: number; gold?: boolean }
/** `radio` je stanica koju majstor čuje (prazno ako radio šuti), da je gledatelj pusti kod sebe. */
export interface Scene { n: number; of: number; mode: Mode; say: string; radio: string; vol: number }
