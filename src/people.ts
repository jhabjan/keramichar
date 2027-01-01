// Ekrani za ljude: moj majstor, ljestvica s tjednim natjecanjem, popis igara uživo, profil, gledanje i izazov prijatelju.
import { Cast, Watch, canCast, canWatch } from './cast.ts';
import { current, num, onLang, t } from './i18n/index.ts';
import { NetError, Online } from './online.ts';
import type { Placed } from './online.ts';
import { STATIONS } from './stations.ts';
import type { Station } from './stations.ts';
import { NAME, SAY, cleanName, points } from '../server/shared.ts';
import type { Job, Live, Profile, Row, Task } from '../server/shared.ts';
import { el } from './ui.ts';
import type { UI } from './ui.ts';

type Tab = 'week' | 'all' | 'live';
export interface Hooks { /** započni posao s toliko pločica */ play: (tiles: number, extra: { week?: string; rival?: { code: string; name: string; points: number } }) => void; ding: () => void; calm: () => void; /** pusti radio majstora kojeg gledaš; null vraća tvoj */ hear: (o: { radio: Station | ''; volume: number } | null) => void; /** smije li zvuk krenuti sam */ mayHear: () => boolean; /** igra li netko upravo ovdje */ playing: () => boolean }
const time = (s: number) => s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(Math.floor(s) % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
const left = (ms: number) => { const h = Math.floor(ms / 36e5), d = Math.floor(h / 24); return d > 1 ? t('net.days', { n: d }) : d === 1 ? t('net.day') : h ? t('net.hours', { n: h }) : t('net.lessHour'); };
const known = new Set(['spread', 'place', 'bed', 'knock', 'grout', 'wash', 'done']), doing = (s: string) => t(`ph.${(known.has(s) ? s : 'other') as 'spread'}`);

export class People {
  readonly cast: Cast; private ui: UI; private net: Online; private go: Hooks; private tab: Tab = 'week'; private badge = el('button', { class: 'onair', type: 'button', hidden: true, onclick: () => this.air() }); private sent = new Map<string, Placed>();
  constructor(ui: UI, net: Online, src: HTMLCanvasElement, go: Hooks) {
    this.ui = ui; this.net = net; this.go = go; this.cast = new Cast(net, src); ui.corner(this.badge);
    const mark = () => { const C = this.cast; this.badge.hidden = !C.on; /* uključuje se u postavkama, a dok traje stalno se vidi */ this.badge.classList.toggle('live', C.ready); this.badge.replaceChildren(el('i'), C.on && !C.ready ? t('cast.join') : C.on ? t('cast.badge', { n: C.viewers || '' }).trim() : ''); };
    this.cast.onChange = () => { mark(); this.redrawCast?.(); }; net.on(mark); onLang(() => { mark(); this.drawNow(); });
    // početna stranica pita tko igra, a igra se javi da netko igra
    let asked = -1e9, beat = -1e9; const tick = () => { const ms = performance.now(); if (!net.up) return; if (go.playing()) { asked = -1e9; if (ms - beat > 45_000) { beat = ms; void net.pulse().catch(() => {}); } } else if (ui.titled && !document.hidden && !ui.covered && ms - asked > 7_500) { asked = ms; void this.look(); } }; setInterval(tick, 2000); net.on(tick);
    this.cast.onSay = (name, text) => { ui.sms(text, t('cast.watches', { n: name })); go.ding(); }; this.cast.onStop = why => { ui.sms(t(`cast.end.${(['full', 'other', 'video', 'who'].includes(why) ? why : 'net') as 'net'}`), t('cast.title')); };
  }
  private rows: Live[] = []; private busy = 0; private drawn = '';
  /** Tko igra uživo i koliko ih ukupno igra, za početnu stranicu. */
  private async look() { try { const r = await this.net.lives(); this.rows = r.rows.filter(q => q.id !== this.net.id); this.busy = Math.max(r.playing ?? 0, r.rows.length); if (this.net.hello) this.net.hello.live = r.rows.length; this.ui.boardLabel(); this.drawNow(); } catch { /* server je na gablecu: ostaje što je bilo */ } }
  private drawNow() {
    const key = JSON.stringify([current(), this.busy, this.rows.map(r => [r.id, r.name, r.tiles, r.of, r.viewers])]); if (!this.net.up || key === this.drawn) return; this.drawn = key; const R = this.rows, n = this.ui.now; n.hidden = false; n.classList.toggle('none', !R.length);
    n.replaceChildren(el('b', { class: 'busy' }, t(this.busy ? 'net.busy' : 'net.idle', { n: num(this.busy, 0) })), ...R.slice(0, 3).map(r => this.liveRow(r)), R.length > 3 ? el('button', { class: 'link', onclick: () => this.board('live') }, t('net.more', { n: R.length })) : R.length ? '' : el('small', {}, t('net.nowNo')));
  }
  private redrawCast: (() => void) | null = null;
  /** Igra s tipkovnice ne smije čuti slova koja se upisuju u polje. */
  private panel(cls: string, title: string, ...kids: (Node | string | null | false)[]) { const p = el('section', { class: `panel people ${cls}`, role: 'dialog', 'aria-label': title }, el('h2', {}, title), ...kids); for (const k of ['keydown', 'keyup']) p.addEventListener(k, e => { if ((e as KeyboardEvent).key !== 'Escape' && (e.target as HTMLElement).matches('input,textarea')) e.stopPropagation(); }); return p; }
  private closer(label = t('net.close'), run = () => this.ui.close()) { return el('button', { onclick: run }, label); }
  private async copy(b: HTMLButtonElement, text: string) { const was = b.textContent; let ok = true; try { await navigator.clipboard.writeText(text); } catch { const a = el('textarea', { value: text }); b.after(a); a.select(); ok = document.execCommand('copy'); a.remove(); } if (ok) { b.textContent = t('me.copied'); setTimeout(() => { b.textContent = was; }, 1600); } }
  private async share(b: HTMLButtonElement, text: string, url: string) { if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ text, url }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } } await this.copy(b, text ? `${text} ${url}` : url); }
  private who(r: { name: string; guest?: boolean; gold?: boolean; live?: boolean }) { return el('span', { class: 'who' }, el('b', {}, r.name), !!r.gold && el('i', { class: 'gold', title: t('net.goldTip'), role: 'img', 'aria-label': t('net.goldTip') }), !!r.live && el('i', { class: 'dot', title: t('net.live') }), !!r.guest && el('small', {}, t('net.guest'))); }
  private err = (e: unknown) => el('p', { class: 'note' }, t(e instanceof NetError && e.why === 'none' ? 'pr.none' : 'net.err'));

  /** Tjedni zadatak, ljestvice i popis igara koje se upravo igraju. */
  board(tab = this.tab) {
    this.ui.show(() => {
      const list = el('div', { class: 'list', role: 'list' }), foot = el('p', { class: 'note' }), H = this.net.hello, task = H ? this.task(H.task, H.ends - Date.now()) : null;
      const pick = async (w: Tab) => {
        this.tab = w; list.replaceChildren(el('p', { class: 'note' }, t('net.wait'))); foot.textContent = '';
        try {
          if (w === 'live') { const { rows } = await this.net.lives(); if (this.tab !== w) return; list.replaceChildren(...(rows.length ? rows.map(r => this.liveRow(r)) : [el('p', { class: 'note' }, t('net.noLive'))])); return; }
          const b = await this.net.top(w); if (this.tab !== w) return; list.replaceChildren(...(b.rows.length ? b.rows.map((r, i) => this.row(r, i + 1)) : [el('p', { class: 'note' }, t('net.none'))])); foot.textContent = b.me ? t('net.you', { r: b.me.rank, n: b.total, p: num(b.me.points, 0) }) : b.rows.length ? t('net.youNo') : '';
        } catch (e) { if (this.tab === w) list.replaceChildren(this.err(e)); }
      };
      const tabs = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('net.board') }, ...(['week', 'all', 'live'] as const).map(k => el('label', {}, el('input', { type: 'radio', name: 'top', checked: k === tab, onchange: () => void pick(k) }), el('span', {}, t(`net.${k}`))))); void pick(tab);
      return this.panel('board', t('net.board'), task, tabs, list, foot, el('div', { class: 'row' }, this.closer(), el('button', { onclick: () => this.master() }, t('net.master'))));
    });
  }
  private task(k: Task, ms: number) { return el('div', { class: 'task' }, el('small', {}, t('net.taskOf')), el('b', {}, t(`task.${k.id}`)), el('p', {}, t(`task.${k.id}T`)), el('button', { class: 'main', onclick: () => { this.ui.close(); this.go.play(k.tiles, { week: this.net.hello!.week }); } }, t('net.play')), el('small', {}, t('net.ends', { d: left(ms) }))); }
  private row(r: Row, n: number) { return el('button', { class: `line${r.id === this.net.id ? ' mine' : ''}`, role: 'listitem', onclick: () => this.profile(r.id) }, el('span', { class: 'n' }, `${n}.`), this.who(r), el('span', { class: 'more' }, `${t('net.tiles', { n: r.tiles })}  ${time(r.secs)}`), el('b', { class: 'p' }, num(r.points, 0))); }
  private liveRow(r: Live) { return el('button', { class: 'line', role: 'listitem', onclick: () => this.watch(r.id) }, el('i', { class: 'dot' }), el('span', { class: 'who col' }, el('b', {}, r.name), el('small', {}, t('net.playing', { n: r.tiles, m: r.of, v: r.viewers }))), el('b', { class: 'p' }, t('net.watch'))); }

  profile(id: string, link: string | null = null) {
    this.ui.show(() => {
      const box = el('div', {}, el('p', { class: 'note' }, t('net.wait'))), p = this.panel('prof', '…', box, el('div', { class: 'row' }, this.closer(t('net.back'), () => this.net.up ? this.board() : this.ui.close())));
      void this.net.player(id).then(q => { p.querySelector('h2')!.replaceChildren(this.who(q)); box.replaceChildren(...this.facts(q, link)); }, e => { p.querySelector('h2')!.textContent = t('net.board'); box.replaceChildren(this.err(e)); }); return p;
    });
  }
  private facts(q: Profile, link: string | null) {
    const row = (k: string, v: string) => [el('dt', {}, k), el('dd', {}, v)], date = (at: number) => new Intl.DateTimeFormat(current() === 'hr' ? 'hr-HR' : 'en-GB', { dateStyle: 'medium' }).format(at), cp = el('button', { class: 'id', title: t('me.copy'), onclick: () => void this.copy(cp, q.id) }, q.id) as HTMLButtonElement;
    const rp = el('button', { class: 'quiet', onclick: () => { void this.net.report(q.id).catch(() => {}); rp.textContent = t('pr.reported'); (rp as HTMLButtonElement).disabled = true; } }, t('pr.report'));
    return [cp, (q.live || link) && el('button', { class: 'main wide', onclick: () => this.watch(q.id, link) }, t('net.watch')), el('dl', {}, ...row(t('pr.rank'), q.rank ? `${q.rank}.` : '–'), ...row(t('pr.best'), q.best ? t('net.pts', { p: num(q.best.points, 0) }) : '–'), ...row(t('pr.sum'), num(q.sum, 0)), ...row(t('pr.tiles'), num(q.tiles, 0)), ...row(t('pr.jobs'), num(q.jobs, 0)), ...row(t('pr.since'), date(q.since))),
      q.last.length > 0 && el('h3', {}, t('pr.last')), ...q.last.map(j => el('div', { class: 'line' }, el('span', { class: 'who' }, t('pr.job', { n: j.tiles, t: time(j.secs) })), el('span', { class: 'more' }, '★'.repeat(j.stars)), el('b', { class: 'p' }, num(j.points, 0)))), q.id !== this.net.id && rp].filter(n => !!n) as HTMLElement[];
  }

  // ---- moj majstor ----
  master(note = '') {
    this.ui.show(() => {
      const N = this.net, say = el('p', { class: 'note', role: 'status' }, note), inp = el('input', { type: 'text', maxLength: NAME, value: N.name, placeholder: t('me.name'), 'aria-label': t('me.name'), autocomplete: 'nickname', spellcheck: false });
      const save = async () => { const n = cleanName(inp.value); if (!n) { say.textContent = t('me.badName'); return; } say.textContent = t('net.wait'); try { await N.setName(n); this.master(t('me.saved')); } catch (e) { say.textContent = t(e instanceof NetError && e.why === 'name' ? 'me.badName' : 'net.err'); } };
      const cast = el('div'); this.redrawCast = () => { if (cast.isConnected || !cast.childNodes.length) cast.replaceChildren(...this.castBox()); }; this.redrawCast(); inp.addEventListener('keydown', e => { if (e.key === 'Enter') void save(); });
      const cp = el('button', { onclick: () => void this.copy(cp, N.id) }, t('me.copy')) as HTMLButtonElement, sh = el('button', { onclick: () => void this.share(sh, '', Online.url(`majstor=${N.id}`)) }, t('me.share')) as HTMLButtonElement;
      let sure = false; const del = el('button', { class: 'quiet', onclick: async () => { if (!sure) { sure = true; del.textContent = t('me.deleteSure'); return; } this.cast.stop(); try { await N.forget(); this.master(); } catch { say.textContent = t('net.err'); } } }, t('me.delete'));
      return this.panel('me', t('net.master'), el('div', { class: 'field' }, inp, el('button', { class: N.name ? '' : 'main', onclick: () => void save() }, t('me.save'))), say, !N.name && el('p', { class: 'note' }, t('me.hint')),
        !!N.name && el('div', { class: 'card' }, el('small', {}, t('me.public')), el('code', {}, N.id), el('div', { class: 'row' }, cp, sh, el('button', { onclick: () => this.profile(N.id) }, t('me.profile'))), el('p', { class: 'note' }, t('me.publicT'))),
        !!N.name && (N.guest ? el('div', { class: 'card' }, el('p', { class: 'note' }, t('me.guestT')), el('button', { class: 'main', onclick: () => this.secret(true) }, t('me.make'))) : el('button', { class: 'wide', onclick: () => this.secret(false) }, t('me.show'))),
        el('button', { class: 'wide', onclick: () => this.enter() }, t('me.have')), el('h3', {}, t('cast.title')), cast, el('p', { class: 'note' }, t('me.priv')), el('button', { class: 'wide', onclick: () => this.ui.rules(() => this.master()) }, t('law.btn')), el('div', { class: 'row' }, this.closer(), !!N.name && del));
    });
  }
  /** Tko smije gledati i jedan veliki gumb za uključivanje i isključivanje. */
  private castBox(air = false): HTMLElement[] {
    const C = this.cast, N = this.net; if (!canCast()) return [el('p', { class: 'note' }, t('cast.no'))];
    if (!N.name) { if (!air) return [el('p', { class: 'note' }, t('cast.named'))]; // gost usred igre: ime i odmah uživo
      const inp = el('input', { type: 'text', maxLength: NAME, placeholder: t('me.name'), 'aria-label': t('me.name'), autocomplete: 'nickname', spellcheck: false }), say = el('p', { class: 'note', role: 'status' }, t('cast.guest'));
      const go = async () => { const n = cleanName(inp.value); if (!n) { say.textContent = t('me.badName'); return; } say.textContent = t('net.wait'); try { await N.setName(n, true); C.start(); this.redrawCast?.(); } catch (e) { say.textContent = t(e instanceof NetError && e.why === 'name' ? 'me.badName' : 'net.err'); } };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') void go(); }); return [el('div', { class: 'field' }, inp, el('button', { class: 'main', onclick: () => void go() }, t('cast.go'))), say, el('p', { class: 'note' }, t('cast.allT')), el('p', { class: 'note' }, t('me.priv'))]; }
    const url = Online.url(`majstor=${N.id}${C.all ? '' : `&kljuc=${N.link}`}`), cp = el('button', { onclick: () => void this.share(cp, '', url) }, t('cast.copy')) as HTMLButtonElement;
    return [el('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('cast.who') }, ...(['all', 'link'] as const).map(k => el('label', {}, el('input', { type: 'radio', name: 'cast', checked: C.all === (k === 'all'), onchange: () => { C.all = k === 'all'; C.set(); } }), el('span', {}, t(`cast.${k}`))))), el('p', { class: 'note' }, t(C.all ? 'cast.allT' : 'cast.linkT')),
      el('button', { class: C.on ? 'wide' : 'main wide', onclick: () => { if (C.on) C.stop(); else C.start(); } }, t(C.on ? 'cast.stop' : 'cast.go')), ...(C.on ? [cp, el('label', { class: 'opt' }, t('cast.say'), el('input', { type: 'checkbox', role: 'switch', class: 'switch', checked: C.say, onchange: (e: Event) => { C.say = (e.target as HTMLInputElement).checked; C.set(); } })), ...C.recent.map(q => el('button', { class: 'quiet', onclick: () => C.block(q.id) }, t('cast.block', { n: q.name })))] : []), el('p', { class: 'note' }, t(C.on ? 'cast.play' : 'cast.offT'))];
  }
  /** Natpis gumba u postavkama; prazan kad se odavde ne može uživo. */
  airLabel() { return this.cast.on ? t('cast.title') : this.net.up && canCast() ? t('cast.go') : ''; }
  /** Mali ekran usred igre: pusti uživo ili prekini. */
  air() { this.ui.show(() => { const box = el('div'); this.redrawCast = () => { if (box.isConnected || !box.childNodes.length) box.replaceChildren(...this.castBox(true)); }; this.redrawCast(); return this.panel('me', t('cast.title'), box, el('div', { class: 'row' }, this.closer())); }); }
  /** Privatni ID: prvi put uz potvrdu da je spremljen, poslije samo za pogledati. */
  private secret(first: boolean) {
    this.ui.show(() => {
      const code = el('code', { class: 'secret' }, '…'), N = this.net; let s = ''; void N.secret().then(v => { s = v; code.textContent = v; });
      const cp = el('button', { onclick: () => void this.copy(cp, s) }, t('me.copy')) as HTMLButtonElement, file = () => { const u = URL.createObjectURL(new Blob(['\ufeff', t('me.fileT', { n: N.name, p: N.id, s })], { type: 'text/plain;charset=utf-8' })), a = el('a', { href: u, download: `keramichar-${N.id}-tajno.txt` }); a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
      return this.panel('me', t('me.private'), el('p', {}, t('me.secretT')), code, el('p', { class: 'warn' }, t('me.secretNo')), el('div', { class: 'row' }, cp, el('button', { onclick: file }, t('me.file'))),
        el('div', { class: 'row' }, first ? el('button', { class: 'main', onclick: () => void N.claim().then(() => this.master(), () => this.master(t('net.err'))) }, t('me.done')) : this.closer(t('net.back'), () => this.master()), first && this.closer(t('net.back'), () => this.master())));
    });
  }
  private enter() {
    this.ui.show(() => {
      const inp = el('textarea', { rows: 4, placeholder: 'TAJNO-…', 'aria-label': t('me.paste'), spellcheck: false, autocomplete: 'off' }), say = el('p', { class: 'note', role: 'status' }, this.net.name ? t('me.replace') : '');
      const ok = async () => { say.textContent = t('net.wait'); try { if (!await this.net.restore(inp.value)) { say.textContent = t('me.badSecret'); return; } this.cast.stop(); this.master(this.net.name ? t('me.welcome', { n: this.net.name }) : ''); } catch { say.textContent = t('net.err'); } };
      return this.panel('me', t('me.paste'), inp, say, el('div', { class: 'row' }, el('button', { class: 'main', onclick: () => void ok() }, t('me.enter')), this.closer(t('net.back'), () => this.master())));
    });
  }

  // ---- gledanje ----
  watch(id: string, link: string | null = null) {
    if (!canWatch()) { this.ui.show(() => this.panel('me', t('net.live'), el('p', {}, t('w.novideo')), el('div', { class: 'row' }, this.closer()))); return; }
    this.ui.close(); this.go.calm(); let snd = this.go.mayHear() && navigator.userActivation?.hasBeenActive !== false; const W = new Watch(this.net, id, link), name = el('b'), state = el('span'), wait = el('p', { class: 'wait' }, t('w.load')), inp = el('input', { type: 'text', maxLength: SAY, placeholder: t('w.say'), 'aria-label': t('w.say'), autocomplete: 'off' }), said = el('small', { role: 'status' });
    const form = el('form', { onsubmit: (e: Event) => { e.preventDefault(); if (inp.value.trim()) W.say(inp.value); } }, inp, el('button', { type: 'submit' }, t('w.send')), said), tick = window.setInterval(() => { if (!W.seenAt) return; const off = performance.now() - W.seenAt > 4000; wait.hidden = !off; if (off) wait.textContent = t('w.pause'); }, 500);
    /** Radio svira isto što i majstoru, a gledatelj ga može utišati. Preglednik traži barem jedan klik prije zvuka. */
    const ear = el('button', { type: 'button', class: 'ear', onclick: () => { snd = !snd; tune(); } }), tune = () => { const r = W.scene?.radio ?? '', st = r && Object.hasOwn(STATIONS, r) ? r as Station : ''; this.go.hear(snd && W.scene ? { radio: st, volume: W.scene.vol ?? 0.6 } : null); ear.textContent = !snd ? t('w.soundOn') : st ? t('w.sound', { s: STATIONS[st].name || t('w.radio') }) : t('w.radioOff'); ear.setAttribute('aria-pressed', String(snd)); };
    const quit = (why?: string) => { clearInterval(tick); this.go.hear(null); W.stop(); this.ui.cover(null); if (why) this.ui.show(() => this.panel('me', t('net.live'), el('p', {}, t(`w.${why === 'video' ? 'novideo' : why}` as 'w.net')), el('div', { class: 'row' }, this.closer(t('net.board'), () => this.board('live')), this.closer()))); };
    const draw = () => { name.textContent = W.name; state.textContent = W.scene ? `${t('w.on', { n: W.scene.n, m: W.scene.of })}, ${doing(W.scene.say)}.  ${t('w.count', { n: W.viewers })}` : ''; inp.disabled = !W.can || !W.named; inp.placeholder = t(!W.can ? 'w.mute' : !W.named ? 'w.name' : 'w.say'); tune(); };
    W.onChange = draw; W.onEnd = why => quit(why); W.onSaid = why => { if (!why) inp.value = ''; said.textContent = t(`w.${!why ? 'sent' : why === 'fast' || why === 'text' || why === 'name' || why === 'block' ? why : 'mute'}` as 'w.sent'); setTimeout(() => { said.textContent = ''; }, 3500); };
    const root = el('section', { class: 'watch', role: 'dialog', 'aria-label': t('net.live') }, W.canvas, wait, el('header', {}, el('i', { class: 'dot' }), name, state, ear, el('button', { onclick: () => quit() }, t('net.close'))), form); for (const k of ['keydown', 'keyup']) root.addEventListener(k, e => { e.stopPropagation(); if (k === 'keydown' && (e as KeyboardEvent).key === 'Escape') quit(); }); root.addEventListener('click', e => { if (!snd && this.go.mayHear() && !ear.dataset.hand && e.target !== ear) { snd = true; tune(); } }); ear.addEventListener('click', () => { ear.dataset.hand = '1'; }); tune(); this.ui.cover(root);
  }

  // ---- kraj posla i izazov ----
  /** Dodatak izvještaju o gotovom poslu: bodovi, upis na ljestvicu, izazov. */
  result(uid: string, job: Job, rival?: { code: string; name: string; points: number }) {
    const mine = points(job), box = el('div', { class: 'card end' }), head = () => el('p', { class: 'score' }, el('small', {}, t('end.points')), el('b', {}, num(mine, 0)));
    const versus = () => rival && el('p', {}, t(mine > rival.points ? 'end.win' : 'end.lose', { n: rival.name, a: num(mine, 0), b: num(rival.points, 0) }));
    const done = (r: Placed) => { const dare = el('button', { onclick: () => void this.share(dare, t('dare.msg', { t: job.tiles.length, s: time(job.secs), p: num(r.points, 0) }), Online.url(`izazov=${r.code}`)) }, t('end.dare')) as HTMLButtonElement;
      this.fill(box, head(), versus(), el('p', {}, t('end.sent', { r: r.all?.rank ?? '–' })), job.week && el('p', {}, r.week && r.now ? t('end.week', { r: r.now.rank }) : t('end.noWeek')), this.net.guest && el('p', { class: 'note' }, t('end.keep')), el('div', { class: 'row' }, dare, el('button', { onclick: () => this.net.guest ? this.secret(true) : this.board(r.week ? 'week' : 'all') }, t(this.net.guest ? 'me.make' : 'net.board')))); };
    const send = async () => { this.fill(box, head(), versus(), el('p', { class: 'note' }, t('net.wait'))); try { const r = await this.net.send(uid, job); this.sent.set(uid, r); done(r); } catch (e) { this.fill(box, head(), versus(), el('p', { class: 'note' }, t(e instanceof NetError && e.why !== 'net' && e.why !== 'slow' && e.why !== 'oops' ? 'end.bad' : 'end.later'))); } };
    const was = this.sent.get(uid); if (was) done(was); else if (!this.net.up) this.fill(box, head(), versus()); else if (this.net.name) void send(); else {
      const inp = el('input', { type: 'text', maxLength: NAME, placeholder: t('me.name'), 'aria-label': t('me.name'), autocomplete: 'nickname', spellcheck: false }), say = el('p', { class: 'note', role: 'status' }, t('me.hint'));
      const put = async () => { const n = cleanName(inp.value); if (!n) { say.textContent = t('me.badName'); return; } try { await this.net.setName(n, true); await send(); } catch (e) { say.textContent = t(e instanceof NetError && e.why === 'name' ? 'me.badName' : 'net.err'); } };
      for (const k of ['keydown', 'keyup']) inp.addEventListener(k, e => { e.stopPropagation(); if (k === 'keydown' && (e as KeyboardEvent).key === 'Enter') void put(); }); this.fill(box, head(), versus(), el('div', { class: 'field' }, inp, el('button', { onclick: () => void put() }, t('end.put'))), say);
    }
    return box;
  }
  private fill(box: HTMLElement, ...kids: (Node | null | false | undefined | '')[]) { box.replaceChildren(...kids.filter((k): k is Node => !!k)); }

  /** Netko je došao preko linka: #majstor=KM-…, #majstor=KM-…&kljuc=… ili #izazov=… */
  arrive() {
    const q = new URLSearchParams(location.hash.slice(1)), id = q.get('majstor'), code = q.get('izazov'); if (!id && !code || !this.net.up) return; history.replaceState(null, '', location.pathname + location.search);
    if (id) { const link = q.get('kljuc'); if (link) this.watch(id, link); else this.profile(id); return; }
    void this.net.job(code!).then(r => this.ui.show(() => this.panel('me', t('dare.title', { n: r.name }), el('p', {}, t('dare.text', { t: r.tiles, s: time(r.secs), p: num(r.points, 0) })), el('div', { class: 'row' }, el('button', { class: 'main', onclick: () => { this.ui.close(); this.go.play(r.tiles, { rival: { code: r.code, name: r.name, points: r.points } }); } }, t('dare.go')), this.closer(t('dare.no'))))), () => this.ui.show(() => this.panel('me', t('net.board'), el('p', {}, t('dare.gone')), el('div', { class: 'row' }, this.closer()))));
  }
}
