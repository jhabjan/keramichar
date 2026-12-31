// Održavanje: node server/admin.ts [stanje | prijave | nadji <ime ili ID> | ime <ID> <novo ime> | zabrani <ID> | dopusti <ID>]
import { join } from 'node:path';
import { Db } from './db.ts';
import { cleanName, readPublic } from './shared.ts';
const [what = 'stanje', a = '', ...rest] = process.argv.slice(2), db = new Db(join(process.env.DATA ?? join(import.meta.dirname, 'data'), 'keramichar.db')), id = readPublic(a) ?? '';
const done = (ok: boolean) => console.log(ok ? 'Gotovo.' : 'Nema tog ID-a.');
if (what === 'stanje') console.log(db.counts());
else if (what === 'prijave') console.table(db.reports());
else if (what === 'nadji') console.table(db.find(readPublic(a) ?? a));
else if (what === 'ime') { const n = cleanName(rest.join(' ')); if (n) done(db.rename(id, n)); else console.log('Ime mora imati 2 do 20 znakova, bez poveznica.'); }
else if (what === 'zabrani' || what === 'dopusti') done(db.ban(id, what === 'zabrani'));
else console.log('Naredbe: stanje, prijave, nadji <ime ili ID>, ime <ID> <novo ime>, zabrani <ID>, dopusti <ID>');
db.close();
