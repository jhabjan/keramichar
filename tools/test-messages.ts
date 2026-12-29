// Jezici moraju imati iste ključeve i jednako duge liste, a poruke poznate pošiljatelje.
import { hr } from '../src/i18n/hr.ts';
import { en } from '../src/i18n/en.ts';
import { itEn } from '../src/i18n/it.en.ts';
import { itHr } from '../src/i18n/it.hr.ts';
let bad = 0, n = 0; const fail = (m: string) => { bad++; console.error(m); }, A = hr as Record<string, string | string[]>, B = en as Record<string, string | string[]>;
for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
  const a = A[k], b = B[k]; if (a === undefined || b === undefined) { fail(`nema: ${k}`); continue; } if (!Array.isArray(a)) continue; if (a.length !== b.length) fail(`duljina: ${k} ${a.length}/${b.length}`);
  if (k.startsWith('sms.')) a.forEach((m, i) => { n++; const w = m.split('|')[0], v = b[i]?.split('|')[0]; if (w !== v) fail(`pošiljatelj: ${k}[${i}] ${w}/${v}`); if (!A[`sms.${w}`]) fail(`nepoznat: ${w}`); }); if (k.startsWith('sms.') && new Set(a).size !== a.length) fail(`duplikat: ${k}`);
}
for (const k of new Set([...Object.keys(itHr), ...Object.keys(itEn)])) if (typeof A[k] !== 'string' || !(k in itHr) || !(k in itEn)) fail(`žargon: ${k}`);
console.log(`${Object.keys(A).length} ključeva, ${n} poruka, grešaka ${bad}`); if (bad) process.exit(1);
