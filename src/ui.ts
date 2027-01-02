import { ORDER, STATIONS } from './stations.ts';
import { version } from '../package.json';
import { LANGS, current, list, num, onLang, setLang, t } from './i18n/index.ts';
import type { Lang } from './i18n/index.ts';
import { calculate, isSliver } from './quantities.ts';
import type { JobInput } from './quantities.ts';
import type { Settings } from './save.ts';
import { WRIST } from './layout.ts';
import type { Mode } from './modes.ts';

type Child = Node | string | null | false;
/** Kontakt autora, na naslovnici uz potpis. */
const MAIL = 'habjan@gmail.com';
type Consent = NonNullable<Settings['consent']>;
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, p: Partial<Record<string, unknown>> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(p)) if (k === 'class') e.className = v as string; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener); else if (k in e) (e as unknown as Record<string, unknown>)[k] = v; else e.setAttribute(k, String(v));
  e.append(...kids.filter((c): c is Node | string => !!c)); return e;
};
/** Natpis u dva reda: glavni naziv i ispod njega sitnije objašnjenje. */
const two = (s: string): (Node | string)[] => { const [a, b] = s.split('\n'); return b ? [el('span', { class: 'two' }, a, el('small', {}, b))] : [a]; };
/** Alat u redu iznad gumba. `tune`: dodir na alat koji je već u ruci otvara ili zatvara njegovo ugađanje. */
export interface Kit { label: string; run: () => void; on?: boolean; main?: boolean; tune?: boolean }
/** `top`: stalno u redu s mjerama (`bare` bez naziva), a ostalo se pokaže samo kad treba pripaziti ili uz `show`. `tone`: dobro, pripazi ili loše. `zone` je dio crte u kojem želiš biti, a `x` ključ objašnjenja. */
export type Gauge = [name: string, value: string, bar?: number, o?: { tone?: 'good' | 'mind' | 'bad'; zone?: [number, number]; x?: Parameters<typeof t>[0]; top?: boolean; bare?: boolean; show?: boolean; /** sličica uz mjeru; `rev` kaže kad je treba ponovno nacrtati */ pic?: (g: CanvasRenderingContext2D, n: number) => void; rev?: number; note?: string }];
export interface Btn { label: string; run: () => void; main?: boolean; off?: boolean; /** Rijetko treba, pa stoji pod „Više”. */ more?: boolean }
export interface Row { label: string; value: string; ok?: boolean }

type LoadStep = 'load' | 'load.room' | 'load.tex' | 'load.light';
/** Je li na ekranu poruka o grešci; učitavanje je tada više ne smije skloniti. */
export let failed = false;
export const bootFail = (msg: string) => { failed = true; const b = document.getElementById('boot'); if (!b) { document.body.append(el('div', { id: 'boot' }, el('b', {}, msg))); return; } b.classList.remove('off'); b.replaceChildren(el('b', {}, msg)); };

