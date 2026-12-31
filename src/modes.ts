import { calculate } from './quantities.ts';
import type { JobInput } from './quantities.ts';
import type { TileNote } from '../server/shared.ts';

/** `pro` je majstor, a `it` programer u prekvalifikaciji. Posao je isti, ali pravila nisu. */
export type Mode = 'pro' | 'it';
export type Ask = 'turn' | 'quiet' | 'clean';
export type Rank = 'junior' | 'medior' | 'senior';
export interface Order { area: number; buy: number; ok: boolean; /** izračunalo je skladište, a ne igrač */ store?: boolean }
/** Dopuštena odstupanja: zadnja četiri polja vrijede za pet zvjezdica. */
export interface Limits { fill: number; tilt: number; lip: number; joint: number; mess: number; mix: [number, number]; mean: number; min: number; haze: number; fill5: number; tilt5: number; lip5: number; mean5: number; haze5: number }
export const LIMITS: Record<Mode, Limits> = {
  pro: { fill: 0.92, tilt: 0.0015, lip: 0.0007, joint: 0.0006, mess: 4, mix: [0.92, 1.08], mean: 0.93, min: 0.75, haze: 0.03, fill5: 0.95, tilt5: 0.001, lip5: 0.0005, mean5: 0.96, haze5: 0.02 },
  it: { fill: 0.88, tilt: 0.002, lip: 0.001, joint: 0.0008, mess: 6, mix: [0.88, 1.13], mean: 0.9, min: 0.7, haze: 0.05, fill5: 0.94, tilt5: 0.001, lip5: 0.0005, mean5: 0.96, haze5: 0.02 },
};
/** Rok za jednu pločicu u sekundama, a za fugiranje raste s brojem pločica. */
export const DEADLINE = 900, groutDue = (tiles: number) => 600 + 30 * tiles;
export const UNDOS = 3;
/** Kod majstora se ljepilo suši brže. */
export const DRY = 1.25;

/** Prostorija za koju majstor naručuje pločice; ista je i u igri. */
export const ROOM: JobInput = { roomW: 2400, roomD: 2200, tileW: 400, tileD: 400, joint: 3, edge: 8, thick: 9, bed: 4, reservePct: 10 };
export const checkOrder = (area: number, buy: number): Order => { const q = calculate(ROOM), a = q.areaMm2 / 1e6; return { area, buy, ok: Math.abs(area - a) < 0.051 && buy >= q.buy - 1 && buy <= q.buy + 3 }; };
/** Skladište uvijek izračuna točno i ne kvari ocjenu. */
export const storeOrder = (): Order => { const q = calculate(ROOM); return { area: q.areaMm2 / 1e6, buy: q.buy, ok: true, store: true }; };
/** Starije spremljene igre za procjenu skladišta imaju nule. */
export const byStore = (o: Order) => !!o.store || (!o.area && !o.buy);

export interface Career {
  mode: Mode; clock: number; order: Order | null; late: boolean;
  ticket: number; xp: number; debt: number; undos: number; ask: Ask | null; askAt: number; turnTo: number; loud: number; lastAsk: Ask | null; paid: boolean; deployed: boolean; fast: boolean;
  /** Pločica je prošla bez zamjerke (majstor); testovi su već jednom vratili dug (IT-jevac). */
  tidy: boolean | null; greened: boolean; /** Pločicu je dovršio Štef. */ helped: boolean;
  /** Zbroj za cijeli pod: položeno, ukupno vrijeme, prekoračeni rokovi i pločice koje su prošle uz zamjerku. */
  placed: number; total: number; lates: number; rough: number; wrecked: number;
  /** Mjere svake prihvaćene pločice, za bodove; oznaka posla da se ne pošalje dvaput; tjedni zadatak ili izazov. */
  log?: TileNote[]; uid?: string; week?: string; rival?: { code: string; name: string; points: number };
}
export const career = (mode: Mode): Career => ({ mode, clock: 0, order: null, late: false, ticket: 0, xp: 0, debt: 0, undos: UNDOS, ask: null, askAt: 14 + Math.random() * 22, turnTo: 0, loud: 0, lastAsk: null, paid: false, deployed: false, fast: false, tidy: null, greened: false, helped: false, placed: 0, total: 0, lates: 0, rough: 0, wrecked: 0 });
/** Pločica je prihvaćena, na redu je sljedeća na istom podu. */
export const nextTile = (c: Career): Career => ({ ...career(c.mode), order: c.order, ticket: c.ticket + 1, xp: c.xp + (c.tidy ? 2 : 1), debt: c.debt, lastAsk: c.ask ?? c.lastAsk, placed: c.placed + 1, total: c.total + c.clock, lates: c.lates + (c.late ? 1 : 0), rough: c.rough + (c.tidy ? 0 : 1), wrecked: c.wrecked, log: c.log, uid: c.uid, week: c.week, rival: c.rival });
/** Novi pod: rok i zadatak kreću ispočetka, a iskustvo i narudžba ostaju. */
export const nextJob = (c: Career): Career => ({ ...career(c.mode), order: c.order, ticket: c.ticket + 1, xp: c.xp, lastAsk: c.ask ?? c.lastAsk });

export const rank = (c: Career): Rank => c.xp >= 20 ? 'senior' : c.xp >= 8 ? 'medior' : 'junior';
/** Nespretnost ruke: 1 junior, 0 senior. Majstor je nema. */
export const clumsy = (c: Career) => c.mode === 'pro' ? 0 : { junior: 1, medior: 0.45, senior: 0 }[rank(c)];
/** Prvi zadatak pada u četvrtak, drugi u petak. */
export const weekday = (c: Career) => (3 + c.ticket) % 5;
export const friday = (c: Career) => weekday(c) === 4;
/** Zahtjev koji još ima smisla: pločicu se ne okreće kad već leži. */
export const pickAsk = (c: Career, laid: boolean): Ask => { const bag = (laid ? ['quiet', 'clean'] : ['turn', 'quiet', 'clean'] as Ask[]).filter(a => a !== c.lastAsk) as Ask[]; return bag[Math.floor(Math.random() * bag.length)]; };
/** Svaka dva boda tehničkog duga nose jednu zvjezdicu; na većem podu podnosi se malo više. */
export const interest = (c: Career) => Math.floor(c.debt / (2 + c.placed / 6));
