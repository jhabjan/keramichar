// Sve o igračima stane u jednu SQLite datoteku. E-mailova, lozinki i privatnih ID-ova ovdje nema.
import { DatabaseSync } from 'node:sqlite';
import type { Board, Job, Mark, Mode, Profile, Row } from './shared.ts';

export interface Player { id: string; key: string; name: string; guest: number; born: number; seen: number; banned: number }
type Raw = { id: string; name: string; guest: number; code: string; points: number; tiles: number; stars: number; mode: Mode; secs: number };
const COLS = 'p.id, p.name, p.guest, j.code, j.tiles, j.stars, j.mode, j.secs';

export class Db {
  private d: DatabaseSync;
  constructor(file: string) {
    this.d = new DatabaseSync(file);
    this.d.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, guest INTEGER NOT NULL, born INTEGER NOT NULL, seen INTEGER NOT NULL, banned INTEGER NOT NULL DEFAULT 0) STRICT;
      CREATE TABLE IF NOT EXISTS jobs(code TEXT PRIMARY KEY, uid TEXT NOT NULL UNIQUE, player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, at INTEGER NOT NULL, mode TEXT NOT NULL, tiles INTEGER NOT NULL, points INTEGER NOT NULL, stars INTEGER NOT NULL, secs INTEGER NOT NULL, week TEXT, data TEXT NOT NULL) STRICT;
      CREATE INDEX IF NOT EXISTS jobs_player ON jobs(player, points); CREATE INDEX IF NOT EXISTS jobs_week ON jobs(week, points);
      CREATE TABLE IF NOT EXISTS steps(day TEXT NOT NULL, step TEXT NOT NULL, mode TEXT NOT NULL, tiles INTEGER NOT NULL, n INTEGER NOT NULL, secs INTEGER NOT NULL, PRIMARY KEY(day, step, mode, tiles)) STRICT, WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS reports(id TEXT NOT NULL, mark TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(id, mark)) STRICT;`);
    // prva verzija je uz prijavu pamtila IP adresu: zamijeni je slučajnim znakom
    if ((this.d.prepare('PRAGMA table_info(reports)').all() as { name: string }[]).some(c => c.name === 'ip')) this.d.exec('ALTER TABLE reports RENAME COLUMN ip TO mark; UPDATE reports SET mark=lower(hex(randomblob(16)))');
  }
  close() { this.d.close(); }
  /** Cijela kopija baze u jednoj datoteci, i dok igrači igraju. */
  copy(file: string) { this.d.prepare('VACUUM INTO ?').run(file); }
  player(id: string) { return this.d.prepare('SELECT * FROM players WHERE id=?').get(id) as unknown as Player | undefined; }
  /** Novi igrač ili novo ime. Vraća false ako javni ID već pripada drugom ključu. */
  put(id: string, key: string, name: string, guest: boolean, now: number) {
    const p = this.player(id); if (p && p.key !== key) return false;
    this.d.prepare('INSERT INTO players(id,key,name,guest,born,seen) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, guest=MIN(guest, excluded.guest), seen=excluded.seen').run(id, key, name, guest ? 1 : 0, now, now); return true;
  }
  forget(id: string) { this.d.prepare('DELETE FROM reports WHERE id=?').run(id); return Number(this.d.prepare('DELETE FROM players WHERE id=? AND banned=0').run(id).changes) > 0; }
  recent(id: string, since: number) { return Number((this.d.prepare('SELECT COUNT(*) n FROM jobs WHERE player=? AND at>?').get(id, since) as { n: number }).n); }
  byUid(uid: string) { return this.d.prepare('SELECT code, player, points, week FROM jobs WHERE uid=?').get(uid) as { code: string; player: string; points: number; week: string | null } | undefined; }
  addJob(code: string, uid: string, player: string, now: number, j: Job, points: number, week: string | null) { this.d.prepare('INSERT INTO jobs VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(code, uid, player, now, j.mode, j.tiles.length, points, j.stars, Math.round(j.secs), week, JSON.stringify(j)); this.d.prepare('UPDATE players SET seen=? WHERE id=?').run(now, player); }
  job(code: string) { const r = this.d.prepare(`SELECT ${COLS}, j.points FROM jobs j JOIN players p ON p.id=j.player WHERE j.code=? AND p.banned=0`).get(code) as unknown as Raw | undefined; return r ? row(r) : null; }
  /** Svaki majstor je na ljestvici jednom, sa svojim najboljim poslom. Kod istih bodova bolji je brži. */
  board(week: string | null, me: string | null, most = 50): Board {
    const w = week ? 'AND j.week=?' : '', a = week ? [week] : [];
    const best = `SELECT ${COLS}, j.points, ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY j.points DESC, j.secs, j.at) k, j.at FROM jobs j JOIN players p ON p.id=j.player WHERE p.banned=0 ${w}`;
    const rows = (this.d.prepare(`SELECT * FROM (${best}) WHERE k=1 ORDER BY points DESC, secs, at LIMIT ?`).all(...a, most) as unknown as Raw[]).map(row);
    const total = Number((this.d.prepare(`SELECT COUNT(DISTINCT j.player) n FROM jobs j JOIN players p ON p.id=j.player WHERE p.banned=0 ${w}`).get(...a) as { n: number }).n);
    const mine = me ? this.d.prepare(`SELECT rank, points FROM (SELECT id, points, ROW_NUMBER() OVER (ORDER BY points DESC, secs, at) rank FROM (${best}) WHERE k=1) WHERE id=?`).get(...a, me) as { rank: number; points: number } | undefined : undefined;
    return { rows, total, ...(mine ? { me: { rank: mine.rank, points: mine.points } } : {}) };
  }
  profile(id: string): Omit<Profile, 'gold' | 'live'> | null {
    const p = this.player(id); if (!p || p.banned) return null; const s = this.d.prepare('SELECT COUNT(*) n, COALESCE(SUM(tiles),0) t, COALESCE(SUM(points),0) s FROM jobs WHERE player=?').get(id) as { n: number; t: number; s: number };
    const q = (o: string, n: number) => (this.d.prepare(`SELECT ${COLS}, j.points FROM jobs j JOIN players p ON p.id=j.player WHERE p.id=? ORDER BY ${o} LIMIT ${n}`).all(id) as unknown as Raw[]).map(row);
    return { id, name: p.name, guest: !!p.guest, since: p.born, jobs: s.n, tiles: s.t, sum: s.s, best: q('j.points DESC, j.secs', 1)[0] ?? null, rank: this.board(null, id, 0).me?.rank ?? 0, last: q('j.at DESC', 5) };
  }
  /** `mark` je otisak adrese, da ista osoba istog majstora ne prijavi dvaput. */
  report(id: string, mark: string, now: number) { this.d.prepare('INSERT OR IGNORE INTO reports VALUES(?,?,?)').run(id, mark, now); }
  /** Samo poveća dnevni zbroj; tko je igrao se ne zna. Predugo otvorena igra broji se kao četiri sata. */
  step(m: Mark, now: number) { this.d.prepare('INSERT INTO steps VALUES(?,?,?,?,1,?) ON CONFLICT DO UPDATE SET n=n+1, secs=secs+excluded.secs').run(new Date(now).toISOString().slice(0, 10), m.step, m.mode, m.tiles, Math.round(Math.min(m.secs, 14_400))); }
  /** Dokle igre stižu od zadanog dana: koliko ih je došlo do koraka i nakon koliko prosječno vremena. */
  steps(since: string) { return this.d.prepare("SELECT step, SUM(n) n, SUM(CASE WHEN mode='pro' THEN n ELSE 0 END) pro, SUM(CASE WHEN mode='it' THEN n ELSE 0 END) it, SUM(secs) secs FROM steps WHERE day>=? GROUP BY step").all(since) as { step: string; n: number; pro: number; it: number; secs: number }[]; }
  /** Koliko je pločica igrač odabrao na početku i koliko je takvih igara završeno. */
  sizes(since: string) { return this.d.prepare("SELECT tiles, SUM(CASE WHEN step='start' THEN n ELSE 0 END) start, SUM(CASE WHEN step='done' THEN n ELSE 0 END) done FROM steps WHERE day>=? GROUP BY tiles ORDER BY tiles").all(since) as { tiles: number; start: number; done: number }[]; }
  /** Stare prijave se brišu. */
  tidy(before: number) { this.d.prepare('DELETE FROM reports WHERE at<?').run(before); }
  // ---- za održavanje (server/admin.ts) ----
  reports() { return this.d.prepare('SELECT r.id, p.name, COUNT(*) n, p.banned FROM reports r JOIN players p ON p.id=r.id GROUP BY r.id ORDER BY n DESC LIMIT 50').all(); }
  find(q: string) { return this.d.prepare("SELECT id, name, guest, banned, datetime(born/1000,'unixepoch') born FROM players WHERE id=? OR name LIKE ? LIMIT 50").all(q.toUpperCase(), `%${q}%`); }
  ban(id: string, on: boolean) { const n = Number(this.d.prepare('UPDATE players SET banned=? WHERE id=?').run(on ? 1 : 0, id).changes); return n > 0; }
  rename(id: string, name: string) { return Number(this.d.prepare('UPDATE players SET name=? WHERE id=?').run(name, id).changes) > 0; }
  counts() { return this.d.prepare('SELECT (SELECT COUNT(*) FROM players) majstora, (SELECT COUNT(*) FROM jobs) poslova, (SELECT COALESCE(SUM(tiles),0) FROM jobs) plocica').get(); }
}
const row = (r: Raw): Row => ({ id: r.id, name: r.name, guest: !!r.guest, code: r.code, points: r.points, tiles: r.tiles, stars: r.stars, mode: r.mode, secs: r.secs });
