import { en } from './en.ts';
import { hr } from './hr.ts';
import type { Dict } from './hr.ts';
import { itEn } from './it.en.ts';
import { itHr } from './it.hr.ts';

// Novi jezik: dodaj datoteku poput en.ts i upiši je ovdje.
export const LANGS = { hr: { name: 'Hrvatski', dict: hr as Dict }, en: { name: 'English', dict: en } } as const;
export type Lang = keyof typeof LANGS;
type Str = { [K in keyof Dict]: Dict[K] extends string ? K : never }[keyof Dict];
type Arr = Exclude<keyof Dict, Str>;

/** Početni jezik je hrvatski; tko u Postavkama odabere drugi, njemu se pamti. */
export const detect = (): Lang => 'hr';
let lang: Lang = detect();
const subs = new Set<() => void>();
export const current = () => lang;
export const onLang = (f: () => void) => { subs.add(f); };
export const setLang = (l: Lang) => { lang = l; document.documentElement.lang = l; subs.forEach(f => f()); };
/** IT-jevac iste stvari zove drugim imenom. */
const JARGON: Record<Lang, Partial<Record<Str, string>>> = { hr: itHr, en: itEn };
let jargon = false; export const setJargon = (v: boolean) => { jargon = v; };
/** Na gumbu uz IT naziv u drugom redu uvijek stoji i majstorski. */
const word = (k: Str) => { const p = LANGS[lang].dict[k] as string, j = jargon && JARGON[lang][k]; return !j ? p : k.startsWith('btn.') && !j.includes('\n') ? `${j}\n${p}` : j; };
export const t = (k: Str, v: Record<string, string | number> = {}) => word(k).replace(/\{(\w+)\}/g, (_, n: string) => String(v[n] ?? ''));
export const list = (k: Arr) => LANGS[lang].dict[k];
export const num = (v: number, d = 1) => new Intl.NumberFormat(lang === 'hr' ? 'hr-HR' : 'en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
