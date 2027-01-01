import type { Look } from './gpu.ts';
import type { Broken } from './shards.ts';
import type { TilePose } from './adhesive.ts';
import type { GroutState } from './grout.ts';
import type { Career } from './modes.ts';
import type { Lang } from './i18n/index.ts';
import type { Station } from './stations.ts';

export interface Settings { lang: Lang | null; sound: boolean; radio: boolean; assist: boolean; pad: boolean; grab: boolean; /** Zglob i kut gletera su otvoreni dok se nanosi ljepilo. */ tune?: boolean; station: Station; /** Glasnoća radija, 0 do 1. */ volume: number; /** Izbor iz obavijesti o podacima: smije li igra sama zvati brojač posjeta i radio postaje. Nema ga dok igrač ne odabere. */ consent?: 'all' | 'min'; /** Pristao je i na anonimno brojanje koraka (pitanje o tome postoji od 1. 1. 2027.; raniji pristanak ga ne uključuje). */ count?: boolean; /** Grafika se na ovom uređaju srušila, pa se neko vrijeme crta jednostavnije. */ look?: Look }
export interface SaveGame {
  v: 2; at: number; phase: string; adhesive: { bed: Float32Array; smear: Float32Array }; load: number; angle: number; age: number;
  tile: TilePose; laid: boolean; hits: number; cracked: number; grout: GroutState; best: number; jobs: number;
  levelBroken: boolean; tileBroken: Broken | null; laidBroken: number[]; laidHits?: (Broken & { i: number })[]; turn?: number; ruined: number; radioBroken?: number; buckets?: number[]; mortar?: { p: number; w: number; mixed: number }; bedRatio?: number; /** Koja je rubna pločica već odrezana i koliki joj je razmak do zida. */ cut?: number[]; loadRatio?: number; gone?: number[]; /** Prah u vreći (kg). */ sack?: number; rubble?: { x: number; z: number; list: Broken[]; /** koliko je komada s hrpe već u korpi */ n?: number }; /** Pločice čije su krhotine u korpi za šutu. */ skip?: Broken[]; drunk?: number; /** ljepilo na gleteru, 0 do 1 */ grime?: number; /** Kutija, boca, čaša, vrč, kruh i pivo [na hrpi, x, z, okret], vino u vrču te vino i mineralna u čaši (l). */ bar?: { turn: number; at: number[][]; wine: number; w: number; m: number; /** Gablec: što je u kruhu, zagriza, spljoštenost. */ food?: number[]; /** Pivo u boci (l) i je li otvoreno. */ beer?: number[]; /** Šnita parizera na pločicama. */ slices?: number; /** Masne fleke [na hrpi, x, z, jačina]. */ grease?: number[][]; /** Krpa: prljavština, vlaga, izgorjelo, masnoća. */ rag?: number[] }; stubs?: number[]; career?: Career; /** Nivelatori: klinovi koji čekaju na podu [x, z, smjer, greška] i stanje klipsa oko pločice na redu. */ clips?: { floor: number[][]; mine: number[] }; /** Klinovi i klipse prošlog majstora [x, y, z, kvaternion], prazno ako ih više nema. */ old?: number[][];
  /** Koliko pločica leži, koliko ih igrač želi složiti, kako su legle [mjesto, x, z, okret, y, ax, az, uzorak] i gdje stoje hrpa i vreća. */
  floor?: { n: number; want: number; poses: number[][]; props: number[] };
}
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open(import.meta.env.DEV && location.search.startsWith('?test') ? 'keramichar-test' : 'keramichar-simulator-2027', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('data');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
let db: Promise<IDBDatabase> | null = null;
const run = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const d = await (db ??= open());
  return new Promise((ok, no) => { const t = d.transaction('data', mode), r = fn(t.objectStore('data')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); });
};
export const read = <T>(key: 'settings' | 'game' | 'seen' | 'me') => run<T | undefined>('readonly', s => s.get(key)).catch(() => undefined);
/** Vraća false ako preglednik ne dopušta spremanje (npr. privatni prozor). */
export const write = (key: 'settings' | 'game' | 'seen' | 'me', v: unknown) => run('readwrite', s => s.put(v, key)).then(() => true, () => false);
export const remove = (key: 'game') => run('readwrite', s => s.delete(key)).catch(() => undefined);
export const persist = () => { void navigator.storage?.persist?.().catch(() => false); };
