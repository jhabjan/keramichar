// Održavanje: node server/admin.ts [stanje | igre <dana> | prijave | nadji <ime ili ID> | ime <ID> <novo ime> | zabrani <ID> | dopusti <ID>]
import { join } from 'node:path';
import { Db } from './db.ts';
import { STEPS, cleanName, readPublic } from './shared.ts';
const [what = 'stanje', a = '', ...rest] = process.argv.slice(2), db = new Db(join(process.env.DATA ?? join(import.meta.dirname, 'data'), 'keramichar.db')), id = readPublic(a) ?? '';
const done = (ok: boolean) => console.log(ok ? 'Gotovo.' : 'Nema tog ID-a.');
if (what === 'stanje') console.log(db.counts());
else if (what === 'igre') {
  const days = Math.max(1, Math.round(Number(a)) || 30), since = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10), rows = db.steps(since), of = (s: string) => rows.find(r => r.step === s), first = of('start')?.n ?? 0;
  const name = { start: 'Počeli igru', place: 'Nanijeli ljepilo', bed: 'Spustili pločicu', tile: 'Prva pločica gotova', grout: 'Došli do fugiranja', wash: 'Došli do pranja', done: 'Predali posao', help: 'Uzeli pomoć' };
  console.log(`Od ${since} (igrači koji su prihvatili brojanje):`); console.table(STEPS.map(s => { const r = of(s), n = r?.n ?? 0; return { korak: name[s], igara: n, posto: first ? Math.round(n / first * 100) : 0, 'prosjek min': n ? +(r!.secs / n / 60).toFixed(1) : 0, majstor: r?.pro ?? 0, 'IT-jevac': r?.it ?? 0 }; }));
  console.table(db.sizes(since).map(r => ({ pločica: r.tiles, počelo: r.start, završilo: r.done })));
}
else if (what === 'prijave') console.table(db.reports());
else if (what === 'nadji') console.table(db.find(readPublic(a) ?? a));
else if (what === 'ime') { const n = cleanName(rest.join(' ')); if (n) done(db.rename(id, n)); else console.log('Ime mora imati 2 do 20 znakova, bez poveznica.'); }
else if (what === 'zabrani' || what === 'dopusti') done(db.ban(id, what === 'zabrani'));
else console.log('Naredbe: stanje, igre <dana>, prijave, nadji <ime ili ID>, ime <ID> <novo ime>, zabrani <ID>, dopusti <ID>');
db.close();
