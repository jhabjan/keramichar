import { list } from './i18n/index.ts';
import { read, write } from './save.ts';

type Pool = 'sms.spread' | 'sms.place' | 'sms.bed' | 'sms.grout' | 'sms.wash' | 'sms.any' | 'sms.hairline' | 'sms.crack' | 'sms.level' | 'sms.radio' | 'sms.drip' | 'sms.empty' | 'sms.pro' | 'sms.it' | 'sms.late' | 'sms.askTurn' | 'sms.askQuiet' | 'sms.askClean' | 'sms.incident' | 'sms.fridayOk' | 'sms.promo' | 'sms.gem' | 'sms.glass' | 'sms.clip' | 'sms.cut' | 'sms.old' | 'sms.podri' | 'sms.pariz' | 'sms.beer' | 'sms.burp' | 'sms.squash' | 'sms.spill' | 'sms.drunk' | 'sms.fire' | 'sms.help' | 'sms.back' | 'quit.story' | 'quit.it' | 'call.ask' | 'call.askIt' | 'call.say' | 'call.sayIt';
/** Poruke idu nasumično i ne ponavljaju se dok se ne izredaju sve; viđene se pamte i između igranja. */
export class Inbox {
  private seen = new Set<string>(); private who = ''; private last = '';
  async load() { this.seen = new Set(await read<string[]>('seen') ?? []); }
  /** Je li iz ove hrpe već nešto viđeno. */
  knows(p: Pool) { return list(p).some((_, i) => this.seen.has(`${p}:${i}`)); }
  /** Tri različita izgovora; prvi put uvijek ista tri najpoznatija. */
  three(a: Pool, b?: Pool): string[] {
    if (!this.knows(a)) { const k = [0, 1, 2]; for (const i of k) this.seen.add(`${a}:${i}`); void write('seen', [...this.seen]); return k.map(i => list(a)[i]); }
    const out: string[] = []; for (let n = 0; n < 24 && out.length < 3; n++) { const q = this.next(a, b); if (!out.includes(q)) out.push(q); } return out;
  }
  /** Iz prve hrpe u kojoj još ima neviđenih; `mix` je vjerojatnost da se prvo pogleda druga hrpa. */
  next(a: Pool, b?: Pool, mix = 0.35): string {
    const order = b ? Math.random() < mix ? [b, a] : [a, b] : [a], fresh = (p: Pool) => list(p).map((_, i) => `${p}:${i}`).filter(k => !this.seen.has(k));
    let bag = order.map(fresh).find(x => x.length);
    if (!bag) { for (const p of order) list(p).forEach((_, i) => this.seen.delete(`${p}:${i}`)); bag = order.flatMap(fresh).filter(k => k !== this.last); }
    const text = (k: string) => { const i = k.lastIndexOf(':'); return list(k.slice(0, i) as Pool)[+k.slice(i + 1)]; }, other = bag.filter(k => text(k).split('|')[0] !== this.who), from = other.length ? other : bag;
    const k = from[Math.floor(Math.random() * from.length)], m = text(k); this.seen.add(k); this.last = k; this.who = m.split('|')[0]; void write('seen', [...this.seen]); return m;
  }
}
