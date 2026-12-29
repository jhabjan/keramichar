/** Broj posjeta svih igrača zajedno; null dok ga servis ne javi. */
const LIVE = import.meta.env.PROD && !/(^|\.)localhost$|^127\.|^\[::1\]/.test(location.hostname);
/** Besplatan servis za brojanje, bez računa. Šalje se samo oznaka brojača, bez podataka o igraču. */
const API = 'https://countapi.mileshilliard.com/api/v1', KEY = 'kg-4c3de1e472c4';
let all: number | null = null;
export const visits = () => all;
/** Jedan posjet po otvorenoj kartici: osvježavanje stranice samo pročita broj. */
export const countVisit = async (changed: () => void) => {
  if (!LIVE) return; let seen = false; try { seen = !!sessionStorage.getItem('posjet'); } catch { /* spremanje je zabranjeno */ }
  try {
    const r = await fetch(`${API}/${seen ? 'get' : 'hit'}/${KEY}`, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) }), v = r.ok ? Number((await r.json() as { value?: unknown }).value) : 0;
    if (!Number.isInteger(v) || v < 1) return; all = v; changed(); try { sessionStorage.setItem('posjet', '1'); } catch { /* svejedno je izbrojen */ }
  } catch { /* servis ne odgovara, broj se ne prikazuje */ }
};