export class UI {
  root = document.getElementById('ui')!;
  private loading = document.getElementById('boot')!; private stepKey: LoadStep = 'load';
  private title = el('div', { class: 'title', hidden: true });
  private hud = el('div', { class: 'hud', hidden: true });
  private gauges = el('div', { class: 'gauges', role: 'button', tabIndex: 0, onclick: () => this.explain(), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); this.explain(); } } }); private topRow = el('div', { class: 'row' });
  private hintEl = el('div', { class: 'hint', role: 'status' }); private actions = el('div', { class: 'row' });
  private slider = el('label', { class: 'slider tool' }); private sName = el('span'); private sIn = el('input', { type: 'range' }); private sOut = el('output');
  private smsEl = el('div', { class: 'sms off', role: 'status' }); private powerEl = el('div', { class: 'power', hidden: true });
  private panel: HTMLElement | null = null; private rebuild: (() => void) | null = null;
  private fmt: (v: number) => string = String; private lastBtns = ''; private smsT = 0;
  onPad: (x: number, y: number) => void = () => {};
  onSlide: (v: number) => void = () => {}; onTop: { calc: () => void; quit: () => void; settings: () => void; version: () => void } = { calc: () => {}, quit: () => {}, settings: () => {}, version: () => {} };
  /** Ljestvica i majstor; null dok nema servera, pa gumba nema. */
  people: { board: () => void; master: () => void; label: () => string; /** gledanje uživo usred igre */ air: () => void; airLabel: () => string } | null = null;

  constructor() {
    this.slider.append(this.sName, this.sIn, this.sOut);
    this.sIn.addEventListener('input', () => { this.sOut.value = this.fmt(+this.sIn.value); this.mark(); this.onSlide(+this.sIn.value); });
    this.hud.append(el('div', { class: 'top' }, this.gauges, this.topRow), el('div', { class: 'bottom' }, this.hintEl, el('div', { class: 'sliders' }, this.slider), this.kitEl, this.actions), this.smsEl, this.powerEl);
    this.padEl = this.makePad(); this.hud.append(this.padEl, this.eyeEl, this.knob);
    // na uskom ekranu poruka stane ispod mjerača, koliko god redaka imao
    new ResizeObserver(() => this.hud.style.setProperty('--gh', `${this.gauges.offsetHeight}px`)).observe(this.gauges);
    // visina klizača i gumba bez upute: kružić za hodanje stoji tik iznad njih
    const low = this.hintEl.parentElement!, fit = new ResizeObserver(() => { const top = [...low.children].filter(q => q !== this.hintEl).map(q => q.getBoundingClientRect()).filter(r => r.height).map(r => r.top); this.hud.style.setProperty('--ch', `${top.length ? Math.round(low.getBoundingClientRect().bottom - Math.min(...top)) : 0}px`); });
    fit.observe(low); for (const q of low.children) fit.observe(q);
    this.root.append(this.hud, this.title); this.progress(0);
    // izlaz je uvijek na ekranu, na mobitelu kraći; kvadratura i gledanje uživo su u postavkama
    const top = () => this.topRow.replaceChildren(el('button', { class: 'leave', 'aria-label': t('btn.quit').replace('\n', ', '), onclick: () => this.onTop.quit() }, el('span', { class: 'long' }, ...two(t('btn.quit'))), el('span', { class: 'brief' }, t('btn.quitShort'))), el('button', { onclick: () => this.onTop.settings() }, t('btn.settings')));
    top(); onLang(() => { top(); this.lastBtns = this.kitKey = ''; this.askDraw?.(); this.rebuild?.(); });
  }
  /** Gumb za pogled: gurni ga i kamera se okreće u tu stranu dok ga držiš (x, y od -1 do 1), dodirni ga i jedan prst gleda dok ga ne dodirneš opet. */
  onEye: { down: () => boolean; move: (x: number, y: number) => void; up: (tap: boolean) => void } = { down: () => false, move: () => {}, up: () => {} };
  private eyeEl = this.makeEye(); eye(show: boolean, on: boolean, label: string) { const b = this.eyeEl; if (b.hidden === show) b.hidden = !show; if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', String(on)); if (b.getAttribute('aria-label') !== label) b.setAttribute('aria-label', label); }
  private makeEye() {
    const b = el('button', { class: 'eye', type: 'button', hidden: true }) as HTMLButtonElement; b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
    let id = -1, x = 0, y = 0, far = 0, t = 0;
    b.addEventListener('pointerdown', e => { if (id >= 0 || e.button) return; e.preventDefault(); if (!this.onEye.down()) return; id = e.pointerId; x = e.clientX; y = e.clientY; far = 0; t = e.timeStamp; try { b.setPointerCapture(id); } catch { /* sintetički događaj */ } });
    b.addEventListener('pointermove', e => { if (e.pointerId !== id) return; let dx = (e.clientX - x) / 40, dy = (e.clientY - y) / 40; const l = Math.hypot(dx, dy); far = Math.max(far, l * 40); if (l > 1) { dx /= l; dy /= l; } b.style.transform = `translate(${dx * 16}px,${dy * 16}px)`; this.onEye.move(dx, dy); });
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; b.style.transform = ''; this.onEye.up(e.type === 'pointerup' && far < 10 && e.timeStamp - t < 450); };
    b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end); b.addEventListener('contextmenu', e => e.preventDefault());
    b.addEventListener('click', e => { if (e.detail === 0 && this.onEye.down()) this.onEye.up(true); }); /* tipkovnica i čitači ekrana */
    return b;
  }
  private padEl: HTMLElement; set padOn(v: boolean) { this.padEl.hidden = !v; }
  private makePad() {
    const knob = el('i'), pad = el('div', { class: 'pad', 'aria-hidden': 'true' }, knob); let id = -1;
    const mv = (e: PointerEvent) => { if (e.pointerId !== id) return; const r = pad.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } knob.style.transform = `translate(${x * r.width / 4}px,${y * r.width / 4}px)`; this.onPad(x, y); };
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; knob.style.transform = ''; this.onPad(0, 0); };
    pad.addEventListener('pointerdown', e => { id = e.pointerId; pad.setPointerCapture(id); mv(e); }); pad.addEventListener('pointermove', mv); pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end); return pad;
  }
  /** Napredak učitavanja od 0 do 1; traka nikad ne ide natrag. */
  progress(k: number, step?: LoadStep) {
    if (failed) return;
    if (step) this.stepKey = step; this.pct = Math.max(this.pct, Math.min(1, k)); const p = Math.round(this.pct * 100), q = (s: string) => this.loading.querySelector<HTMLElement>(s)!;
    q('b').textContent = t('load'); q('output').textContent = `${p} %`; q('i').style.transform = `scaleX(${this.pct})`; q('small').textContent = this.stepKey === 'load' ? '' : t(this.stepKey); this.loading.setAttribute('aria-valuenow', String(p));
  }
  private pct = 0.01;
  loaded() { if (failed) return; this.loading.classList.add('off'); setTimeout(() => this.loading.remove(), 700); }
  fail(msg: string) { bootFail(msg); }
  private count: number | null = null;
  setCount(c: number | null) { this.count = c; this.refreshTitle(); }
  /** Popis igara uživo na početnoj; puni ga People. */
  readonly now = el('div', { class: 'now', hidden: true }); get titled() { return !this.title.hidden; } private boardBtn: HTMLElement | null = null; boardLabel() { if (this.boardBtn && this.people) this.boardBtn.textContent = this.people.label(); }
  showTitle(canContinue: boolean, on: { start: () => void; cont: () => void }) {
    this.hud.hidden = true; this.title.hidden = false;
    const draw = () => this.title.replaceChildren(
      el('div', {}, el('h1', { 'aria-label': 'Keramichar Simulator 2027' }, el('div', { class: 'tiles', 'aria-hidden': 'true' }, ...[...'KERAMICHAR'].map(c => el('span', {}, c)))), el('p', { class: 'sub' }, t('app.sub')), el('p', { class: 'tag' }, t('app.tag'))), this.now,
      el('div', { class: 'row' }, canContinue && el('button', { class: 'main', onclick: on.cont }, t('btn.continue')), el('button', { class: canContinue ? '' : 'main', onclick: on.start }, t(canContinue ? 'btn.newGame' : 'btn.start')),
        !!this.people && (this.boardBtn = el('button', { onclick: () => this.people?.board() }, this.people.label())), !!this.people && el('button', { onclick: () => this.people?.master() }, t('net.master')), el('button', { onclick: () => this.onTop.calc() }, t('btn.calc')), el('button', { onclick: () => this.help() }, t('btn.help')), el('button', { onclick: () => this.onTop.settings() }, t('btn.settings')), el('p', { class: 'credit' }, el('b', { onclick: () => this.onTop.version() }, `KERAMICHAR v.${version}`), ' by ', el('b', {}, 'HABJAN'), el('a', { class: 'mail', href: `mailto:${MAIL}` }, MAIL), el('button', { class: 'link', onclick: () => this.rules() }, t('law.btn')), this.count !== null && el('small', { class: 'count' }, t('count.all', { v: num(this.count, 0) })))));
    draw(); this.titleDraw = draw;
  }
  private titleDraw: (() => void) | null = null;
  refreshTitle() { if (!this.title.hidden) this.titleDraw?.(); }
  showHud() { this.title.hidden = true; this.hud.hidden = false; }
  set hint(s: string) { if (this.hintEl.textContent !== s) this.hintEl.textContent = s; this.hintEl.hidden = !s; }
  /** Zaslon s mjerama: naziv, vrijednost, crta, a uz to boja, zelena zona na crti i objašnjenje. */
  private rows: Gauge[] = [];
  setGauges(rows: Gauge[]) { this.rows = rows;
    const key = JSON.stringify(rows); if (this.gauges.dataset.k === key) return; this.gauges.dataset.k = key;
    const top = rows.filter(r => r[3]?.top), rest = top.length ? rows.filter(r => !r[3]?.top && (r[3]?.show || r[3]?.tone === 'mind' || r[3]?.tone === 'bad')) : rows; this.gauges.classList.toggle('slim', !!top.length);
    this.gauges.replaceChildren(...(top.length ? [el('div', { class: 'pill' }, ...top.map(([a, b, , o]) => el('span', { class: `q ${o?.tone ?? ''}` }, !o?.bare && a, el('b', {}, b))))] : []), ...rest.map(([a, b, r, o]) => el('div', { class: `g ${o?.tone ?? ''}${o?.pic ? ` under${parseFloat(b) > this.grew ? ' up' : ''}` : ''}` }, !!o?.pic && this.picture(o.pic), a && el('span', {}, a), el('b', {}, b), r !== undefined && el('i', { class: o?.zone ? 'zone' : '', style: `--v:${Math.max(0, Math.min(1, r)).toFixed(3)}${o?.zone ? `;--a:${o.zone[0]};--b:${o.zone[1]}` : ''}` }), !!o?.note && el('small', {}, o.note)))); this.gauges.hidden = !rows.length; const P = rest.find(r => r[3]?.pic); this.grew = P ? parseFloat(P[1]) : 999;
  }
  /** Zadnji postotak ljepila: kad naraste, broj poskoči. */
  private grew = 999;
  private picture(draw: (g: CanvasRenderingContext2D, n: number) => void, n = 96) { const c = el('canvas', { width: n, height: n }); draw(c.getContext('2d')!, n); return c; }
  /** Dodir na zaslon objasni svaku stavku koja je trenutno na njemu. */
  private explain() {
    const seen = this.rows.filter(r => r[3]?.x); if (!seen.length || this.open) return;
    this.show(() => el('section', { class: 'panel about', role: 'dialog', 'aria-label': t('gx.title') }, el('h2', {}, t('gx.title')), el('p', { class: 'note' }, t('gx.legend')),
      el('ul', {}, ...seen.map(([a, b, , o]) => el('li', { class: o!.tone ?? '' }, el('div', {}, el('b', {}, a), el('span', {}, b)), el('p', {}, t(o!.x!))))),
      el('div', { class: 'row' }, el('button', { class: 'main', onclick: () => this.close() }, t('btn.close')))));
  }
  onMix: (what: 'water' | 'powder', v: number) => void = () => {}; private mixEl = el('div', { class: 'mixer', hidden: true }); private mixKey = '';
  /** Količina na klizaču za korak koji je na redu. */
  mixAt = 0;
  /** Točenje u koracima. Klizač postoji samo za korak koji je na redu, a zeleni dio je količina po receptu. */
  mixer(o: { steps: string[]; at: number; pick: { name: string; unit: string; d: number; step: number; max: number; start: number; zone: [number, number] | null } | null } | null) {
    this.mixEl.hidden = !o; if (!o) { this.mixKey = ''; return; } const P = o.pick, key = JSON.stringify([current(), o.steps, o.at, P && [P.name, P.max.toFixed(2), P.zone?.map(v => v.toFixed(2))]]); if (key === this.mixKey) return; this.mixKey = key; if (!this.mixEl.parentElement) this.actions.before(this.mixEl);
    const steps = el('ol', {}, ...o.steps.map((q, i) => el('li', { class: i < o.at ? 'ok' : i === o.at ? 'now' : '' }, el('b', {}, i < o.at ? '✓' : String(i + 1)), q))); if (!P) { this.mixEl.replaceChildren(steps); return; }
    const { step, d, zone } = P, grid = (v: number) => Math.max(step, Math.round(v / step) * step), max = grid(P.max), min = step; this.mixAt = grid(P.start);
    const out = el('output'), i = el('input', { type: 'range', min, max, step, value: String(this.mixAt), 'aria-label': P.name }), pos = (v: number) => Math.max(0, Math.min(1, (v - min) / (max - min)));
    const say = () => { this.mixAt = +i.value; out.value = `${num(this.mixAt, d)} ${P.unit}`; i.style.setProperty('--p', String(pos(this.mixAt))); }; i.addEventListener('input', say); say(); if (zone) { i.classList.add('zone'); i.style.setProperty('--z1', String(pos(zone[0]))); i.style.setProperty('--z2', String(pos(zone[1]))); }
    this.mixEl.replaceChildren(steps, el('div', { class: 'slider' }, el('span', {}, P.name), i, out));
  }
  private lvEl = el('div', { class: 'vial', hidden: true, role: 'img' }); private lvKey = '';
  /** Uvećana libela: mjehurić ide prema višoj strani, a `limit` je nagib do kojeg još vrijedi kao ravno. */
  level(o: { v: number; ok: boolean; wide: boolean; limit: number } | null) {
    this.lvEl.hidden = !o; if (!o) return; const mmv = num(Math.abs(o.v) * 1000, 1), key = `${o.v.toFixed(5)} ${o.ok} ${o.wide} ${current()}`; if (key === this.lvKey) return; this.lvKey = key;
    if (!this.lvEl.childElementCount) this.lvEl.append(el('span'), el('div', {}, el('i')), el('span'), el('b')); if (!this.lvEl.parentElement) this.hintEl.after(this.lvEl);
    const [a, tube, b, n] = this.lvEl.children as unknown as HTMLElement[]; a.textContent = t(o.wide ? 'lvl.l' : 'lvl.f'); b.textContent = t(o.wide ? 'lvl.r' : 'lvl.n'); n.textContent = `${o.ok ? '✓ ' : ''}${mmv} mm/m`; this.lvEl.classList.toggle('ok', o.ok);
    (tube.firstElementChild as HTMLElement).style.left = `${50 + 36 * Math.max(-1, Math.min(1, o.v / (o.limit * 4)))}%`; this.lvEl.setAttribute('aria-label', `${t('btn.level')}: ${n.textContent}`);
  }
  /** Dok pomoć radi, vrijede samo ovi gumbi. */
  only: Btn[] | null = null;
  setButtons(b: Btn[]) {
    if (this.only) b = this.only;
    b = b.filter(q => !q.off); const fold = b.filter(q => q.more).length > 1 /* jedan jedini ne treba skrivati */, key = current() + this.full + JSON.stringify(b.map(q => [q.label, q.main, q.off, q.more])); if (key === this.lastBtns) return; this.lastBtns = key;
    const had = this.moreBtn.contains(document.activeElement); if (fold) { this.moreBtn.textContent = t(this.full ? 'btn.less' : 'btn.more'); this.moreBtn.setAttribute('aria-expanded', String(this.full)); }
    this.actions.replaceChildren(...b.filter(q => this.full || !fold || !q.more).map(q => el('button', { class: q.main ? 'main' : '', onclick: q.run }, ...two(q.label))), ...(fold ? [this.moreBtn] : [])); if (had && fold) this.moreBtn.focus({ preventScroll: true });
  }
  /** Dok je `full` ugašen, rijetki gumbi čekaju pod „Više”. */
  full = false; private moreBtn = el('button', { class: 'more', type: 'button', onclick: () => { this.full = !this.full; } });
  private kitEl = el('div', { class: 'kit', role: 'group', hidden: true }); private kitKey = '';
  /** Red alata: što je u ruci i što se još može uzeti. */
  setKit(k: Kit[]) {
    const key = JSON.stringify(k); if (key === this.kitKey) return; this.kitKey = key; this.kitEl.hidden = !k.length; const at = [...this.kitEl.children].indexOf(document.activeElement as HTMLElement); this.kitEl.setAttribute('aria-label', t('kit.name'));
    this.kitEl.replaceChildren(...k.map(q => { const b = el('button', { type: 'button', class: `${q.on ? 'on' : ''}${q.main ? ' main' : ''}${q.tune !== undefined ? ' tune' : ''}`, 'aria-pressed': String(!!q.on), onclick: q.run }, q.label); if (q.tune !== undefined) b.setAttribute('aria-expanded', String(q.tune)); return b; })); if (at >= 0) (this.kitEl.children[at] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }
  /** Klizači i okrugli gumb za šaku sklonjeni su dok ih igrač ne otvori. */
  set shut(v: boolean) { if (this.hud.classList.contains('shut') !== v) this.hud.classList.toggle('shut', v); }
  private callEl = el('div', { class: 'sms call off', role: 'group' }); private callOn = false; private held: [string, string | undefined] | null = null;
  /** Mobitel: tko zove, što kaže i čime se može odgovoriti. Poruka koja stigne usred poziva pričeka da završi. */
  call(o: { from: string; text: string; ring?: boolean; btns: Btn[] } | null) {
    if (!o) { if (!this.callOn) return; this.callOn = false; this.callEl.classList.add('off'); const h = this.held; this.held = null; if (h) this.sms(...h); return; }
    this.callOn = true; clearTimeout(this.smsT); this.smsEl.classList.add('off'); if (!this.callEl.parentElement) { this.hud.append(this.callEl); void this.callEl.offsetWidth; } this.callEl.setAttribute('aria-label', o.from);
    this.callEl.replaceChildren(el('b', {}, o.from), el('p', { role: 'status' }, o.text), ...(o.btns.length ? [el('div', { class: o.ring ? 'two2' : 'say' }, ...o.btns.map(q => el('button', { class: q.main ? 'main' : '', type: 'button', onclick: q.run }, q.label)))] : [])); this.callEl.classList.toggle('ring', !!o.ring); this.callEl.classList.remove('off');
  }
  setSlider(o: { name: string; min: number; max: number; step: number; value: number; fmt: (v: number) => string; turn?: (d: number) => void } | null) {
    this.slider.hidden = !o; if (!o) return; this.slider.querySelectorAll('.turn').forEach(b => b.remove()); if (o.turn) this.turners(o.turn); this.fmt = o.fmt; this.sName.textContent = o.name; Object.assign(this.sIn, { min: o.min, max: o.max, step: o.step }); this.sIn.value = String(o.value); this.sOut.value = o.fmt(o.value); this.mark();
  }
  /** Tipke za okretanje: kratak dodir je sitan pomak, a držanje okreće sve brže. */
  private turners(turn: (d: number) => void, to = this.sIn) {
    const mk = (d: number, label: string, path: string) => { const b = el('button', { class: 'turn', 'aria-label': label, title: label, onpointerdown: (e: PointerEvent) => { b.setPointerCapture(e.pointerId); turn(d); }, onpointerup: () => turn(0), onpointercancel: () => turn(0), oncontextmenu: (e: Event) => e.preventDefault(), onkeydown: (e: KeyboardEvent) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) turn(d); }, onkeyup: () => turn(0) });
      b.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`; return b; };
    to.before(mk(1, t('btn.turnL'), '<path d="M4 5v5h5"/><path d="M4.6 10A8 8 0 1 1 4 14"/>')); to.after(mk(-1, t('btn.turnR'), '<path d="M20 5v5h-5"/><path d="M19.4 10A8 8 0 1 0 20 14"/>'));
  }
  setValue(v: number) { this.sIn.value = String(v); this.sOut.value = this.fmt(v); this.mark(); }
  private mark() { const i = this.sIn; i.style.setProperty('--p', String((+i.value - +i.min) / (+i.max - +i.min))); }
  onRadio: (w: 'power' | 'next' | 'prev' | 'up' | 'down') => void = () => {}; onMenu = false; private rm: HTMLElement | null = null; private rmKey = '';
  radioMenu(o: { x: number; y: number; on: boolean; name: string; sub: string; volume: number } | null) {
    if (!o) { if (this.rm) { this.rm.classList.add('off'); this.onMenu = false; } return; }
    if (!this.rm) { this.rm = el('div', { class: 'rmenu off', role: 'group', onpointerenter: () => { this.onMenu = true; }, onpointerleave: () => { this.onMenu = false; } }); this.rm.addEventListener('wheel', e => { e.preventDefault(); this.onRadio((e.deltaY || e.deltaX) < 0 ? 'up' : 'down'); }, { passive: false }); this.hud.append(this.rm); }
    const key = JSON.stringify([o.on, o.name, o.sub, Math.round(o.volume * 10), current()]); if (key !== this.rmKey) {
      this.rmKey = key; const v = Math.round(o.volume * 10), b = (w: 'power' | 'next' | 'prev' | 'up' | 'down', label: string, icon: string) => { const q = el('button', { class: w === 'power' && o.on ? 'main' : '', 'aria-label': label, title: label, onclick: () => this.onRadio(w), disabled: w !== 'power' && !o.on || w === 'up' && v >= 10 || w === 'down' && v <= 0 }); q.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg>`; return q; };
      const had = (document.activeElement as HTMLElement | null)?.getAttribute('aria-label'); this.rm.replaceChildren(b('power', t(o.on ? 's.turnOff' : 's.turnOn'), '<path d="M12 3v8"/><path d="M6.6 6.6a8 8 0 1 0 10.8 0"/>'), el('div', { class: 'now' }, el('b', {}, o.name), el('small', {}, o.sub)), b('prev', t('s.prev'), '<path d="M15 5l-7 7 7 7"/>'), b('next', t('s.next'), '<path d="M9 5l7 7-7 7"/>'), el('div', { class: 'vol' }, b('down', t('s.quieter'), '<path d="M5 12h14"/>'), el('div', { class: 'bars', role: 'img', 'aria-label': `${t('s.volume')} ${v * 10} %` }, ...Array.from({ length: 10 }, (_, i) => el('i', { class: i < v ? 'on' : '', style: `--n:${i}` }))), b('up', t('s.louder'), '<path d="M5 12h14M12 5v14"/>'))); if (had) for (const q of this.rm.querySelectorAll('button')) if (q.getAttribute('aria-label') === had) q.focus({ preventScroll: true });
    }
    this.rm.classList.remove('off'); const w = this.rm.offsetWidth / 2 + 10, h = this.rm.offsetHeight; this.rm.style.transform = `translate(${Math.round(Math.max(w, Math.min(innerWidth - w, o.x)))}px,${Math.round(Math.max(72 + h, Math.min(innerHeight - 20, o.y)))}px) translate(-50%,-100%)`;
  }
  /** Okret šake u zglobu: na računalu klizač, na dodir okrugli gumb za lijevi palac, da se šaka okreće i dok drugi prst vuče. Dok ga igrač ne dira, ruka prati potez. */
  onWrist: { hold: (d: number) => void; set: (v: number) => void; turn: (v: number) => void; auto: () => void } = { hold: () => {}, set: () => {}, turn: () => {}, auto: () => {} };
  private knobArm = el('i'); private knobOut = el('small'); private knob = this.makeKnob();
  private makeKnob() {
    const b = el('button', { class: 'knob', type: 'button', hidden: true }, this.knobArm, this.knobOut); let id = -1, x = 0, far = 0, t0 = 0;
    this.knobArm.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M5 14h38v7H5z"/><path d="M9 21v4M15 21v4M21 21v4M27 21v4M33 21v4M39 21v4" /><path d="M24 14V5" /></svg><svg class="sq" viewBox="0 0 48 48" aria-hidden="true"><path d="M10 10h28v28H10z" fill-opacity=".25"/><path d="M24 16v10M19 20l5-5 5 5" fill="none"/></svg>';
    b.addEventListener('pointerdown', e => { if (id >= 0 || e.button) return; e.preventDefault(); id = e.pointerId; x = e.clientX; far = 0; t0 = e.timeStamp; try { b.setPointerCapture(id); } catch { /* sintetički događaj */ } });
    b.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const d = e.clientX - x; if (far < 5 && Math.abs(d) < 5) return; far = 9; x = e.clientX; this.onWrist.turn(d * 0.9); });
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; if (e.type === 'pointerup' && !far && e.timeStamp - t0 < 450) this.onWrist.auto(); };
    b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end); b.addEventListener('contextmenu', e => e.preventDefault());
    b.addEventListener('click', e => { if (e.detail === 0) this.onWrist.auto(); }); /* tipkovnica i čitači ekrana */
    return b;
  }
  private wEl = el('div', { class: 'slider wrist', hidden: true }); private wIn = el('input', { type: 'range', min: WRIST[0], max: WRIST[1], step: 1 }); private wOut = el('output'); private wAuto = el('button', { class: 'auto', onclick: () => this.onWrist.auto() }); private wKey = ''; private wLang = '';
  wrist(o: { v: number; hand: boolean; knob: boolean; tile?: boolean } | null) {
    this.wEl.hidden = !o || o.knob; this.knob.hidden = !o?.knob; if (!o) return;
    if (o.knob) {
      const k = `${o.v} ${o.hand} ${!!o.tile} ${current()}`; if (k === this.wKey) return; this.wKey = k; this.knob.classList.toggle('tile', !!o.tile); this.knobArm.style.transform = `rotate(${o.tile ? -o.v : o.v}deg)`; this.knobOut.textContent = o.hand ? `${o.tile ? num(o.v, 1) : o.v}°` : t('btn.auto');
      this.knob.classList.toggle('on', o.hand); this.knob.setAttribute('aria-label', `${t(o.tile ? 'g.rot' : 'g.wrist')}: ${this.knobOut.textContent}`); return;
    }
    if (this.wLang !== current()) {
      this.wLang = current(); this.wKey = ''; this.wEl.replaceChildren(el('span', {}, t('g.wrist')), this.wIn, this.wOut, this.wAuto); this.wIn.setAttribute('aria-label', t('g.wrist')); this.turners(d => this.onWrist.hold(-d), this.wIn); this.wAuto.title = t('btn.autoTip');
      this.wIn.oninput = () => { this.wKey = ''; this.onWrist.set(+this.wIn.value); }; if (!this.wEl.parentElement) this.slider.before(this.wEl);
    }
    /* u načinu Auto broja nema i klizač miruje na sredini, da se ništa ne mijenja samo od sebe */
    const v = o.hand ? o.v : 0, key = `${v} ${o.hand}`; if (key === this.wKey) return; this.wKey = key; this.wIn.value = String(v); this.wOut.value = o.hand ? `${v}°` : '–'; this.wIn.style.setProperty('--p', String((v - WRIST[0]) / (WRIST[1] - WRIST[0]))); this.wEl.classList.toggle('free', !o.hand); this.wAuto.textContent = (o.hand ? '' : '✓ ') + t('btn.auto'); this.wAuto.classList.toggle('main', !o.hand); this.wAuto.setAttribute('aria-pressed', String(!o.hand));
  }
  showSlider(v: boolean) { this.slider.classList.toggle('gone', !v); }
  power(x: number, y: number, p: number) { this.powerEl.hidden = p <= 0.02; this.powerEl.style.cssText = `left:${x}px;top:${y}px;--p:${p};--c:${p > 0.82 ? '#d2371b' : '#e0a70e'}`; }
  sms(raw: string, from?: string) {
    if (this.callOn) { this.held = [raw, from]; return; }
    const [who, text] = from ? ['', raw] : raw.split('|'); const name = from ?? t(`sms.${who as 'inv' | 'wife' | 'stef' | 'mum' | 'nbr' | 'gran' | 'plumb' | 'shop' | 'miro' | 'rep' | 'dev' | 'pipe' | 'duck' | 'pm' | 'scrum' | 'ci' | 'qa' | 'lead' | 'boss'}`);
    const x = el('button', { class: 'x', 'aria-label': t('btn.close'), title: t('btn.close'), onclick: () => { clearTimeout(this.smsT); x.blur(); this.smsEl.classList.add('off'); } });
    x.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    this.smsEl.replaceChildren(x, el('b', {}, name), text); this.smsEl.classList.remove('off'); clearTimeout(this.smsT); this.smsT = window.setTimeout(() => this.smsEl.classList.add('off'), 3200 + text.length * 55);
  }
  get open() { return !!this.panel || !!this.coverEl || !!this.askEl; }
  /** Izbor o brojaču posjeta i radiju: `get` je undefined dok igrač ne odabere. */
  consent: { get: () => Consent | undefined; set: (v: Consent) => void } = { get: () => undefined, set: () => {} };
  private askEl: HTMLElement | null = null; private askDraw: (() => void) | null = null;
  private langs(set: (l: Lang) => void, name: string) { return el('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('s.lang') }, ...Object.entries(LANGS).map(([k, v]) => el('label', {}, el('input', { type: 'radio', name, checked: k === current(), onchange: () => set(k as Lang) }), el('span', { lang: k }, v.name)))); }
  /** Obavijest pri prvom otvaranju. Oba odgovora su jednako velika i jednako blizu, a igra čeka izbor. */
  ask(lang: (l: Lang) => void) {
    return new Promise<void>(ok => {
      this.title.inert = true; const pick = (v: Consent) => { this.title.inert = false; this.askEl?.remove(); this.askEl = this.askDraw = null; this.consent.set(v); ok(); };
      this.askDraw = () => { const e = el('div', { class: 'ask' }, el('section', { role: 'dialog', 'aria-modal': 'true', 'aria-label': t('ask.title') }, el('div', { class: 'head' }, el('h2', {}, t('ask.title')), this.langs(lang, 'asklang')), el('p', {}, t('ask.need')), el('p', {}, t('ask.more')), el('p', {}, t('ask.min')),
        el('div', { class: 'row' }, el('button', { class: 'main', onclick: () => pick('all') }, t('ask.all')), el('button', { class: 'main', onclick: () => pick('min') }, t('ask.only'))), el('p', { class: 'foot' }, t('ask.rules'), ' ', el('button', { class: 'link', onclick: () => this.rules() }, t('law.btn'))))); if (this.askEl) this.askEl.replaceWith(e); else this.root.append(e); this.askEl = e; };
      this.askDraw();
    });
  }
  /** Pravila igre, što se sprema i izbor koji se uvijek može promijeniti. */
  rules(back?: () => void) {
    this.show(() => {
      const now = this.consent.get(), pair = (q: string) => { const i = q.indexOf('|'); return [el('h4', {}, q.slice(0, i)), el('p', {}, q.slice(i + 1).replace('{mail}', MAIL))]; };
      return el('section', { class: 'panel help law', role: 'dialog', tabIndex: 0, 'aria-label': t('law.btn') }, el('h2', {}, t('law.btn')), el('h3', {}, t('law.rulesT')), el('ul', {}, ...list('law.rulesL').map(q => el('li', {}, q))),
        el('h3', {}, t('law.dataT')), ...list('law.dataL').flatMap(pair), !!now && el('h3', {}, t('law.choice')), !!now && el('p', {}, t('law.choiceT')), !!now && el('div', { class: 'chips', role: 'radiogroup', 'aria-label': t('law.choice') }, ...(['all', 'min'] as const).map(k => el('label', {}, el('input', { type: 'radio', name: 'law', checked: k === now, onchange: () => this.consent.set(k) }), el('span', {}, el('b', {}, t(k === 'all' ? 'ask.all' : 'ask.only')))))),
        el('p', { class: 'note' }, t('law.date')), el('div', { class: 'row stay' }, el('button', { class: 'main', onclick: () => { this.close(); back?.(); } }, t('btn.close'))));
    });
  }
  /** Prozor koji je otvorio igrač; prijelaz na idući korak posla ga ne smije zatvoriti. */
  pinned = false;
  close() { this.pinned = false; this.panel?.remove(); this.panel = null; this.rebuild = null; }
  /** Prijenos preko cijelog ekrana; igra za to vrijeme stoji. */
  private coverEl: HTMLElement | null = null; cover(e: HTMLElement | null) { this.coverEl?.remove(); this.coverEl = e; if (e) { this.root.append(e); e.querySelector<HTMLElement>('header button')?.focus({ preventScroll: true }); } } get covered() { return !!this.coverEl; }
  /** Oznaka na vrhu ekrana dok se igra. */
  corner(e: HTMLElement) { this.hud.append(e); }
  show(build: () => HTMLElement) {
    const go = () => { this.panel?.remove(); this.panel = build(); this.root.append(this.panel); }; this.rebuild = go; go();
    this.panel!.querySelector<HTMLElement>('button.main,input:not([type=radio])')?.focus({ preventScroll: true });
  }
  report(o: () => { title: string; rows: Row[]; quote: string; stars: number; bed?: (g: CanvasRenderingContext2D, n: number) => void; bedNote?: string; extra?: () => HTMLElement; btns: Btn[] }) {
    this.show(() => {
      const d = o(); let c: HTMLCanvasElement | null = null; if (d.bed) { c = el('canvas', { width: 132, height: 132 }); d.bed(c.getContext('2d')!, 132); }
      return el('section', { class: 'panel', role: 'dialog', 'aria-label': d.title }, el('h2', {}, d.title), el('dl', {}, ...d.rows.flatMap(r => [el('dt', {}, r.label), el('dd', { class: r.ok === undefined ? '' : r.ok ? 'ok' : 'bad' }, r.value)])),
        c && el('div', { class: 'bed' }, c, el('div', {}, el('b', {}, t('r.bed')), el('span', { class: 'key' }, el('i'), t('r.bedOn')), el('span', { class: 'key air' }, el('i'), t('r.bedAir')), !!d.bedNote && el('p', {}, d.bedNote))), el('p', { class: 'quote' }, d.quote), el('div', { class: 'stars', role: 'img', 'aria-label': t('r.stars', { n: d.stars }) }, '★'.repeat(d.stars) + '☆'.repeat(5 - d.stars)), d.extra?.() ?? null,
        el('div', { class: 'row' }, ...d.btns.map(b => el('button', { class: b.main ? 'main' : '', onclick: b.run }, ...two(b.label))), /* zapisnik na mobitelu prekrije gornji gumb za izlaz */ el('button', { class: 'quiet', onclick: () => this.onTop.quit() }, ...two(t('btn.quit')))));
    });
  }
  private job: JobInput = { roomW: 2400, roomD: 2200, tileW: 400, tileD: 400, joint: 3, edge: 8, thick: 9, bed: 4, reservePct: 10 };
  calculator() {
    this.show(() => {
      const out = el('div'); const mm = ['roomW', 'roomD', 'tileW', 'tileD', 'joint', 'edge', 'thick', 'reservePct'] as const;
      const upd = () => {
        try {
          const q = calculate(this.job), p = ` ${t('q.pcs')}`, R: [string, string][] = [[t('q.area'), `${num(q.areaMm2 / 1e6, 2)} m²`], [t('q.full'), q.full + p], [t('q.cut'), q.cutPieces + p],
            [t('q.edges'), [q.cutW && `${q.cutW} mm`, q.cutD && `${q.cutD} mm`].filter(Boolean).join(' / ') || '0'], [t('q.need'), q.tiles + p], [t('q.buy'), q.buy + p], [t('q.waste'), `${num(q.wasteMm2 / 1e6, 2)} m²`], [t('q.adh'), `${num(q.adhesiveKg, 1)} kg`], [t('q.grout'), `${num(q.groutKg, 2)} kg`]];
          out.replaceChildren(el('dl', {}, ...R.flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)])), isSliver(q.cutW) || isSliver(q.cutD) ? el('p', { class: 'warn' }, t('q.sliver')) : '', el('p', { class: 'note' }, t('q.note')));
        } catch { out.replaceChildren(el('p', { class: 'warn' }, t('q.bad'))); }
      };
      const fields = el('div', { class: 'fields' }, ...mm.map(k => el('label', {}, t(`q.${k}`), el('span', {}, el('input', { type: 'number', inputMode: 'numeric', min: 0, step: 1, value: String(this.job[k]), oninput: (e: Event) => { const v = (e.target as HTMLInputElement).value; this.job[k] = v === '' ? NaN : Number(v); upd(); } }), k === 'reservePct' ? '%' : 'mm'))));
      upd(); return el('section', { class: 'panel', role: 'dialog', 'aria-label': t('q.title') }, el('h2', {}, t('q.title')), fields, out, el('div', { class: 'row' }, el('button', { class: 'main', onclick: () => this.close() }, t('btn.close'))));
    });
  }
  /** Nova igra počinje pitanjem tko radi posao. */
  modes(pick: (m: Mode) => void) {
    this.show(() => el('section', { class: 'panel modes', role: 'dialog', 'aria-label': t('mode.title') }, el('h2', {}, t('mode.title')),
      el('div', { class: 'cols' }, ...(['pro', 'it'] as const).map(m => el('button', { class: `mode ${m}`, onclick: () => { this.close(); pick(m); } }, el('b', {}, t(`mode.${m}`)), el('span', {}, t(`mode.${m}Tag`)), el('ul', {}, ...list(`mode.${m}L`).map(q => el('li', {}, q)))))),
      el('div', { class: 'row' }, el('button', { onclick: () => this.close() }, t('btn.modeBack')))));
  }
  /** Koliko pločica prije fugiranja: gotovi izbori ili klizač. */
  howMany(most: number, start: number, pick: (n: number) => void, back: () => void) {
    let v = Math.min(most, Math.max(1, start));
    this.show(() => {
      const out = el('output', { class: 'big' }), what = el('p', { class: 'note' }), inp = el('input', { type: 'range', min: 1, max: most, step: 1, value: String(v), 'aria-label': t('n.title') }), go = el('button', { class: 'main', onclick: () => { this.close(); pick(v); } }, t('n.go'));
      const picks = ([[1, 'n.one'], [4, 'n.row'], [10, 'n.two'], [most, 'n.all']] as const).map(([n, k]) => ({ n, b: el('button', { onclick: () => set(n) }, el('b', {}, String(n)), el('span', {}, t(k))) }));
      const set = (n: number) => { v = Math.min(most, Math.max(1, n)); inp.value = String(v); out.value = String(v); what.textContent = t(v === most ? 'n.isAll' : v > 9 ? 'n.isLong' : v > 1 ? 'n.isMid' : 'n.isOne'); for (const p of picks) p.b.setAttribute('aria-pressed', String(p.n === v)); };
      inp.addEventListener('input', () => set(+inp.value)); set(v);
      return el('section', { class: 'panel many', role: 'dialog', 'aria-label': t('n.title') }, el('h2', {}, t('n.title')), el('p', { class: 'note' }, t('n.text')), el('div', { class: 'picks' }, ...picks.map(p => p.b)),
        el('div', { class: 'slider' }, el('button', { 'aria-label': t('n.less'), onclick: () => set(v - 1) }, '−'), inp, el('button', { 'aria-label': t('n.more'), onclick: () => set(v + 1) }, '+'), out), what, el('div', { class: 'row' }, go, el('button', { onclick: () => { this.close(); back(); } }, t('btn.modeBack'))));
    });
  }
  /** Upute: koraci posla, kontrole i savjeti. Na mobitelu su prve kontrole za prste. */
  help() {
    this.show(() => {
      const two = (q: string): [string, string] => { const i = q.indexOf('|'); return [q.slice(0, i), q.slice(i + 1)]; };
      const keys = (title: 'h.mouse' | 'h.touch', k: 'h.mouseL' | 'h.touchL') => el('div', {}, el('h4', {}, t(title)), el('dl', { class: 'keys' }, ...list(k).map(two).flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)])));
      const mouse = keys('h.mouse', 'h.mouseL'), touch = keys('h.touch', 'h.touchL'), coarse = matchMedia('(pointer: coarse)').matches;
      return el('section', { class: 'panel help', role: 'dialog', tabIndex: 0, 'aria-label': t('btn.help') }, el('h2', {}, t('btn.help')), el('p', { class: 'goal' }, t('h.goal')),
        el('h3', {}, t('h.short')), el('ol', { class: 'quick' }, ...list('h.shortL').map(q => el('li', {}, el('b', {}, q)))), el('p', { class: 'goal' }, t('h.shortP')),
        el('h3', {}, t('h.steps')), el('p', { class: 'goal' }, t('h.more')), el('ol', { class: 'steps' }, ...list('h.stepL').map(two).map(([a, b]) => el('li', {}, el('details', {}, el('summary', {}, a), el('p', {}, b))))),
        el('h3', {}, t('h.modes')), el('p', { class: 'goal' }, t('h.modesP')), el('div', { class: 'cols' }, ...(['pro', 'it'] as const).map(m => el('div', { class: 'how' }, el('b', {}, t(`mode.${m}`)), el('p', {}, t(`mode.${m}Tag`)), el('h4', {}, t('h.rules')), el('ul', {}, ...list(`h.${m}L`).map(q => el('li', {}, q))), el('h4', {}, t('h.score')), el('p', {}, t(`h.${m}S`))))),
        el('h3', {}, t('h.controls')), el('div', { class: 'cols' }, ...(coarse ? [touch, mouse] : [mouse, touch])),
        el('h3', {}, t('h.tips')), el('ul', {}, ...list('h.tipL').map(q => el('li', {}, q))),
        el('div', { class: 'row stay' }, el('button', { class: 'main', onclick: () => this.close() }, t('btn.close'))));
    });
  }
  /** Izlaz na početni ekran, s izgovorom za investitora. */
  quit(story: string, notes: string[], go: () => void) {
    this.show(() => el('section', { class: 'panel quit', role: 'dialog', 'aria-label': t('quit.title') }, el('h2', {}, t('quit.title')), el('p', { class: 'story' }, story), ...notes.map(n => el('p', { class: 'note' }, n)),
      el('div', { class: 'row' }, el('button', { class: 'main', onclick: () => { this.close(); go(); } }, t('btn.quitGo')), el('button', { onclick: () => this.close() }, t('btn.quitStay'))))); this.pinned = true;
  }
  settings(s: Settings, canSave: boolean, changed: () => void, reset: () => void, restart: (() => void) | null, quit: (() => void) | null) {
    this.show(() => {
      const chk = (k: 'sound' | 'radio' | 'assist' | 'pad' | 'grab') => el('label', { class: 'opt' }, t(`s.${k}`), el('input', { type: 'checkbox', role: 'switch', class: 'switch', checked: s[k], onchange: (e: Event) => { s[k] = (e.target as HTMLInputElement).checked; changed(); } }));
      let again = false; const nb = restart && el('button', { onclick: () => { if (again) { this.close(); restart(); } else { again = true; nb!.textContent = t('btn.newSure'); } } }, t('btn.newGame'));
      let sure = false; const rb = el('button', { onclick: () => { if (sure) { this.close(); reset(); } else { sure = true; rb.textContent = t('s.sure'); } } }, t('s.reset'));
      return el('section', { class: 'panel', role: 'dialog', 'aria-label': t('s.title') }, el('h2', {}, t('s.title')), !!quit && el('div', { class: 'row two2' }, el('button', { onclick: quit }, el('span', { class: 'long' }, ...two(t('btn.quit')))), el('button', { onclick: () => this.onTop.calc() }, t('btn.calc'))), el('div', { class: 'row two2' }, el('button', { onclick: () => this.help() }, t('btn.help')), el('button', { onclick: () => this.rules() }, t('law.btn'))), !!this.people && el('div', { class: 'row two2' }, el('button', { onclick: () => this.people?.board() }, this.people.label()), el('button', { onclick: () => this.people?.master() }, t('net.master'))), !!quit && !!this.people?.airLabel() && el('div', { class: 'row two2' }, el('button', { onclick: () => this.people?.air() }, this.people.airLabel())),
        el('div', { class: 'opt' }, el('span', {}, t('s.lang')), this.langs(l => { s.lang = l; setLang(l); changed(); }, 'lang')),
        chk('sound'), chk('radio'), el('div', { class: 'chips', role: 'radiogroup', 'aria-label': t('s.station') }, ...ORDER.map(k => el('label', {}, el('input', { type: 'radio', name: 'stn', checked: k === s.station, onchange: () => { s.station = k; s.radio = true; changed(); } }), el('span', {}, el('b', {}, STATIONS[k].name || t('w.radio')), el('small', {}, STATIONS[k].place || t('s.offline')))))), el('p', { class: 'note' }, t('s.live')), chk('assist'), chk('pad'), chk('grab'), el('p', { class: 'note' }, t(matchMedia('(pointer: coarse)').matches ? 's.moveTouch' : 's.move')), el('p', { class: 'note' }, t(canSave ? 's.saved' : 's.nosave')), el('div', { class: 'row' }, el('button', { class: 'main', onclick: () => this.close() }, t('btn.close')), nb, rb));
    }); this.pinned = true;
  }
}
