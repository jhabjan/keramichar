import * as THREE from 'three';
import './style.css';
import { Adhesive, BACK, BLADE, FIELD } from './adhesive.ts';
import type { TilePose } from './adhesive.ts';
import { Arm } from './arm.ts';
import { Body } from './body.ts';
import { Sound } from './audio.ts';
import { countVisit, visits } from './counter.ts';
import { Online } from './online.ts';
import { People } from './people.ts';
import type { Job, Step } from '../server/shared.ts';
import { FULL_FLOAT, Grout, steepness } from './grout.ts';
import { Pot } from './pot.ts';
import { current, list, num, onLang, setJargon, setLang, t } from './i18n/index.ts';
import { CELLS, EDGE_GAP, HALL, LAID, PIECE, PROPS, START, TARGET, TILE, TO_LAY, WINDOW, WRIST, cellD, cellW, colOf, laidAt, laidCount, rowOf, setFloor, tileCenter } from './layout.ts';
import { safety } from './gpu.ts';
import { BEAM_GLSL, bucketAO, ENV_POS, flatSun, loadLightmaps, makeSun, patchChunks, tileHalf, tileShade } from './lighting.ts';
import { Post } from './post.ts';
import { Eggs } from './eggs.ts';
import { Radio } from './radio.ts';
import { Water } from './water.ts';
import { FULL, IDEAL, Jet, Mortar } from './mortar.ts';
import { Smoke, makeCig, makeLighter } from './smoke.ts';
import { clearTwist, handPoints, overTop } from './handpath.ts';
import { Stroke } from './stroke.ts';
import { Mud, Strings } from './fish.ts';
import { Skip } from './suta.ts';
import { Rezac } from './rezac.ts';
import { SACK } from './vreca.ts';
import { eject, flat, outward, refresh, solids, standAt } from './solid.ts';
import { buildRoom, tileGeometry } from './room.ts';
import type { Tex } from './room.ts';
import { persist, read, remove, write } from './save.ts';
import type { SaveGame, Settings } from './save.ts';
import { TextureForge, compiled, redrawLabels } from './textures.ts';
import type { SurfName } from './textures.ts';
import { SMALLEST, inPoly, pieceAt, pieces, shatter, split } from './shards.ts';
import type { Broken } from './shards.ts';
import { BEER, Bar, GRIP, LIP, pinchy } from './bar.ts';
import type { Key, Thing } from './bar.ts';
import { BITES, PARIZER, PODRIGUSA, biteAt, holdAt } from './gablec.ts';
import { SLICES, SLICE_EDGE } from './parizer.ts';
import { CAP_Y, KAJ_GRIP, KAJ_H, KAJ_LIP } from './kaj.ts';
import { Hand, makeHook, makeBottleHand, makeGrasp, makeFloat, makeGrab, makePinch, makeJug, jugTilt, makeMixer, makeScoop, makeHammer, makeLevel, makeRag, makeSponge, makeSucker, makeTrowel } from './tools.ts';
import type { Dent } from './tools.ts';
import { type Bit, Debris } from './debris.ts';
import { Clips, PULL, SEAT, TAIL, tail } from './clips.ts';
import type { Clip } from './clips.ts';
import type { Tool } from './tools.ts';
import { bridge, ledge } from './bridge.ts';
import { UI, bootFail, failed } from './ui.ts';
import { Inbox } from './inbox.ts';
import { DEADLINE, DRY, LIMITS, career, clumsy, friday, groutDue, interest, nextJob, nextTile, pickAsk, rank, weekday } from './modes.ts';
import type { Career, Mode } from './modes.ts';
import { ORDER, STATIONS } from './stations.ts';
import type { Gauge, Kit, Btn } from './ui.ts';

type Phase = 'title' | 'spread' | 'place' | 'bed' | 'report' | 'knock' | 'grout' | 'wash' | 'done';
const TOP = TILE.bed + TILE.thick, REST = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const buzz = (ms: number) => { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(ms); };
const mm = (v: number, d = 1) => num(v * 1000, d);

/** Pusti preglednik da iscrta napredak; ne čeka ako je kartica u pozadini. */
const paint = () => new Promise<void>(r => { const t = setTimeout(r, 80); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); r(); })); });

async function main() {
  const inbox = new Inbox();
  const settings: Settings = { lang: null, sound: true, radio: true, assist: true, pad: true, grab: true, station: 'max', volume: 0.6, ...(await read<Settings>('settings')) };
  if (settings.lang) setLang(settings.lang); else document.documentElement.lang = current();
  const ui = new UI(), sound = new Sound(); sound.on = settings.sound; sound.radio = settings.radio; sound.station = settings.station; sound.volume = settings.volume; ui.padOn = settings.pad;
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); } catch { ui.fail(t('load.gl')); return; }
  // Kad se grafički driver sruši, slika ostane crna. Posao se spremi, a igra se sama vrati s jednostavnijom slikom.
  const safe = safety(renderer.getContext(), settings.look); let dead = false, rescue = () => {};
  canvas.addEventListener('webglcontextlost', () => {
    if (dead) return; dead = true; try { rescue(); } catch (e) { console.error(e); }
    const hidden = document.hidden, n = safe + (hidden ? 0 : 1); // karticama u pozadini preglednik zna sam oduzeti grafiku
    if (n > 2) { ui.fail(t('load.gpu')); return; }
    ui.fail(t('load.again')); if (!hidden) settings.look = { n, at: Date.now() };
    const again = () => { if (document.hidden) document.addEventListener('visibilitychange', again, { once: true }); else location.reload(); };
    void write('settings', settings).then(ok => { const u = new URL(location.href); if (n && (!ok || u.searchParams.has('slika'))) { u.searchParams.set('slika', `${n}`); history.replaceState(null, '', u); } window.setTimeout(again, 1800); });
  });
  ui.progress(0.02); await paint();

  // ---- kvaliteta prema uređaju ----
  const touch = matchMedia('(pointer: coarse)').matches, low = touch || Math.min(screen.width, screen.height) < 700;
  const texSize = low ? 1024 : 2048;
  renderer.shadowMap.type = THREE.BasicShadowMap; renderer.toneMapping = THREE.NoToneMapping;
  flatSun.on = safe > 0; renderer.shadowMap.enabled = !safe; patchChunks(low, safe > 0);
  const light = loadLightmaps(k => ui.progress(0.02 + 0.1 * k)), forge = new TextureForge(renderer);
  const world: Record<SurfName, [number, number]> = { concrete: [1.5, 1], plaster: [1.7, 1], tile: [0.9, 1], mortar: [0.31, 0.5], steel: [0.25, 0.5], wood: [0.2, 0.5], knit: [0.11, 0.5], jersey: [0.11, 0.5], rubber: [0.14, 0.5], card: [0.4, 0.5] };
  const tex = {} as Tex;
  for (const k of Object.keys(world) as SurfName[]) { tex[k] = forge.make(k, texSize * world[k][1], world[k][0]); }
  forge.compile(); const lm = await light; ui.progress(0.12, 'load.room'); await paint();

  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1, 0.03, 90);
  const room = buildRoom(tex, lm, low); scene.add(room.group);
  const sun = makeSun(low ? 1536 : 3072); scene.add(sun, sun.target);
  const adhesive = new Adhesive(low ? 400 : 640, low ? 200 : 400, lm.floor, tex.mortar); scene.add(adhesive.mesh);
  const grout = new Grout(lm.floor, tex.mortar, low); scene.add(grout.group);
  let glaze = room.tileMats[PIECE.i]; const hidden = new THREE.MeshBasicMaterial({ visible: false });
  const tileMesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(tileGeometry(), glaze); tileMesh.castShadow = tileMesh.receiveShadow = true; scene.add(tileMesh);

  tileMesh.visible = false; const shell = new Set(scene.children); ui.progress(0.15); await paint();

  // ---- alati ----
  const hand = new Hand(tex, low), trowel = makeTrowel(tex, hand, room.mortarMat, low), hammer = makeHammer(tex, hand), sucker = makeSucker(hand), level = makeLevel(tex), grab = makeGrab(hand), picker = makePinch(hand, low), jug = makeJug(hand), ladle = makeScoop(tex, hand), mixer = makeMixer(tex, hand), fist = makeBottleHand(hand), grasp = makeGrasp(hand), hook = makeHook(hand);
  const floatT = makeFloat(tex, hand, grout.paste), spongeT = makeSponge(hand, tex, low); /** Što briše: spužva ili krpa. */ let sponge = spongeT;
  const tools: Tool[] = [trowel, hammer, sucker, floatT, spongeT, grab, picker, jug, ladle, mixer, fist, grasp, hook];
  for (const q of tools) { scene.add(q.root); q.root.visible = false; }
  const clips = new Clips(); scene.add(clips.group);
  const bar = new Bar(scene, room.bottle, room.cigs, low, tex.jersey.normalMap), rag = bar.rag, ragT = makeRag(hand, rag.wad, rag.mat, rag.skin), jetW = new Jet(0xe9dc9c), jetS = new Jet(0xcfe0de); scene.add(jetW.mesh, jetS.mesh, ragT.root); tools.push(ragT); ragT.root.visible = false;
  const pot = new Pot(tex, grout.paste, low); scene.add(pot.group); const mortar = new Mortar(room.mortarMat); room.bucket.add(mortar.mesh); scene.add(mortar.grains, mortar.puffs, mortar.stream, mortar.powder); const skip = new Skip(tex, low); skip.root.rotation.y = 0.5; scene.add(skip.root); const smoke = new Smoke(); scene.add(smoke.points); const cig = makeCig(), lighter = makeLighter(); cig.root.visible = lighter.root.visible = false; scene.add(cig.root); lighter.root.position.y = 0.022; fist.root.add(lighter.root);
  const arm = new Arm(hand.sleeve); scene.add(arm.mesh); const person = new Body(tex, hand, low); scene.add(person.root); const radio = new Radio(room.radio), water = new Water(low); water.addTo(scene); water.onDrip = (w, r) => { sound.drip(w, r); if (w === 'floor' && water.fallen > 24) { water.fallen = -200; ui.sms(inbox.next('sms.drip')); smsAt = now + lull(); } };
  scene.add(level.root); level.root.visible = false;

  // prašina vidljiva samo u snopu
  const dn = low ? 350 : 1100, dp = new Float32Array(dn * 3); for (let i = 0; i < dn; i++) { dp[i * 3] = Math.random() * 1.7; dp[i * 3 + 1] = Math.random() * 1.6; dp[i * 3 + 2] = 0.1 + Math.random() * 1.4; }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uS: { value: 1 } },
    vertexShader: `uniform float uT,uS; varying float vA; ${BEAM_GLSL} void main(){ vec3 p=position; float k=fract(sin(dot(position,vec3(12.9,78.2,37.7)))*43758.5); p+=vec3(sin(uT*.11+k*40.),sin(uT*.07+k*70.)*.7-.2*fract(uT*.01+k),cos(uT*.09+k*55.))*.09; vec4 m=viewMatrix*vec4(p,1.); vA=inBeam(p)*(.25+.75*k)*smoothstep(.12,.35,-m.z); gl_Position=projectionMatrix*m; gl_PointSize=min(uS*(.0007+.0011*k)/-m.z,7.); }`,
    fragmentShader: 'varying float vA; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(1.,.88,.68)*3.4*vA*smoothstep(.5,.1,d),1.); }' });
  const dust = new THREE.Points(dg, dm); dust.frustumCulled = false; scene.add(dust);

  const post = new Post(renderer, low, safe); post.lift = low ? 1.7 : 1.15; post.vignette = low ? 0.22 : 0.36; /* mali ekran, često i vani na suncu: tamno se teže vidi */

  // ---- stanje ----
  let stress = 0, still = 0, heaped = false, thin = false; let phase: Phase = 'title', load = 0, angle = 60, age = 0, hits = 0, cracked = 0, jobs = 0, best = 0, canSave = true;
  const tile: TilePose = { x: TARGET[0], z: TARGET[1], rot: 0, y: 0.05, ax: 0, az: 0 };
  let laid = false, dropT = -1, levelAxis = 0, covered = 0, smsAt = 20, groutDone = false, info = { fill: 0, contact: 0, meanGap: 0 };
  /** Prst na gumbu za pogled; `eyeOn` je uključen dodirom pa jedan prst po ekranu gleda umjesto da radi. */
  let eyeHeld = false, eyeOn = false; const look = { x: 0, y: 0 };
  const ptr = { x: 0, y: 0, down: false, id: -1, moved: 0, t0: 0, over: false, touch: false };
  /** aim = kamo gledaš mišem, hp = gdje je šaka stvarno (ima masu i kasni), hv = brzina šake */
  const aimP = new THREE.Vector3(TARGET[0], 0, TARGET[1]), hp = new THREE.Vector3(1.4, 0.4, 1.2), hv = new THREE.Vector3(), prev = hp.clone(), goal = new THREE.Vector3();
  let gTiltV = 0, yawV = 0, leanV = 0, tire = 0.1, yaw = 0, lean = 1, swing = 0.3, swingV = 0, now = 0, tilePulse = 0, tool: Tool | null = null, wiping = false, scoopT = -1, dipped = false, roll = 0, ang = 60, gAngle = 35, gTilt = -0.5, gTurn = 0, gBias = 0, gMsg = 0;
  // tijelo igrača
  const body = { x: 1.1, z: 1.2, h: 0.74, yaw: 0, pitch: -0.7 }, vb = new THREE.Vector3(), torso = new THREE.Vector3(), creep = new THREE.Vector3(), push = new THREE.Vector3(), keys = new Set<string>(), pad = { x: 0, y: 0 };
  // što je razbijeno
  let levelBroken = false, tileBroken: Broken | null = null, shards: THREE.Group | null = null; const laidBroken = new Map<number, THREE.Group>(); let ruined = 0;
  const levelPos = { x: 0, z: 0, rot: 0 };
  /** Šteta na libeli raste sa svakim udarcem: ampula, udubine i savijen profil, ispale kape, pa komadi i mrvice. */
  const bits = new Debris(), /* što je ostalo iza prošlog majstora */ old = new Debris(); scene.add(bits.group, old.group); let hello = false; let levelHurt = 0, levelGone = false; const dents: Dent[] = [], laidHurt = new Map<number, number>();
  const newLevel = () => { levelBroken = levelGone = false; levelHurt = 0; dents.length = 0; level.bend(dents, 2); level.setBroken(false); bits.clear(); };
  // tko kleči: majstor ili IT-jevac
  let job: Career = career('pro'), tireWas = 0.1; const setJob = (c: Career) => { job = c; setJargon(c.mode === 'it'); };
  /** Stanje prije spuštanja pločice, za Ctrl+Z. */
  let commit: { a: ReturnType<typeof adhesive.save>; x: number; z: number; rot: number; ruined: number; loud: number } | null = null;
  // unit testovi vrijede samo dok pločica leži točno kako je izmjerena
  const seen: { sig: string; v: number }[] = [{ sig: '', v: 9 }, { sig: '', v: 9 }];
  const tests: ({ sig: string; ok: boolean } | null)[] = [null, null], sig = () => `${tile.ax.toFixed(6)} ${tile.az.toFixed(6)} ${tile.x.toFixed(5)} ${tile.z.toFixed(5)}`, green = () => tests.filter(q => q?.ok && q.sig === sig()).length;
  /** Koliko sekundi mobitel šuti između šala. Na malom ekranu poruka zaklanja pola sobe, pa ondje dolaze još rjeđe. */
  const lull = () => Math.min(innerWidth, innerHeight) < 560 ? 150 + 90 * Math.random() : 80 + 50 * Math.random();
  const tell = (pool: Parameters<typeof inbox.next>[0]) => { ui.sms(inbox.next(pool)); sound.ding(); smsAt = now + lull(); };

  const pose = (p: V, l: V, fov: number, ap: number) => ({ p: new THREE.Vector3(...p), l: new THREE.Vector3(...l), fov, ap }); type V = [number, number, number];
  const shots = {
    title: pose([1.36, 0.2, 1.2], [0.98, 0.0, 0.6], 38, 0.011), report: pose([1.42, 0.3, 1.16], [1.02, 0, 0.56], 42, 0.007), done: pose([1.62, 0.34, 1.24], [0.95, 0, 0.42], 44, 0.006),
  };
  /** Kadar zapisnika gleda pločicu koja je na redu, a završni što veći dio gotovog poda. */
  const frameShots = () => {
    const dx = TARGET[0] - 1.014, dz = TARGET[1] - 0.611, side = dx > 0.75 ? -0.4 : 0.4; shots.report.l.set(1.02 + dx, 0, 0.56 + dz); shots.report.p.set(1.02 + dx + side, 0.3, 1.16 + dz);
    const n = laidCount(), rows = Math.ceil(n / 6), big = clamp((rows - 2) / 4, 0, 1); shots.done.p.set(1.62, 0.34 + 1.05 * big, 1.24 + 1.75 * big); shots.done.l.set(0.95 + 0.17 * big, 0, 0.42 + 0.62 * big); shots.done.fov = 44 + 8 * big; shots.done.ap = 0.006 - 0.004 * big;
    // zapisnik: priđi sa strane na kojoj ništa ne zaklanja pločicu
    const { p, l } = shots.report, clear = (sx: number, h: number) => { const x = 1.02 + dx + sx, z = 1.16 + dz; if (x < 0.15 || x > 2.25) return false; return (['bucket', 'water', 'stack', 'bag'] as const).every(k => { const B = PROPS[k], ux = l.x - x, uz = l.z - z, u = clamp(((B.x - x) * ux + (B.z - z) * uz) / (ux * ux + uz * uz), 0, 1); return Math.hypot(x + ux * u - B.x, z + uz * u - B.z) > ('r' in B ? B.r : 0.24) + 0.09 || h * (1 - u) > B.h + 0.12; }); };
    for (const h of [0.3, 0.5, 0.75]) for (const s of [side, -side, 0]) if (clear(s, h)) { p.x = 1.02 + dx + s; p.y = h; return; } p.y = 0.75;
  };
  /** Sve su pločice položene: skidaju se nivelatori, fugira se i pere. */
  const after = () => phase === 'knock' || phase === 'grout' || phase === 'wash';
  /** Oko se privikne na dio sobe u koji sunce ne dopire. */
  const dusk = () => { const all = after(), k = clamp((Math.hypot((all ? hp.x : TARGET[0]) - 0.95, ((all ? hp.z : TARGET[1]) - 0.6) * 0.8) - 0.25) / 0.75, 0, 1); return 0.78 + 0.7 * k * k * (3 - 2 * k); };
  /** Gdje majstor kleči: uvijek na još praznom betonu, pa se s redovima povlači unatrag prema hodniku. */
  const free = (k: 'work' | 'grout') => { const [x, z] = TARGET; return k === 'work' ? { x: clamp(x + 0.075, 0.3, 2.02), z: z + 0.535, h: 0.69, at: [x + 0.016, z - 0.031] } : { x: 0.9, z: z + 0.4, h: 0.76, at: [0.86, z - 0.16] }; };
  const stayOut = () => {
    if (saw) return;
    for (const [o, r] of [[PROPS.bucket, 0.36], [PROPS.water, 0.32], [PROPS.pot, pot.group.visible ? 0.33 : 0], [PROPS.stack, 0.4], [PROPS.bag, 0.4]] as const) { const dx = body.x - o.x, dz = body.z - o.z, d = Math.hypot(dx, dz); if (d < r && d > 1e-4) { body.x = o.x + dx / d * r; body.z = o.z + dz / d * r; } }
    body.x = clamp(body.x, 0.25, 2.15); body.z = clamp(body.z, 0.72, HALL.knees);
  };
  /** Koliko se tijelo primaknulo za ispruženom rukom, i kojom brzinom to upravo čini. Kad se ruka vrati, vrati se i tijelo. */
  const sway = new THREE.Euler(), drift = new THREE.Vector3(), follow = new THREE.Vector3(), pull = new THREE.Vector3();
  const stand = (k: 'work' | 'grout') => { drift.set(0, 0, 0); follow.set(0, 0, 0); const f = free(k), dx = f.at[0] - f.x, dz = f.at[1] - f.z; Object.assign(body, { x: f.x, z: f.z, h: f.h, yaw: Math.atan2(-dx, -dz), pitch: -Math.atan2(f.h, Math.hypot(dx, dz)) }); };
  const isShot = (p: Phase): p is keyof typeof shots => p in shots;
  const camQ = new THREE.Quaternion(); let blend = 1, entering = false; cam.position.copy(shots.title.p); cam.lookAt(shots.title.l); camQ.copy(cam.quaternion); let cf = 38, ca = 0.011, outside = 0;

  const save = () => {
    if (phase === 'title') return;
    const g: SaveGame = { v: 2, at: Date.now(), phase: phase === 'report' ? 'bed' : phase, adhesive: adhesive.save(), career: { ...job }, levelBroken, radioBroken: radio.broken, buckets: spots(), mortar: { p: mortar.p, w: mortar.w, mixed: mortar.mixed }, bedRatio, loadRatio, gone: [...gone], sack: +room.sack.left.toFixed(1), rubble: { ...heapAt, list: rubbleList, n: tippedN }, skip: tipped, drunk: bar.things.btl.gone ? 0 : drunk, grime: +grime.toFixed(2), bar: { turn: bar.turn, at: things.map(T => T.gone && !(T.key === 'krpa' && sponge === ragT) ? [] : [T.on ? 1 : 0, T.x, T.z, T.rot]), wine: bar.things.jug.gone ? 1 : bar.wine.litres, w: bar.w, m: bar.m, food: food.save(), beer: [bar.things.beer.gone ? BEER : +bar.beer.litres.toFixed(4), bar.opened && !bar.things.beer.gone ? 1 : 0], slices: bar.slices.left, grease: bar.grease.save(), rag: (sponge === ragT ? [grout.dirt, soak] : [other.dirt, other.soak]).concat(rag.char, rag.skin.fat).map(v => +v.toFixed(3)) }, stubs: stubs.flat(), clips: clips.save(), old: clips.strewn(old), tileBroken, cut: [sawn, sawGap], laidBroken: [...laidBroken.keys()], laidHits: [...laidBroken].map(([i, q]) => ({ i, ...(q.userData.b as Broken) })), turn: spun, ruined, load, angle, age, tile: { ...tile }, laid, hits, cracked, grout: { ...grout.save(), pot: pot.l }, best, jobs, floor: { n: laidCount(), want: wanted, poses: [...poses].map(([i, p]) => [i, p.x, p.z, p.rot, p.y, p.ax, p.az, p.turn]), props: [PROPS.stack.x, PROPS.stack.z, PROPS.bag.x, PROPS.bag.z] } };
    void write('game', g).then(ok => { canSave = ok; }); return g;
  };
  // ---- pod: položene pločice ostaju kako su legle, a sve ostalo ide za onom koja je na redu ----
  interface Pose extends TilePose { turn: number }
  /** Koliko pločica igrač želi složiti prije fugiranja, i koja je po redu ova. */
  let wanted = 4; const nth = () => PIECE.i - START + 1, lastOne = () => nth() >= wanted || nth() >= TO_LAY;
  const poses = new Map<number, Pose>(), geo0 = room.tiles.map(q => q.geometry), isSquare = () => PIECE.hx === PIECE.hz;
  /** Pločica prelazi u pod točno tamo gdje je majstor ostavio, sa svim greškama. */
  const putTile = (i: number, p: Pose | null) => {
    const q = room.tiles[i]; if (q.geometry !== geo0[i]) { q.geometry.dispose(); q.geometry = geo0[i]; } if (!p) return;
    q.position.set(p.x, p.y + TILE.thick / 2, p.z); q.rotation.set(-p.az, p.rot, p.ax, 'YXZ'); if (p.turn) { q.geometry = geo0[i].clone(); q.geometry.rotateY(p.turn); }
  };
  /** Uskladi sobu, ljepilo, fuge i pločicu u ruci s brojem položenih pločica. */
  const floorSync = (carry: boolean) => {
    const { hx, hz, i } = PIECE; room.follow(); for (const k of laidBroken.keys()) room.tiles[k].visible = false; adhesive.follow(carry); grout.follow(); glaze = room.tileMats[i]; if (!tileBroken) tileMesh.material = glaze;
    tileMesh.geometry.dispose(); tileMesh.geometry = tileGeometry(2 * hx, 2 * hz); spun = 0; tileHalf.value.set(hx, hz); for (const m of [biscuit, print, heldPrint]) m.scale.set(hx / (TILE.size / 2), 1, hz / (TILE.size / 2)); hairline.scale.setScalar(Math.min(1, hz / 0.11));
    EDGE[0] = PIECE.c ? TARGET[0] - hx - TILE.joint + 0.0002 : 0.001; EDGE[1] = TARGET[1] - hz - TILE.joint + 0.0002; frameShots(); placeBuckets(spots());
  };
  /** Stanje jedne pločice kreće ispočetka. */
  const freshPiece = () => {
    commit = null; tests[0] = tests[1] = null; for (const q of seen) { q.sig = ''; q.v = 9; } age = hits = covered = levelAxis = stress = bedL = 0; bedRatio = 1; laid = riding = wiping = false; tip = null; dropT = scoopT = -1; info = { fill: 0, contact: 0, meanGap: 0 };
    Object.assign(tile, { x: TARGET[0] + 0.03, z: TARGET[1] + 0.05, rot: 0, y: 0.06, ax: 0, az: 0 });
  };
  const moveProps = (a: number[]) => { room.moveStack(a[0], a[1]); room.moveBag(a[2], a[3]); placeThings(); };
  /**
   * Što stoji na mjestu gdje se radi, makne se na najbliže slobodno mjesto; ostalo se ne dira.
   * Vreća i hrpa uvijek stoje na betonu, a dok se fugira sve je izvan pločica.
   */
  const arrange = (grouting = false) => {
    const K = free(grouting ? 'grout' : 'work'), side = K.x > 1.35 ? -1 : 1, box = (x: number, z: number, cx: number, cz: number, hx: number, hz: number) => Math.hypot(Math.max(0, Math.abs(x - cx) - hx), Math.max(0, Math.abs(z - cz) - hz)), R = radio.broken ? null : room.radio.group.position;
    const things = [{ p: PROPS.stack, r: 0.29, body: 0.42, want: grouting ? [0.75, 0.8] : [-0.8 * side, -0.08], dry: true, far: 1.7 }, { p: PROPS.bag, r: 0.2, body: 0.62, want: grouting ? [-0.7, 0.8] : [0.95 * side, 0.1], dry: true, far: 1.7 }, { p: PROPS.bucket, r: 0.155, body: grouting ? 0.38 : 0.58 /* lakat pri kucanju ne smije u kantu */, want: grouting ? [-0.1, 0.85] : [0.56 * side, -0.54], dry: grouting, far: 1 }, { p: PROPS.water, r: 0.15, body: 0.34, want: [0.64 * side, 0.1], dry: false, far: 1 }, { p: PROPS.skip, r: 0.205, body: 0.42, want: grouting ? [0.5, 0.95] : [-0.76 * side, 0.46], dry: false, far: 1.5 }], done: typeof things = [];
    for (const T of things) {
      const cost = (x: number, z: number) => {
        if (x < T.r || x > 2.4 - T.r || z < T.r || z > HALL.end - 0.3) return 99; if (!grouting && box(x, z, TARGET[0], TARGET[1], PIECE.hx, PIECE.hz) < T.r + 0.055 /* uz rub treba mjesta za klinove */) return 99; if (Math.hypot(x - K.x, z - K.z) < T.body || (R && box(x, z, R.x, R.z, 0.14, 0.09) < T.r)) return 99;
        for (const O of done) if (Math.hypot(x - O.p.x, z - O.p.z) < T.r + O.r + 0.01) return 99; if (T.dry) for (let a = 0; a < 8; a++) if (laidAt(x + Math.cos(a * 0.785) * T.r, z + Math.sin(a * 0.785) * T.r) >= 0) return 99;
        // ne smije stajati između koljena i pločice
        const ux = TARGET[0] - K.x, uz = TARGET[1] - K.z, l = Math.hypot(ux, uz), along = ((x - K.x) * ux + (z - K.z) * uz) / l, across = Math.abs((x - K.x) * uz - (z - K.z) * ux) / l; if (!grouting && along > 0 && along < l && across < T.r + 0.16) return 99;
        return Math.hypot(x - K.x - T.want[0], z - K.z - T.want[1]) + (!grouting && Math.abs(z - TARGET[1]) < PIECE.hz + T.r && x > TARGET[0] ? 0.35 : 0);
      };
      if (grouting || cost(T.p.x, T.p.z) > 9 || Math.hypot(T.p.x - K.x, T.p.z - K.z) > T.far) { let best = 98, at = [T.p.x, T.p.z]; for (let x = 0.15; x < 2.3; x += 0.05) for (let z = Math.max(0.2, K.z - 1.2); z < Math.min(HALL.end, K.z + 1.5); z += 0.05) { const c = cost(x, z); if (c < best) { best = c; at = [x, z]; } } [T.p.x, T.p.z] = at; }
      done.push(T);
    }
    moveProps([PROPS.stack.x, PROPS.stack.z, PROPS.bag.x, PROPS.bag.z]); placeBuckets(spots());
    tidyThings(grouting, K); old.wake(0, 0, 9); old.drop((x, z) => box(x, z, PROPS.stack.x, PROPS.stack.z, 0.2, 0.2) < 0.05 || box(x, z, PROPS.bag.x, PROPS.bag.z, 0.1, 0.2) < 0.05);
    if (rubble.children.length && (box(heapAt.x, heapAt.z, TARGET[0], TARGET[1], PIECE.hx, PIECE.hz) < 0.2 || Math.hypot(heapAt.x - K.x, heapAt.z - K.z) < 0.35 || grouting)) tipAll(); newSack(); if (skip.full > 0.8) { skip.clear(); tipped.length = 0; tippedN = 0; note = { text: 'skip.gone', till: now + 6 }; }
    for (let i = stubs.length - 1; i >= 0; i--) if (grouting || box(stubs[i][0], stubs[i][1], TARGET[0], TARGET[1], PIECE.hx, PIECE.hz) < 0.06) { stubG.remove(stubG.children[i]); stubs.splice(i, 1); }
  };
  /** Investitor je prihvatio pločicu. */
  const accept = () => { const i = PIECE.i; { const m = measure(), q = adhesive.info(tile), r6 = (v: number) => +v.toFixed(6); job.log = [...(job.log ?? []), { f: r6(clamp(q.fill, 0, 1)), t: r6(m.tilt), l: r6(clamp(m.lip, -0.1, 0.1)), j: r6(clamp(m.joint, 0, 1)), m: +adhesive.mess().toFixed(1), r: Math.min(99, ruined), h: hits, s: job.helped ? 1 : 0 }]; } job.wrecked += ruined; ruined = 0; levelAxis = 0; if (levelGone) newLevel(); clips.keep(); poses.set(i, { ...tile, turn: spun }); putTile(i, poses.get(i)!); setFloor(i + 1); floorSync(true); setJob(nextTile(job)); freshPiece(); };
  /** Kratko zatamnjenje: dok se ne vidi, majstor složi stvari za sljedeći korak. */
  let veil: { t: number; run: (() => void) | null } | null = null; const cut = (run: () => void) => { if (veil) return; ui.close(); sound.click(); veil = { t: 0, run }; };
  const veilStep = (dt: number) => { const V = veil!; V.t += dt; if (V.t > 0.3 && V.run) { V.run(); V.run = null; } post.fade = V.t < 0.3 ? V.t / 0.3 : clamp(1 - (V.t - 0.42) / 0.5, 0, 1); if (V.t > 0.95) { veil = null; post.fade = 0; } };
  /** Slobodno mjesto za `r` široku stvar kraj majstora, što bliže željenom pomaku. */
  const openSpot = (r: number, wx: number, wz: number): [number, number] => {
    const apart = (x: number, z: number, cx: number, cz: number, hx: number, hz: number) => Math.max(Math.abs(x - cx) - hx, Math.abs(z - cz) - hz) >= r, R = radio.broken ? null : room.radio.group.position; let best = 1e9, at: [number, number] = [body.x + wx, body.z + wz];
    for (let i = -28; i <= 28; i++) for (let j = -28; j <= 28; j++) {
      const x = body.x + wx + i * 0.04, z = body.z + wz + j * 0.04; if (x < r + 0.02 || x > 2.38 - r || z < r + 0.02 || z > HALL.end - r - 0.1 || Math.hypot(x - body.x, z - body.z) < r + 0.19 || !apart(x, z, TARGET[0], TARGET[1], PIECE.hx, PIECE.hz)) continue;
      if (!apart(x, z, PROPS.stack.x, PROPS.stack.z, 0.21, 0.21) || !apart(x, z, PROPS.bag.x, PROPS.bag.z, 0.13, 0.21) || (R && !apart(x, z, R.x, R.z, 0.14, 0.09)) || tubs().some(B => !apart(x, z, B.x, B.z, B.r, B.r)) || (rubbleList.length && !apart(x, z, heapAt.x, heapAt.z, 0.14, 0.14))) continue;
      let c = Math.hypot(i, j) * 0.04; for (const [a, b] of [[-r, -r], [r, -r], [-r, r], [r, r]]) if (laidAt(x + a, z + b) >= 0) c += 2; if (c < best) { best = c; at = [x, z]; }
    } return at;
  };
  const nextPiece = () => { accept(); mark1('tile'); arrange(); coverage(); go('spread'); note = { text: PIECE.c === 0 ? 'hint.nextRow' : PIECE.hx < 0.2 || PIECE.hz < 0.2 ? 'hint.nextCut' : 'hint.next', till: now + 6, v: { n: String(PIECE.i - START + 1), m: String(wanted) } }; };
  const toGrout = () => { const { fast } = job; wanted = nth(); accept(); mark1('tile'); job.fast = fast; job.deployed = true; pot.fill(1.4); arrange(true); if (clips.floor.length) { go('knock'); note = { text: 'clip.day', till: now + 7 }; if (Math.random() < 0.5) tell('sms.clip'); } else go('grout'); };
  /** Klinovi i klipse koje je Štef odbio pa ostavio. Bez spremljenih položaja idu samo na slobodna mjesta. */
  const strew = (s?: number[][]) => clips.strew(old, s, (x, z) => tubs().every(B => Math.hypot(B.x - x, B.z - z) > B.r + 0.06) && things.every(T => T.on || T.gone || Math.hypot(T.p.x - x, T.p.z - z) > T.r + 0.05));
  const fresh = (next = false) => { if (help) { ({ wy, handOn, angle } = help); help = null; kneadOn = false; ptr.down = false; }
    room.sack.left = SACK; fish = pendF = null; bathing = false; grime = 0; if (next) setJob(nextJob(job)); commit = null; tests[0] = tests[1] = null; if (pick) for (const q of pick.parts) { q.m.removeFromParent(); q.m.geometry.dispose(); } mix = rest = pick = null; gem = eat = carry = pendT = blow = null; burps = 0; promil = 0; say.till = 0; jetW.pour(null); jetS.pour(null); gone.clear(); clips.clear(); nip = null; dump = null; clearRubble(); skip.clear(); tipped.length = 0; tippedN = 0; bar.reset(); drunk = 0; bottleLook(); room.bottle.cap.visible = true; if (!next) { mortar.reset(); promil = 0; clearStubs(); } loadRatio = bedRatio = 1; bedL = 0; consistency(); mortar.pour(null, 0); mortar.fall(null); cig.root.visible = false;
    handOn = true; wy = 0; adhesive.clear(); grout.clear(); pot.fill(1.4); pot.group.visible = false; gBias = 0; water.clear(); placeBuckets(HOME); swapWiper(false); skin.clear(); soak = 0.3; other.dirt = 0; other.soak = 0.03; lay = null; douse = null; ragFall = 0; breakTile(null); for (const [i, g] of laidBroken) { scene.remove(g); room.tiles[i].visible = true; } laidBroken.clear(); if (radio.broken) { radio.repair(); sound.radioNew(); settings.radio = sound.radio = true; void write('settings', settings); } newLevel(); laidHurt.clear(); ruined = 0; load = 0; groutDone = false; saw = null; sawn = -1; rez.reset();
    for (const i of poses.keys()) putTile(i, null); poses.clear(); setFloor(START); moveProps([0.3, 1.12, 2.2, 0.98]); floorSync(false); freshPiece(); tidyThings(true, free('work')); strew(); grout.hazeMesh.visible = false; room.crosses.visible = true;
  };
  // dignuta pločica leži naopako na podu kraj kante, da se vidi što je držalo
  const backTile = new THREE.Group(), backGeo = new THREE.PlaneGeometry(TILE.size - 0.004, TILE.size - 0.004, BACK - 1, BACK - 1); backGeo.rotateX(-Math.PI / 2);
  const biscuit = new THREE.Mesh(new THREE.BoxGeometry(TILE.size, TILE.thick, TILE.size), new THREE.MeshStandardMaterial({ color: 0x9d8a74, roughness: 0.95 })), print = new THREE.Mesh(backGeo, room.mortarMat);
  for (const m of [biscuit, print]) m.castShadow = m.receiveShadow = true; print.position.y = TILE.thick / 2 - 0.0002; backTile.add(biscuit, print); backTile.position.set(0.715, TILE.thick / 2 + 0.0005, 1.1); backTile.rotation.y = -0.12 + Math.PI; backTile.visible = false; scene.add(backTile);
  const showBack = (h: Float32Array) => { const p = backGeo.attributes.position as THREE.BufferAttribute; for (let j = 0; j < BACK; j++) for (let i = 0; i < BACK; i++) { const v = h[j * BACK + BACK - 1 - i]; p.setY(j * BACK + i, v > 0.0002 ? v : -0.001); } p.needsUpdate = true; backGeo.computeVertexNormals(); };
  const heldPrint = new THREE.Mesh(backGeo, room.mortarMat); heldPrint.rotation.z = Math.PI; heldPrint.position.y = -TILE.thick / 2 + 0.0002; heldPrint.castShadow = heldPrint.receiveShadow = true; heldPrint.visible = false; tileMesh.add(heldPrint);
  const coverage = () => { let n = 0, m = 0, sum = 0; const { h, n: N, cell } = adhesive; for (let j = 0; j < N; j += 4) for (let i = 0; i < N; i += 4) { const x = FIELD.x0 + i * cell - TARGET[0], z = FIELD.z0 + j * cell - TARGET[1]; if (Math.abs(x) < PIECE.hx && Math.abs(z) < PIECE.hz) { m++; sum += h[j * N + i]; if (h[j * N + i] > 0.0004) n++; } } covered = n / m; thin = covered > 0.6 && sum / m < 0.0035; const p = adhesive.heap({ x: TARGET[0], z: TARGET[1], rot: 0, y: 0, ax: 0, az: 0 }); heaped = p.top > 0.013 || (covered > 0.6 && p.uneven > 0.004); };

  // tanka napuklina u glazuri: upozorenje prije nego što pločica pukne
  const hairline = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d')!; g.lineCap = 'round';
    for (let i = 0; i < 5; i++) { let x = 256, y = 256, a = i / 5 * 6.28 + Math.random() * 0.7; const n = 9 + Math.random() * 14; for (let k = 0; k < n; k++) { const px = x, py = y; a += (Math.random() - 0.5) * 0.62; x += Math.cos(a) * 11; y += Math.sin(a) * 11; g.strokeStyle = `rgba(38,30,24,${0.9 * (1 - k / n)})`; g.lineWidth = 2.1 * (1 - k / n) + 0.4; g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.stroke(); } }
    const tx = new THREE.CanvasTexture(c); tx.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshStandardMaterial({ map: tx, transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 })); m.geometry.rotateX(-Math.PI / 2); m.receiveShadow = true; m.visible = false; tileMesh.add(m); return m;
  })();
  const breakTile = (b: typeof tileBroken) => { stress = 0; hairline.visible = false; if (shards) { tileMesh.remove(shards); shards = null; } tileBroken = b; tileMesh.material = b ? hidden : glaze; if (b) { shards = shatter(b, glaze); tileMesh.add(shards); } };
  const breakLaid = (i: number, b0: Broken) => { const b = { hx: cellW(colOf(i)) / 2, hz: cellD(rowOf(i)) / 2, turn: poses.get(i)?.turn, ...b0 }, g = shatter(b, room.tileMats[i]); g.position.copy(room.tiles[i].position); g.quaternion.copy(room.tiles[i].quaternion); room.tiles[i].visible = false; scene.add(g); laidBroken.set(i, g); };
  /** Udarac po već razbijenoj pločici: komad pukne na manje, poskoči i sjedne malo drukčije. Sitni komadi trebaju jači udarac. */
  const hops: { m: THREE.Mesh; t: number; v: number; y: number; q: THREE.Quaternion; s: number }[] = [];
  const hop = (m: THREE.Mesh, v: number) => { if (!hops.some(h => h.m === m)) hops.push({ m, t: 0, v, y: m.position.y, q: m.quaternion.clone(), s: (Math.random() - 0.5) * 5 }); };
  const landAll = () => { for (const h of hops) { h.m.position.y = h.y; h.m.quaternion.copy(h.q); } hops.length = 0; };
  const hopStep = (dt: number) => { for (let i = hops.length - 1; i >= 0; i--) { const h = hops[i]; h.t += dt; const y = h.v * h.t - 4.9 * h.t * h.t; if (y <= 0) { h.m.position.y = h.y; h.m.quaternion.copy(h.q); hops.splice(i, 1); if (h.v > 0.16) sound.shard(0.12 + 0.3 * h.v); } else { h.m.position.y = h.y + y; h.m.quaternion.copy(h.q); h.m.rotateX(y * h.s); h.m.rotateZ(y * h.s * 0.7); } } };
  /** Udarac po komadima koji već leže na podu. Vraća je li čekić pogodio neki. */
  const beat = (power: number, x: number, z: number) => { for (const [d, metal] of [[bits, true], [radio.debris, false], [bar.debris, null], [old, false]] as const) { const r = d.hit(power, x, z); if (!r.on) continue; if (metal === null) sound.shard(0.5 + 0.5 * power); else if (metal) sound.clatter(power * (r.broke ? 1 : 0.5)); else sound.plastic(power); if (r.broke) { sound.shard(0.4 + 0.5 * power); if (power > 0.6) sound.crack(); } return true; } return false; };
  const smash = (g: THREE.Group, x: number, z: number, power: number, firm: number) => {
    landAll(); const r4 = (v: number) => Math.round(v * 1e4) / 1e4, m = pieceAt(g, x, z), b = g.userData.b as Broken; if (!m) return; const area = m.userData.area as number, need = 0.24 + firm + 0.14 * (1 - Math.min(1, Math.sqrt(area / 0.02))), dust = area < SMALLEST;
    const rec = [m.userData.id as number, r4(x), r4(z), r4(Math.random()), r4(power)], fresh2 = power < need ? [] : split(g, m, rec[1], rec[2], rec[3], rec[4]);
    if (!fresh2.length && !(dust && power >= need)) { sound.shard(0.25 + 0.4 * power); hop(m, 0.1 + 0.22 * power * Math.random()); return; }
    (b.more ??= []).push(...rec); const now2 = pieces(g).length; if (now2 >= 35 && fresh2.length && now2 - fresh2.length + 1 < 35) window.setTimeout(() => eggs.say('egg.mosaic'), 700); if (power > 0.55) sound.crack(); else sound.shard(1); buzz(18 + Math.round(20 * power));
    for (const q of pieces(g)) { const isNew = fresh2.includes(q), [cx, cz] = q.userData.c as number[], d = Math.hypot(cx - x, cz - z); if (isNew || d < 0.05 + 0.1 * power) hop(q, power * (isNew ? 0.2 + 0.34 * Math.random() : 0.12 * Math.random()) * Math.min(1.5, 0.5 + 0.006 / Math.max(0.004, q.userData.area as number)) + 0.04); }
  };
  /** Anonimni zbroj: svaka igra javi svaki korak najviše jednom, i samo uz pristanak. */
  const mark1 = (step: Step) => { if (!settings.count || !job.seen || job.seen.includes(step)) return; job.seen.push(step); net.step({ step, mode: job.mode, tiles: wanted, secs: Math.round(job.total + job.clock) }); };
  const go = (p: Phase) => {
    const was = phase; phase = p; if (p === 'spread') mark1('start'); else if (p === 'place' || p === 'bed' || p === 'grout' || p === 'wash' || p === 'done') mark1(p); eyeOn = false; if (p === 'grout') { wy = 0; handOn = false; /* gleter za fuge sam stane poprijeko na potez */ } note.till = 0; if (!ui.pinned) ui.close(); if (p !== 'bed' && p !== 'report') bits.clear(); if (p === 'grout' || p === 'wash') old.clear(); /* prije fugiranja se pod pomete */ kicks.length = kickT = 0; if (p === 'spread') clips.mine = []; if (p === 'knock') kickAll = clips.floor.length; wiping = false; scoopT = -1; haul = pend = null; pendT = blow = null; breakMenu = false; if (dunk) { const { x, z, h, yaw, pitch } = dunk; Object.assign(body, { x, z, h, yaw, pitch }); endDunk(); } back = null; ui.showSlider(true);
    if (!isShot(p) && isShot(was)) { if (was === 'title') { sound.kneePop(); sound.grunt(0.55); } stand(after() ? 'grout' : 'work'); blend = 0; entering = true; } else if (isShot(p) !== isShot(was)) blend = 0;
    if (p === 'grout' && (was === 'report' || was === 'knock') || p === 'knock') stand('grout'); ptr.down = false; smsAt = Math.max(smsAt, now + 15); sound.scrape(0, 0);
    if (p === 'spread') { ui.setSlider({ name: t('g.angle'), min: 30, max: 85, step: 1, value: angle, fmt: v => `${v}°` }); ui.onSlide = v => { angle = v; }; } else if (p === 'place') {
      laid = riding = false; tip = null; dropT = -1; levelAxis = 0; turnLeft = spinT = 0; park = true; tapT = 0; off.set(0, 0, 0); /* čeka blizu svog mjesta dok je igrač ne primi */ if (was === 'bed') aimP.set(tile.x, TOP, tile.z); else aimP.set(Math.min(TARGET[0] + 0.05, WALL - PIECE.hx), TOP, TARGET[1] + 0.07); fit.x = extX(tile.rot); fit.z = extZ(tile.rot); rotSlider(); ui.onSlide = v => { tile.rot = (v - shownRot()) * REST + tile.rot; };
    } else if (p === 'bed') { spinT = 0; rotSlider(); ui.onSlide = v => spin(v - shownRot()); } else if (p === 'grout') { ui.setSlider({ name: t('g.angle'), min: 15, max: 85, step: 1, value: gAngle, fmt: v => `${v}°` }); ui.onSlide = v => { gAngle = v; }; } else ui.setSlider(null);
    if (p === 'grout' || p === 'wash' || p === 'done') { room.crosses.visible = false; grout.hazeMesh.visible = true; levelAxis = 0; if (!pot.group.visible) placePot(); }
    save();
  };

  /** Pločica leži preko ruba susjedne. */
  let riding = false, tip: { t: number; from: TilePose; to: TilePose } | null = null;
  /** Visina gornje plohe pločice na točki (x, z), ili -1 ako točka nije na njoj. */
  const tileTop = (x: number, z: number) => { const c = Math.cos(tile.rot), s = Math.sin(tile.rot), dx = x - tile.x, dz = z - tile.z, lx = c * dx - s * dz, lz = s * dx + c * dz; return Math.abs(lx) > PIECE.hx || Math.abs(lz) > PIECE.hz ? -1 : tile.y + tile.ax * lx + tile.az * lz + TILE.thick; };
  /** Koliko zakrenuta pločica seže od sredine do ruba, i rubovi susjeda do kojih smije doći. */
  const extX = (a: number) => PIECE.hx * Math.abs(Math.cos(a)) + PIECE.hz * Math.abs(Math.sin(a)), extZ = (a: number) => PIECE.hx * Math.abs(Math.sin(a)) + PIECE.hz * Math.abs(Math.cos(a)), EDGE = [TARGET[0] - PIECE.hx - TILE.joint + 0.0002, TARGET[1] - PIECE.hz - TILE.joint + 0.0002], WALL = 2.399;
  /** Doseg koji vrijedi u zraku. Mijenja se samo dok se ruka pomiče, pa okret na mjestu ne gura pločicu. */
  const fit = { x: PIECE.hx, z: PIECE.hz }, aimWas = new THREE.Vector3(), slide = { x: 0, z: 0, rot: 0 };
  /** Pločica ne može ući u susjede. Dok je u zraku (`air`), mala greška sklizne uz rub, a s većom ode preko susjedne. */
  const clampTile = (air = false) => {
    const slip = settings.assist ? 0.012 : 0.005, pass = (v: number, lim: number) => { const d = lim - v; return d <= 0 ? v : !air || d < slip ? lim : lim - Math.min(d < 2 * slip ? (d - slip) * 2 : d, 0.3); };
    const ex = air ? fit.x : extX(tile.rot), ez = air ? fit.z : extZ(tile.rot); tile.x = PIECE.c ? pass(tile.x, EDGE[0] + ex) : tile.x; tile.z = Math.min(pass(tile.z, EDGE[1] + ez), TARGET[1] + 0.2);
    // zid ne popušta: rezani komad koji ne stane između zida i susjedne mora preko nje
    tile.x = Math.max(Math.min(tile.x, TARGET[0] + 0.2, WALL - ex), 2.4 - WALL + ex);
  };
  const corner = (lx: number, lz: number) => { const c = Math.cos(tile.rot), s = Math.sin(tile.rot); return { x: tile.x + c * lx + s * lz, z: tile.z - s * lx + c * lz, y: tile.y + tile.ax * lx + tile.az * lz + TILE.thick }; };
  const measure = () => {
    const { hx, hz } = PIECE, a = corner(-hx, -hz), b = corner(hx, -hz), c = corner(-hx, hz), left = PIECE.c ? TARGET[0] - hx - TILE.joint : 0, top = TARGET[1] - hz - TILE.joint;
    const jl = [a.x - left, c.x - left], jt = [a.z - top, b.z - top], steps = [a.y, b.y, c.y].map(y => y - TOP);
    return { left: (jl[0] + jl[1]) / 2, top: (jt[0] + jt[1]) / 2, /* uz zid razmak pokrije letvica, pa ondje vrijedi blaže */ joint: Math.max(...jt.map(v => Math.abs(v - TILE.joint)), ...jl.map(v => PIECE.c ? Math.abs(v - TILE.joint) : Math.max(0, Math.abs(v - EDGE_GAP) - 0.0025))), lip: steps.reduce((m, v) => Math.abs(v) > Math.abs(m) ? v : m, 0), tilt: Math.hypot(tile.ax, tile.az) };
  };

  /** Zdjela dođe na slobodno mjesto s desne strane, a spremljeno mjesto ostaje ako je slobodno. */
  const placePot = () => {
    const ok = ([x, z]: number[]) => [PROPS.bucket, PROPS.water].every(B => Math.hypot(B.x - x, B.z - z) > 0.17 + B.r) && (!rubbleList.length || Math.hypot(heapAt.x - x, heapAt.z - z) > 0.32) && laidAt(x, z - 0.15) < 0 && Math.hypot(PROPS.stack.x - x, PROPS.stack.z - z) > 0.44 && Math.hypot(PROPS.bag.x - x, PROPS.bag.z - z) > 0.36;
    const K = free('grout'), [x, z] = [[PROPS.pot.x, PROPS.pot.z], ...[[0.38, -0.13], [0.42, 0.08], [0.44, 0.38], [-0.3, -0.07], [-0.28, 0.38], [-0.46, 0.1], [0.62, 0.1]].map(([a, b]) => [K.x + a, K.z + b])].find(ok) ?? [K.x + 0.38, K.z]; PROPS.pot.x = x; PROPS.pot.z = z; pot.group.position.set(x, 0, z); pot.group.visible = true;
  };
  /** Zagrabi fugir masu, ili višak s gletera vrati u zdjelu. */
  const mustEmpty = () => grout.load > FULL_FLOAT * 1.08 || (steepness(gAngle) > 0.5 && grout.load > 0.1);
  const dip = () => { if (busy() || phase !== 'grout') return; scoopLook = view(); scoopH = scoopLook.h; back = null; scoopT = 0; dipped = false; scoopGot = mustEmpty() ? -1 : 0; ptr.down = false; };
  /** Pranje gletera koristi isti pokret kao grabljenje, samo u kanti s vodom. */
  let bathing = false; const bathe = () => { if (busy() || phase !== 'spread' || wiping) return; scoopLook = view(); scoopH = scoopLook.h; back = null; scoopT = 0; dipped = false; scoopGot = 0; bathing = true; bathBeat = 0; ptr.down = false; };
  const scoop = () => { if (busy()) return; if (load <= 0.76 && (mortar.mixed < 0.96 || mortar.litres < 0.14)) { startMix(); return; } scoopLook = view(); scoopH = scoopLook.h; back = null; scoopT = 0; dipped = false; scoopGot = 0; wiping = false; ui.showSlider(true); };
  /** Pločica se u ruci okreće bez ograničenja, a prikazuje se odmak od najbližeg ravnog položaja. */
  let spinDir = 0, spinT = 0, turnLeft = 0, gripA = 0, gripS = 0, stuckTill = 0; const QUARTER = Math.PI / 2;
  const shownRot = () => { const v = tile.rot / REST; return v - Math.round(v / 90) * 90; };
  const rotSlider = () => ui.setSlider({ name: t('g.rot'), min: -45, max: 45, step: 0.1, value: shownRot(), fmt: v => `${num(v, 1)}°`, turn: d => { spinDir = d; spinT = 0; if (d) spin(d * 0.1); } });
  const canSpin = () => working() && !busy() && !wiping && !tileBroken && ((phase === 'place' && dropT < 0) || (phase === 'bed' && laid && !riding && !clips.tight.length));
  /** Zakreni za `deg` stupnjeva. Uz pomoć za početnike pločica zastane kad je točno ravna. */
  const spin = (deg: number) => {
    if (!deg || !canSpin()) return; const a = shownRot(); let b = a + deg; if (settings.assist && a !== 0 && (a * b < 0 || Math.abs(b) < 0.06) && Math.abs(a) < 20) { b = 0; spinT = Math.min(spinT, -0.12); }
    if (phase === 'bed') {
      // na podu se vrti oko sredine dok kutom ne zapne za susjednu
      const X = Math.max(extX(tile.rot), Math.min(tile.x - EDGE[0], WALL - tile.x)) + 1e-6, Z = Math.max(extZ(tile.rot), tile.z - EDGE[1]) + 1e-6, fits = (q: number) => { const r = tile.rot + (q - a) * REST; return extX(r) <= X && extZ(r) <= Z; };
      if (!fits(b)) { let lo = 0, hi = 1; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (fits(a + (b - a) * m)) lo = m; else hi = m; } b = a + (b - a) * lo; if (now > stuckTill - 1.6) sound.tap(0.12, 0.9); stuckTill = now + 2; }
    }
    tile.rot += (b - a) * REST; if (Math.abs(shownRot()) < 1e-4) tile.rot = Math.round(tile.rot / QUARTER) * QUARTER;
    if (phase === 'bed') { adhesive.squeeze(tile); info = adhesive.info(tile); } ui.setValue(shownRot());
  };
  const quarter = (d: number) => { if (phase === 'place' && canSpin()) turnLeft += d * QUARTER * (isSquare() ? 1 : 2); };
  const spinStep = (dt: number) => {
    if (spinDir && canSpin()) { spinT += dt; if (spinT > 0.22) spin(spinDir * dt * Math.min(phase === 'bed' ? 9 : 55, 3 + 34 * (spinT - 0.22))); }
    if (turnLeft) { const q = Math.abs(turnLeft) < 0.004 ? turnLeft : turnLeft * (1 - Math.exp(-dt * 9)); tile.rot += q; turnLeft -= q; ui.setValue(shownRot()); }
    // zglob ne ide preko 50 stupnjeva, pa ruka preuzme pločicu s druge strane
    if (tile.rot + gripA > 0.9) gripA -= QUARTER; else if (tile.rot + gripA < -0.9) gripA += QUARTER; gripS += (gripA - gripS) * (1 - Math.exp(-dt * 10));
  };
  /** Pločica je dovoljno blizu svog mjesta da je križići sami navedu. */
  const homed = () => { const step = isSquare() ? QUARTER : Math.PI; return Math.max(Math.abs(tile.x - TARGET[0]), Math.abs(tile.z - TARGET[1])) < 0.015 && Math.abs(tile.rot + turnLeft - Math.round((tile.rot + turnLeft) / step) * step) < 0.035; };
  const drop = () => {
    if (phase !== 'place' || dropT >= 0 || !working()) return; dropT = 0; tile.y = 0.06; tile.rot += turnLeft; turnLeft = spinDir = 0;
    // puni četvrt-okreti prelaze na sam uzorak pločice, a za mjerenje ostaje mali kut
    const step = isSquare() ? QUARTER : Math.PI, q = Math.round(tile.rot / step) * step; if (q) { tile.rot -= q; gripA += q; gripS += q; setTurn(spun + q); }
    // mala greška do susjedne sklizne uz rub dok se pločica spušta
    const { x, z } = tile; fit.x = extX(tile.rot); fit.z = extZ(tile.rot); clampTile(true); slide.x = tile.x; slide.z = tile.z; slide.rot = tile.rot; tile.x = x; tile.z = z;
    // križići navedu pločicu koja je spuštena blizu svog mjesta; što je dalje, to manje sjedne točno
    const dx = slide.x - TARGET[0], dz = slide.z - TARGET[1]; if (Math.max(Math.abs(dx), Math.abs(dz)) < 0.015 && Math.abs(slide.rot) < 0.035) { slide.x = TARGET[0] + dx * 0.02; slide.z = TARGET[1] + dz * 0.02; slide.rot *= 0.02; }
  };
  /** Uzorak pločice zakrenut za pune četvrtine; pamti se i kad pločica pukne. */
  let spun = 0; const setTurn = (v: number) => { tileMesh.geometry.rotateY(v - spun); spun = v; };
  const strike = (power: number, x: number, z: number) => {
    const cl = clumsy(job); if (cl) { power = clamp(power * (1 + (Math.random() - 0.5) * 0.24 * cl), 0.1, 1); x += (Math.random() - 0.5) * 0.024 * cl; z += (Math.random() - 0.5) * 0.024 * cl; } if (power > 0.6 && job.ask === 'quiet') job.loud++;
    swingV = 1; tire += 0.02 + 0.075 * power * power; if (power > 0.6 && Math.random() < 0.35 + power * 0.5) sound.grunt(0.15 + 0.6 * power); buzz(Math.round(12 + power * 30));
    const wedge4 = clips.near(x, z, phase === 'knock' ? 0.04 : 0.029); if (wedge4) {
      if (phase === 'knock' || power > 0.5) { kick(wedge4, power); if (phase !== 'knock') { note = { text: 'clip.early', till: now + 5 }; if (!clipSms) { clipSms = true; tell('sms.clip'); } } } else { sound.plastic(0.25); sound.tap(power * 0.4, 0.9); } save(); return;
    }
    if (beat(power, x, z)) { save(); return; }
    // staklo uz pločicu ne prašta
    const near4 = touching(x, z, 0.042); if (near4) { sound.tap(power * 0.5, 0.6); hitThing(near4, power, x, z); return; }
    // radio je platio glavom
    if (radio.under(x, z, 0.03)) {
      const what = radio.hit(power, x, z); if (what === 'smash') { ruined++; sound.radioDie(); settings.radio = false; void write('settings', settings); ui.sms(inbox.next('sms.radio')); smsAt = now + lull(); } else sound.plastic(power); save(); return;
    }
    // libela je na putu
    if (levelAxis && !levelGone) {
      const c = Math.cos(levelPos.rot), s = Math.sin(levelPos.rot), dx = x - levelPos.x, dz = z - levelPos.z, lx = c * dx - s * dz, lz = s * dx + c * dz;
      if (Math.abs(lx) < 0.2 && Math.abs(lz) < 0.038) {
        sound.clatter(power); levelPos.rot += (lx > 0 ? -1 : 1) * power * 0.05 * (0.2 + Math.abs(lx) * 4); levelPos.x += (Math.random() - 0.5) * 0.004 * power; levelPos.z += 0.003 * power; /* guma je pritisne o pločicu, pa se jedva pomakne */
        levelHurt += power > 0.3 ? power : power * 0.3; if (power > 0.3) { dents.push({ x: clamp(lx, -0.18, 0.18), d: 0.1 + 0.34 * power * power }); if (dents.length > 9) dents.shift(); }
        if ((power > 0.45 || levelHurt > 0.8) && !levelBroken) { levelBroken = true; ruined++; level.setBroken(true); sound.glass(); ui.sms(inbox.next('sms.level')); smsAt = now + lull(); }
        level.bend(dents, levelHurt > 2.3 ? 0 : levelHurt > 1.6 ? 1 : 2); if (levelHurt > 1.6) sound.crack(); if (levelHurt > 3) { levelGone = true; level.shatter(bits, x, z, power); sound.clatter(1); }
        save(); return;
      }
    }
    // udarac po već gotovoj pločici: čvrsto leži, ali ne prašta sve
    const old = laidAt(x, z);
    if (old >= 0 && !(riding && !tileBroken && tileTop(x, z) > 0)) { sound.tap(power, 0.97); const [ox, oz] = tileCenter(colOf(old), rowOf(old)), g = laidBroken.get(old); if (g) smash(g, x - ox, z - oz, power, 0.12); else if (laidHurt.set(old, (laidHurt.get(old) ?? 0) + Math.max(0, power - 0.4) * 0.8), power > 0.88 || laidHurt.get(old)! > 1) { laidHurt.delete(old); breakLaid(old, { x: x - ox, z: z - oz, seed: (old + 1) * 0.137 }); ruined++; sound.crack(); ui.sms(inbox.next('sms.crack')); smsAt = now + lull(); } save(); return; }
    const c = Math.cos(tile.rot), s = Math.sin(tile.rot), dx = x - tile.x, dz = z - tile.z; const { hx, hz } = PIECE; if (Math.abs(c * dx - s * dz) > hx || Math.abs(s * dx + c * dz) > hz) { sound.tap(power, 1); return; }
    const lx = clamp(c * dx - s * dz, -hx, hx), lz = clamp(s * dx + c * dz, -hz, hz); hits++; info = adhesive.info(tile); sound.tap(power, info.fill); tilePulse = power;
    if (tileBroken) { if (shards) smash(shards, lx, lz, power, 0); save(); return; }
    // što je ispod šuplje i što si bliže rubu, to prije puca
    const rim = clamp((Math.max(Math.abs(lx) - hx, Math.abs(lz) - hz) + 0.08) / 0.08, 0, 1), under = 0.35 * info.fill + 0.65 * adhesive.near(tile, lx, lz), limit = 0.5 + 0.28 * under - 0.12 * rim - (riding ? 0.08 : 0);
    stress = Math.max(0, stress + Math.max(0, power - limit * 0.62) * 1.5);
    if (power > limit || stress > 1) { ruined++; sound.crack(); for (const c of clips.tight) clips.pop(c, bits, Math.random() < 0.5 ? -1 : 1, 0.3); breakTile({ x: lx, z: lz, seed: Math.random(), turn: spun, hx, hz }); if (!riding) tile.y -= 0.0006; adhesive.squeeze(tile); ui.sms(inbox.next('sms.crack')); smsAt = now + lull(); save(); return; }
    if (stress > 0.4 && !hairline.visible) { hairline.visible = true; const m1 = 0.11 * hairline.scale.x, qx = Math.max(0, hx - m1), qz = Math.max(0, hz - m1); hairline.position.set(clamp(lx, -qx, qx), TILE.thick / 2 + 0.0004, clamp(lz, -qz, qz)); sound.tick(); ui.sms(inbox.next('sms.hairline')); smsAt = now + lull(); }
    const stiff = (1 - 0.75 * clamp((age - 240) / 120, 0, 1)) * (1 - 0.5 * adhesive.dry), du = (0.0021 * Math.pow(Math.max(0, 1 - under), 1.15) + 0.0001 + 0.0004 * power * power) * (0.25 + 0.9 * power) * stiff;
    const high = 1 + 0.9 * clamp((tile.y - TILE.bed) / 0.002, 0, 1); /* dok je visoko na brazdama, lako tone; pri kraju sve teže */ tile.y -= du * high * 0.5; tile.ax -= du * high * 0.62 * lx / (hx * hx); tile.az -= du * high * 0.62 * lz / (hz * hz);
    // rub susjedne ne popušta: preko njega se pločica čekićem ne može poravnati
    if (riding) bridge(tile, [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]].map(([x, z]) => Math.max(0.0011, tile.y + tile.ax * x + tile.az * z)));
    const lowest = riding ? 1 : tile.y - Math.abs(tile.ax) * hx - Math.abs(tile.az) * hz; if (lowest < 0.0011) tile.y += 0.0011 - lowest; clips.hold(tile);
    adhesive.squeeze(tile); info = adhesive.info(tile);
  };

  const report = () => {
    frameShots(); go('report'); const m = measure(); info = adhesive.info(tile);
    const it = job.mode === 'it', G = LIMITS[job.mode], okA = askOk(), tested = green(); if (it && tested < 2 && !job.paid) { job.paid = true; job.debt++; }
    const okF = info.fill >= G.fill, okT = m.tilt <= G.tilt, okL = Math.abs(m.lip) <= G.lip, okJ = m.joint <= G.joint, mess = adhesive.mess(), okM = mess < G.mess, okX = bedRatio > G.mix[0] && bedRatio < G.mix[1], n = Math.max(1, [okF, okT, okL, okJ].filter(Boolean).length - (okM ? 0 : 1) - (okX ? 0 : 1) - (okA ? 0 : 1) - Math.min(2, ruined)), pass = okF && okT && okL && okJ && okM && okX && okA;
    const great = pass && !ruined && info.fill >= G.fill5 && m.tilt < G.tilt5 && Math.abs(m.lip) < G.lip5; job.tidy = great; /* uz pomoć nema pet zvjezdica, ali ni crne točke za cijeli pod */ const stars = great && !job.helped ? 5 : Math.min(n, 4); if (pass) sound.good();
    ui.report(() => ({ title: t('r.titleOf', { n: nth(), m: wanted }), stars, quote: t(ruined && laidBroken.size ? 'v.broken' : !okM ? 'v.mess' : !okX ? bedRatio > 1 ? 'v.runny' : 'v.dry' : !okF ? 'v.hollow' : !okL && m.lip > 0 && info.fill > 0.88 ? 'v.thick' : !okL ? m.lip < 0 ? 'v.sunk' : 'v.lip' : !okT ? 'v.tilt' : !okJ ? 'v.joint' : job.helped ? 'v.help' : great ? 'v.great' : 'v.ok'),
      rows: [{ label: t('r.fill'), value: `${Math.floor(info.fill * 100 + 1e-6)} %`, ok: okF }, { label: t('r.tilt'), value: `${mm(m.tilt)} mm/m`, ok: okT }, { label: t('r.lip'), value: `${mm(m.lip)} mm`, ok: okL }, { label: t('r.joint'), value: `${mm(m.joint)} mm`, ok: okJ }, ...(clips.mine.length ? [{ label: t('r.clips'), value: `${clips.tight.length} / ${clips.mine.length}`, ok: clips.tight.length === clips.mine.length || undefined }] : []), ...(sawn === PIECE.i ? [{ label: t('r.cut'), value: `${mm(sawGap, 0)} mm`, ok: true }] : []), { label: t('r.mess'), value: `${num(mess, 0)} cm²`, ok: okM }, { label: t('r.mix'), value: `${num(bedRatio * IDEAL * 25, 1)} l / 25 kg`, ok: okX }, ...(it ? [{ label: t('r.tests'), value: `${tested} / 2`, ok: tested === 2 }, ...(job.ask ? [{ label: `${t('r.ask')}: ${t(`ask.${job.ask}`)}`, value: okA ? '✓' : '✗', ok: okA }] : []), { label: t('r.debt'), value: String(job.debt), ok: job.debt < 2 }] : []), ...(ruined ? [{ label: t('r.ruined'), value: String(ruined), ok: false }] : []), ...(job.helped ? [{ label: t('r.help'), value: t('r.helpBy') }] : []), { label: t('r.hits'), value: String(hits) }],
      bed: (g, s) => adhesive.drawBed(tile, g, s), bedNote: okF ? undefined : t(cap4() < G.fill ? 'r.bedLittle' : 'r.bedTap', { n: num(G.fill * 100, 0) }), btns: [...(!lastOne() ? [...(pass || it ? [{ label: t(pass ? 'btn.nextTile' : 'btn.yoloNext'), run: () => deploy(pass, false, nextPiece), main: pass }] : []), ...(!pass && !it ? [{ label: t('btn.okNext'), run: () => deploy(false, false, nextPiece) }] : []), ...((pass || !it) && !job.week && !job.rival ? [{ label: t(pass ? 'btn.groutNow' : 'btn.okGrout'), run: () => deploy(pass, false) }] : [])] : it ? friday(job) && !job.deployed ? [{ label: t('btn.friday'), run: () => deploy(pass, true), main: pass }, { label: t('btn.monday'), run: () => deploy(pass, false) }] : [{ label: t(pass ? 'btn.grout' : 'btn.yolo'), run: () => deploy(pass, false), main: pass }] : pass ? [{ label: t('btn.grout'), run: () => deploy(pass, false), main: true }] : [{ label: t('btn.okGrout'), run: () => deploy(false, false) }]), ...(pass && lastOne() && nth() < TO_LAY && !job.week && !job.rival && !(it && friday(job)) ? [{ label: t('btn.oneMore'), run: () => { wanted = nth() + 1; deploy(pass, false, nextPiece); } }] : []), { label: t('btn.fix'), run: () => go('bed'), main: !pass }] }));
  };
  /** Je li ispunjen zahtjev koji je stigao usred sprinta. */
  const quarterNow = () => ((Math.round((spun + (laid ? 0 : tile.rot)) / QUARTER) % 2) + 2) % 2;
  const askOk = () => job.ask === 'turn' ? quarterNow() === job.turnTo : job.ask === 'quiet' ? !job.loud : job.ask === 'clean' ? adhesive.mess() < 2 : true;
  /** Fugiranje kod IT-jevca: petak je kocka, a crveni review je dug. */
  const deploy = (pass: boolean, today: boolean, then = toGrout) => {
    if (job.mode === 'it' && !job.deployed) {
      job.deployed = true; if (!pass) job.debt += 2; if (job.ask && !askOk()) job.debt++;
      if (friday(job) && then === toGrout) { if (!today) job.debt++; else if (Math.random() < 0.5) { job.debt += 2; job.fast = true; tell('sms.incident'); } else { job.debt = Math.max(0, job.debt - 1); tell('sms.fridayOk'); } }
    }
    cut(then);
  };
  const undo = () => {
    if (job.mode !== 'it' || phase !== 'bed' || !commit || busy() || !working()) return; if (job.undos <= 0) { note = { text: 'undo.none', till: now + 4 }; sound.click(); return; }
    const c = commit; commit = null; job.undos--; job.debt++; adhesive.load(c.a); ruined = c.ruined; job.loud = c.loud; breakTile(null); Object.assign(tile, { x: c.x, z: c.z, rot: c.rot, y: 0.06, ax: 0, az: 0 }); hits = 0; sound.click(); buzz(20); clips.ready(); go('place'); coverage(); note = { text: 'undo.done', till: now + 4 }; save();
  };
  /** Libela kao unit test: rezultat stigne kad se mjehurić smiri. */
  /** Stavi libelu u smjeru 1 ili 2, ili je makni (0). */
  const setLevel = (n: number) => { levelAxis = n; /* leži uz daljnji ili lijevi rub, da je sredina svake strane slobodna za čekić */ const ox = n === 2 ? -0.55 * PIECE.hx : 0, oz = n === 1 ? (PIECE.hz < 0.12 ? 0.35 : -0.5) * PIECE.hz : 0, /* uski komad: klinovi su uz daljnji rub */ c = Math.cos(tile.rot), s = Math.sin(tile.rot); Object.assign(levelPos, { x: tile.x + c * ox + s * oz, z: tile.z - s * ox + c * oz, rot: tile.rot + (n === 2 ? -Math.PI / 2 : 0) }); sound.setDown(); buzz(10); if (n) { if (job.mode === 'it') { testAt = now + 1.3; rerun = false; } } else testAt = 0; ui.showSlider(!n); };
  const onLevel = (x: number, z: number) => { if (!levelAxis || levelBroken || levelGone || levelHurt > 0.3) return false; const c = Math.cos(levelPos.rot), s = Math.sin(levelPos.rot), dx = x - levelPos.x, dz = z - levelPos.z; return Math.abs(c * dx - s * dz) < 0.2 && Math.abs(s * dx + c * dz) < 0.038; };
  /** Što libela pokazuje: nagib uzduž nje, koja je strana viša gledano iz igračevih očiju, i je li ravno u oba smjera otkad je pločica zadnji put pomaknuta. */
  const holds = (i: number) => job.mode === 'it' ? seen[i].sig === sig() : seen[i].v < 9 && Math.abs(i ? tile.az : tile.ax) <= LIMITS.pro.tilt * 0.7;
  const readLevel = () => {
    const c = Math.cos(levelPos.rot - tile.rot), s = Math.sin(levelPos.rot - tile.rot), v = tile.ax * c - tile.az * s, ok = Math.abs(v) <= LIMITS[job.mode].tilt * 0.7, i = levelAxis - 1; if (ok) seen[i] = { sig: sig(), v: i ? tile.az : tile.ax };
    const wx = Math.cos(levelPos.rot), wz = -Math.sin(levelPos.rot), cy = Math.cos(body.yaw), sy = Math.sin(body.yaw), r = cy * wx - sy * wz, n = sy * wx + cy * wz, wide = Math.abs(r) >= Math.abs(n), k = (wide ? r : n) < 0 ? -v : v;
    return { v: k, ok, both: ok && holds(0) && holds(1), wide, side: t(wide ? k > 0 ? 'side.r' : 'side.l' : k > 0 ? 'side.n' : 'side.f') };
  };
  let testAt = 0, rerun = false; const runTest = () => {
    if (!levelAxis || levelBroken || phase !== 'bed' || !laid || tileBroken) return; const i = levelAxis - 1, v = Math.abs(i ? tile.az : tile.ax), was = green(); tests[i] = { sig: sig(), ok: v <= LIMITS.it.tilt * 0.7 }; const ok = tests[i]!.ok, quiet = rerun; rerun = false; if (quiet && !ok) return; /* nakon udarca javi samo kad prođe, inače uputa kaže kamo dalje */
    note = { text: ok ? 'test.ok' : 'test.bad', till: now + 4.5, v: { a: i ? 'y' : 'x', v: mm(v) } }; if (ok) sound.ding(); else sound.click(); if (was < 2 && green() === 2 && !job.greened) { job.greened = true; if (job.debt) { job.debt--; note = { text: 'hint.refactor', till: now + 4.5 }; } }
  };
  /** Rok, promjene zahtjeva i kašnjenje. */
  const due = () => after() ? groutDue(laidCount()) : DEADLINE;
  const jobStep = (dt: number) => {
    if (ui.open || isShot(phase)) return; job.clock += dt; if (job.mode === 'pro') { if (!job.late && job.clock > due()) { job.late = true; tell('sms.late'); } return; }
    if (testAt && now > testAt) { testAt = 0; runTest(); }
    if (!job.ask && job.clock > job.askAt && !busy() && dropT < 0 && (phase === 'spread' || phase === 'place' || (phase === 'bed' && laid && !tileBroken))) { job.ask = pickAsk(job, phase === 'bed'); if (job.ask === 'turn' && !isSquare()) job.ask = 'clean'; /* odrezani komad stane samo u jednom smjeru */ job.loud = 0; job.turnTo = 1 - quarterNow(); tell(job.ask === 'turn' ? 'sms.askTurn' : job.ask === 'quiet' ? 'sms.askQuiet' : 'sms.askClean'); }
  };
  const finish = () => {
    go('done'); pot.group.visible = false; const it = job.mode === 'it', G = LIMITS[job.mode], s = grout.stats(), okM = s.mean > G.mean, okI = s.min > G.min, okH = s.haze < G.haze, n = [okM, okI, okH].filter(Boolean).length, great = n === 3 && s.mean > G.mean5 && s.haze < G.haze5;
    const okC = !job.late && !job.lates, wrecks = ruined + job.wrecked, stars = clamp(it ? (great ? 5 : n + 1) - interest(job) : 5 - (3 - n) - (n === 3 && !great ? 1 : 0) - (okC ? 0 : 1) - (wrecks > job.placed / 10 ? 1 : 0) - (job.rough > job.placed / 4 ? 1 : 0), 1, job.helped ? 4 : 5);
    if (!groutDone) { groutDone = true; job.uid = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), v => v.toString(16).padStart(2, '0')).join(''); jobs++; best = Math.max(best, stars); if (it) { const r = rank(job); job.xp += stars; if (rank(job) !== r) window.setTimeout(() => tell('sms.promo'), 900); } save(); } if (n === 3) sound.good();
    const extra = it ? [{ label: t('r.debt'), value: `${job.debt}${interest(job) ? ` (−${interest(job)} ★)` : ''}`, ok: job.debt < 2 }, { label: t('r.rank'), value: t(`rank.${rank(job)}`) }] : [{ label: t('r.time'), value: clockText(job.total + job.clock), ok: okC }, ...(job.rough ? [{ label: t('r.rough'), value: `${job.rough} / ${job.placed}`, ok: job.rough <= job.placed / 4 }] : []), ...(wrecks ? [{ label: t('r.ruined'), value: String(wrecks), ok: false }] : [])];
    const { uid, log } = job, work: Job | null = uid && log?.length ? { mode: job.mode, tiles: log, grout: [clamp(s.mean, 0, 1.5), clamp(s.min, 0, 1.5), clamp(s.haze, 0, 1.5)], secs: Math.round(job.total + job.clock), stars, /* narudžbe više nema, ali je server još očekuje u poslu */ order: false, lates: job.lates + (job.late ? 1 : 0), debt: it ? job.debt : 0, wrecks, ...(job.week ? { week: job.week } : {}) } : null, { rival } = job;
    ui.report(() => ({ title: t('r.final'), stars, extra: work && uid ? () => people.result(uid, work, rival) : undefined, quote: t(!okM || !okI ? 'v.gshallow' : !okH ? 'v.ghaze' : great ? 'v.ggreat' : 'v.gok'), rows: [{ label: t('r.placed'), value: String(job.placed) }, { label: t('r.gmean'), value: `${num(s.mean * 100, 0)} %`, ok: okM }, { label: t('r.gmin'), value: `${num(s.min * 100, 0)} %`, ok: okI }, { label: t('r.haze'), value: `${num(s.haze * 100, 0)} %`, ok: okH }, ...extra],
      btns: [{ label: t('btn.new'), run: () => ui.howMany(TO_LAY, wanted, n => { fresh(true); wanted = n; go('spread'); }, reopen), main: true }] }));
  };

  // ---- unos ----
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3(), nd = new THREE.Vector2();
  const aim = (x: number, y: number, h: number) => { nd.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(nd, cam); plane.constant = -h; return ray.ray.intersectPlane(plane, hit) ? hit : null; };
  const offs = () => ptr.touch && phase !== 'place' && phase !== 'bed' && phase !== 'knock' ? 46 : 0;
/** Kanta pod pokazivačem: provjerava se presjek zrake s kružnicama po visini. */
  type Bucket = typeof PROPS.bucket; const spots = () => [PROPS.bucket.x, PROPS.bucket.z, PROPS.water.x, PROPS.water.z, PROPS.pot.x, PROPS.pot.z, PROPS.skip.x, PROPS.skip.z], HOME = spots(); const tubs = (): Bucket[] => pot.group.visible ? [PROPS.bucket, PROPS.water, PROPS.skip, PROPS.pot] : [PROPS.bucket, PROPS.water, PROPS.skip];
  const bucketAt = (x: number, y: number): Bucket | null => { let best: Bucket | null = null, near = 9; for (const B of tubs()) for (let k = 0; k < 7; k++) { const h = aim(x, y, B.h * k / 6); if (h && Math.hypot(h.x - B.x, h.z - B.z) < B.r * (0.8 + 0.2 * k / 6)) { const d = h.distanceTo(cam.position); if (d < near) { near = d; best = B; } } } return best; };
  const placeBuckets = (a: number[]) => { [PROPS.bucket.x, PROPS.bucket.z, PROPS.water.x, PROPS.water.z, PROPS.pot.x = HOME[4], PROPS.pot.z = HOME[5], PROPS.skip.x = HOME[6], PROPS.skip.z = HOME[7]] = a; for (const [o, B] of [[room.bucket, PROPS.bucket], [water.bucket, PROPS.water], [skip.root, PROPS.skip]] as const) o.position.set(B.x, footing(B), B.z); };
  /** Kanta stoji na pločici čim joj dno dodiruje pločicu. */
  const footing = (B: Bucket) => { if (clips.wedged.some(c => Math.hypot(c.x - B.x, c.z - B.z) < B.r * 0.95)) return TOP + 0.016; /* na klinovima stoji malo više */ for (let k = 0; k < 9; k++) { const a = k * Math.PI / 4, q = k < 8 ? B.r * 0.76 : 0; if (laidAt(B.x + Math.cos(a) * q, B.z + Math.sin(a) * q) >= 0) return TOP; } return 0; };
  const overRadio = (x: number, y: number) => { if (radio.broken) return null; nd.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(nd, cam); return ray.intersectObject(room.radio.group, true)[0] ?? null; };
  /** Prst je širi od radija na malom ekranu, pa vrijedi i dodir tik do njega, ali ne kroz kantu koja stoji ispred. */
  const nearRadio = (x: number, y: number) => !bucketAt(x, y) && [[0, 0], [16, 0], [-16, 0], [0, 16], [0, -16]].some(([a, b]) => overRadio(x + a, y + b));
  /** Dodir na radiju: kratak mijenja postaju, a dulji ostaje ono što je i bio (povlačenje pogleda, udarac čekićem). */
  let tapR: { id: number; x: number; y: number; t: number } | null = null;
  const active = new Map<number, { x: number; y: number }>(); let looking = false, pinch = 0;
  /** Pločica u ruci: `park` je čeka dok je miš na izborniku, `off` je razmak od miša ili prsta do sredine. */
  let /** Pomoć koja dovrši pločicu umjesto igrača. */ help: { run: Generator<void>; /** samo jedna faza */ one?: Stage; say: string; wy: number; handOn: boolean; angle: number; g: number } | null = null, park = false, two: { a: number; a0: number; x: number; y: number; d: number; kind: '' | 'twist' | 'look' } | null = null;
  const off = new THREE.Vector3(), held = new THREE.Vector3();
  /** Uhvati pločicu tamo gdje je pokazivač, bez skoka. Vraća false ako pokazivač nije na njoj. */
  /** Pločica ostaje gdje jest, a miš ili prst je dalje vodi od mjesta na kojem je sada. */
  const keepTile = () => { const h = aim(ptr.x, ptr.y, TOP); if (h) off.set(aimP.x - h.x, 0, aimP.z - h.z); park = false; };
  let tapT = 0, onTile = false;
  const grabTile = () => { const h = aim(ptr.x, ptr.y, TOP); if (!h || Math.hypot(h.x - tile.x, h.z - tile.z) > Math.max(PIECE.hx, PIECE.hz) * 1.1) return false; off.set(aimP.x - h.x, 0, aimP.z - h.z); park = false; return true; };
  const setPos = () => { if (help) return; const onR = phase === 'bed' && !wiping ? overRadio(ptr.x, ptr.y) : null; if (onR) { const g = room.radio.group.position; aimP.set(clamp(onR.point.x, g.x - 0.1, g.x + 0.1), 0, clamp(onR.point.z - 0.02, g.z - 0.02, g.z + 0.02)); return; } const h = aim(ptr.x, ptr.y - offs(), phase === 'spread' && !wiping ? 0 : TOP); if (h) { aimP.copy(h); if (phase === 'place') aimP.add(off); aimP.x = clamp(aimP.x, 0.03, 2.3); aimP.z = clamp(aimP.z, 0.03, HALL.end - 0.2); } };
  const working = () => !ui.open && !isShot(phase);
  const turn = (dx: number, dy: number) => { body.yaw = clamp(body.yaw + dx, -2.4, 2.4); body.pitch = clamp(body.pitch + dy, -1.45, 0.6); };
  /** Koliko povlačenje okreće pogled; palac na mobitelu ima malo mjesta pa okreće brže. */
  const lookK = () => (eyeOn || eyeHeld ? 2.8 : 1.6) * (settings.grab ? 1 : -1);
  /** Nagni se bliže onome što gledaš, ili se odmakni. */
  const leanIn = (m: number) => { drift.set(0, 0, 0); const f = cam.getWorldDirection(new THREE.Vector3()), nh = clamp(body.h + f.y * m, 0.3, 1.5), k = f.y ? (nh - body.h) / f.y : 0; body.h = nh; body.x += f.x * k; body.z += f.z * k; };
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    sound.start(); active.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { canvas.setPointerCapture(e.pointerId); } catch { /* sintetički događaj */ }
    tapR = e.pointerType !== 'mouse' && active.size === 1 && working() && !lift && !dunk && !haul && !pick && nearRadio(e.clientX, e.clientY) ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
    if (e.button === 2 || e.button === 1 || active.size > 1 || eyeOn || eyeHeld) {
      // drugi prst: vrati pločicu ako ju je prvi tek dotaknuo, pa čekaj je li to okret ili pogled
      if ((phase === 'place' && dropT < 0 || canWrist()) && active.size === 2 && !eyeOn && !eyeHeld) { if (phase === 'place' && ptr.down && ptr.touch && now - ptr.t0 < 0.4 && ptr.moved < 16) { aimP.copy(held); hp.x = held.x; hp.z = held.z; } if (phase === 'place') park = true; const [p, q] = [...active.values()], a = Math.atan2(q.y - p.y, q.x - p.x); two = { a, a0: a, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, d: Math.hypot(p.x - q.x, p.y - q.y), kind: '' }; } else two = null;
      looking = true; ptr.down = false; pinch = 0; ui.power(0, 0, 0); return;
    }
    if (!working() || nip || help) return; if (tapR && (phase !== 'bed' || wiping) && mix?.mode !== 'stir') return;
    if (dunk) { if (dunk.t > 2.6) endDunk(); return; } if (rest) {
      if (rest.kind === 'smoke') rest.stop = true;
      if (eat?.mode === 'bite' && eat.beat > 0 && eat.beat < 3 && !food.eaten) { const T = bar.things.gablec, h = aim(e.clientX, e.clientY, 0.03), L = h && Math.hypot(h.x - body.x, h.z - body.z) < 1.3 ? landing(T, h.x, h.z) : null; if (L?.ok) { eat.put = { x: L.x, z: L.z }; eat.stop = true; } return; }
      if (calm()) { const k = overThing(e.clientX, e.clientY, e.pointerType === 'touch'); if (k) pendT = { T: bar.things[k], x: e.clientX, y: e.clientY, id: e.pointerId, t: e.timeStamp, touch: e.pointerType === 'touch' }; }
      return;
    }
    if (saw) { const h = aim(e.clientX, e.clientY, 0.03); if (h) saw.off = rez.z - (h.z - rez.group.position.z); }
    if (mix || saw) { Object.assign(ptr, { x: e.clientX, y: e.clientY, down: true, id: e.pointerId, moved: 0, t0: now, touch: e.pointerType === 'touch', over: true }); return; }
    if (pick) { Object.assign(ptr, { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', over: true }); setPos(); pickAt(); return; }
    if (!busy() && phase !== 'place' && !lift && !haul && egg(e.clientX, e.clientY)) return;
    const pz = busy() || phase === 'place' ? null : overThing(e.clientX, e.clientY, e.pointerType === 'touch'); if (pz) { Object.assign(ptr, { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', over: true }); pendT = { T: bar.things[pz], x: e.clientX, y: e.clientY, id: e.pointerId, t: e.timeStamp, touch: e.pointerType === 'touch' }; return; }
    if (fish) { if (fish.stage === 'look' && fish.t > 0.3) { const h = aim(e.clientX, e.clientY, 0.01); if (h) fishPut(h.x, h.z); } return; }
    if (dump) { dump.stop = true; return; } if (!busy() && overHeap(e.clientX, e.clientY)) { Object.assign(ptr, { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', over: true }); pendH = { x: e.clientX, y: e.clientY, id: e.pointerId }; return; }
    const pf = overLoose(e.clientX, e.clientY, e.pointerType === 'touch'); if (pf) { Object.assign(ptr, { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', over: true }); pendF = { b: pf, x: e.clientX, y: e.clientY, id: e.pointerId }; return; }
    const kb = phase === 'place' || lift || haul ? null : bucketAt(e.clientX, e.clientY); if (kb) { Object.assign(ptr, { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', over: true }); pend = { B: kb, x: e.clientX, y: e.clientY, id: e.pointerId }; return; }
    const onR = phase !== 'bed' || wiping ? overRadio(e.clientX, e.clientY) : null; if (onR) { useRadio(room.radio.group.worldToLocal(onR.point.clone()).x > 0.012 ? 'next' : 'power'); return; }
    Object.assign(ptr, { x: e.clientX, y: e.clientY, down: true, id: e.pointerId, moved: 0, t0: now, touch: e.pointerType === 'touch', over: true });
    if (phase === 'place' && dropT < 0) {
      aimP.x = tile.x; aimP.z = tile.z; held.copy(aimP); onTile = grabTile(); keepTile(); /* vuče se od bilo kuda, pa ruka ne mora zaklanjati pločicu */
    }
    setPos(); miss = phase !== 'place' && !within(aimP.x, aimP.z); if (miss) tooFar(); else nearNow(); if (!miss && ptr.touch) { hp.x = aimP.x; hp.z = aimP.z; if (phase === 'bed' && !wiping && radio.under(hp.x, hp.z, 0.03)) hp.y = Math.max(hp.y, radio.top + 0.03); /* čekić dođe odozgo, a ne kroz kućište */ prev.copy(hp); }
  });
  canvas.addEventListener('pointermove', e => {
    const a = active.get(e.pointerId), dx = a ? e.clientX - a.x : 0, dy = a ? e.clientY - a.y : 0; if (a) { a.x = e.clientX; a.y = e.clientY; }
    if (help && !looking) { ptr.x = e.clientX; ptr.y = e.clientY; ptr.over = true; return; }
    if (pick && !looking && e.buttons & 1) { Object.assign(ptr, { x: e.clientX, y: e.clientY, over: true }); setPos(); pickAt(0.012); return; } /* povlačenjem se odabere više komada zaredom */
    if (looking && a && two && (phase === 'place' || canWrist())) {
      if (active.size === 2) {
        const [p, q] = [...active.values()], n = Math.atan2(q.y - p.y, q.x - p.x), wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v)), x = (p.x + q.x) / 2, y = (p.y + q.y) / 2, d = Math.hypot(p.x - q.x, p.y - q.y);
        if (!two.kind) { if (Math.abs(wrap(n - two.a0)) * d / 2 > 9) two.kind = 'twist'; else if (Math.hypot(x - two.x, y - two.y) > 16 || Math.abs(d - two.d) > 20) two.kind = 'look'; }
        if (two.kind === 'twist') { const w = wrap(n - two.a) / REST; if (phase === 'place') spin(-w); else turnHand(w); } two.a = n;
      }
      if (two.kind !== 'look') return;
    }
    if (looking && a) {
      const k = cam.fov * REST / innerHeight / active.size; if (!isShot(phase)) { const m = active.size > 1 ? 1 : lookK(); turn(dx * k * m, dy * k * m); }
      if (active.size === 2) { const [p, q] = [...active.values()], d = Math.hypot(p.x - q.x, p.y - q.y); if (pinch && !isShot(phase)) leanIn((d - pinch) * 0.0022); pinch = d; } return;
    }
    if (pendT && e.pointerId === pendT.id) { ptr.x = e.clientX; ptr.y = e.clientY; if (!carry && Math.hypot(ptr.x - pendT.x, ptr.y - pendT.y) > (pendT.touch ? 12 : 8)) startCarry(pendT.T, pendT.x, pendT.y); if (carry) carryTo(ptr.x, ptr.y); return; }
    if (pendH && e.pointerId === pendH.id) { if (Math.hypot(e.clientX - pendH.x, e.clientY - pendH.y) < 9) return; pendH = null; Object.assign(ptr, { x: e.clientX, y: e.clientY, down: true, id: e.pointerId, moved: 9, t0: now, over: true }); setPos(); return; }
    if (pendF && e.pointerId === pendF.id) { if (Math.hypot(e.clientX - pendF.x, e.clientY - pendF.y) < 9) return; pendF = null; Object.assign(ptr, { x: e.clientX, y: e.clientY, down: true, id: e.pointerId, moved: 9, t0: now, over: true }); setPos(); return; } /* povlačenje preko komada je potez gleterom */
    if (pend && e.pointerId === pend.id) { ptr.x = e.clientX; ptr.y = e.clientY; if (!haul && Math.hypot(ptr.x - pend.x, ptr.y - pend.y) > 9) startHaul(pend.B, pend.x, pend.y); if (haul) { const h = aim(ptr.x, ptr.y, haul.B.h); if (h) haul.to.copy(h).add(haul.off); } return; }
    if (ptr.down && e.pointerId !== ptr.id) return;
    if (phase === 'place' && !ptr.down) { ptr.x = e.clientX; ptr.y = e.clientY; ptr.over = true; ptr.touch = e.pointerType === 'touch'; return; } /* pločica miruje dok je ne uhvatiš klikom ili prstom */
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.over = true; ptr.touch = e.pointerType === 'touch'; ptr.moved += Math.hypot(dx, dy); setPos();
    if (phase === 'bed' && ptr.down && !miss && !wiping && ptr.moved > 10 && laid && !tileBroken && !clips.tight.length) {
      // sitno guranje: pločica prati ruku u omjeru 1:6, a kad je daleko od mjesta ide s rukom
      const k = clamp(measure().joint / 0.01, 0.16, 1) * cam.position.y * 2.2 * Math.tan(cam.fov * REST / 2) / innerHeight, c = Math.cos(body.yaw), s = Math.sin(body.yaw), ex = dx * k, ez = dy * k * 1.3; if (!riding) { tile.x += c * ex + s * ez; tile.z += -s * ex + c * ez; clampTile(); } nudged = true;
    }
  });
  let nudged = false;
  const up = (e: PointerEvent) => {
    active.delete(e.pointerId); const seen = looking; if (looking && !active.size && !eyeHeld) { looking = false; two = null; }
    if (tapR && e.pointerId === tapR.id) { const r = tapR; tapR = null; if (e.type === 'pointerup' && e.timeStamp - r.t < (phase === 'bed' && !wiping ? 260 : 450) && Math.hypot(e.clientX - r.x, e.clientY - r.y) < 14) { if (ptr.down && ptr.id === r.id) { ptr.down = nudged = false; ui.power(0, 0, 0); } useRadio('next'); return; } }
    if (pendT && e.pointerId === pendT.id) {
      const { T, t: t0 } = pendT; pendT = null; if (carry) { carry.done = true; return; } if (calm() && e.type === 'pointerup') { if (eat && !T.gone) { if (T.key === 'beer' && !noBeer()) eatGo('beer'); else if (T.key === 'slices' && bar.slices.left) eatGo('slice'); else if (T.key === 'gablec' && !food.eaten) eatGo('bite'); } return; } if (seen || !working() || busy() || e.type === 'pointercancel') return;
      // čekić u ruci: kratak klik je pauza, a duži je udarac
      if (tool === hammer && e.timeStamp - t0 > 280) { if (!within(T.p.x, T.p.z)) { tooFar(); return; } blow = { T, power: clamp((e.timeStamp - t0) / 900, 0.1, 1), at: now + 0.3 }; return; } if (T.key === 'krpa') { if (rag.burning) startDouse(); else takeRag(); return; } startRest(T.key === 'cigs' ? 'smoke' : T.key === 'btl' ? 'drink' : T.key === 'gablec' || T.key === 'beer' || T.key === 'slices' ? 'food' : 'gem'); if (T.key === 'beer' && !noBeer()) eatGo('beer'); if (T.key === 'slices') eatGo('slice'); return;
    }
    if (pendH && e.pointerId === pendH.id) { pendH = null; if (!seen && working() && e.type === 'pointerup') startDump(); return; }
    if (pendF && e.pointerId === pendF.id) { const { b } = pendF; pendF = null; if (!seen && working() && e.type === 'pointerup') startFish(b); return; }
    if (pend && e.pointerId === pend.id) { const { B } = pend; pend = null; if (haul) { haul.done = true; return; } if (seen || !working() || e.type === 'pointercancel') return; if (B === PROPS.water) { if (wiping || phase === 'wash') rinse(); else bathe(); } else if (B === PROPS.pot) dip(); else if (B === PROPS.skip) startDump(); else if (phase === 'spread' && !wiping) scoop(); return; }
    if (seen || !ptr.down || e.pointerId !== ptr.id) return; ptr.down = false; ui.power(0, 0, 0); if (miss) { miss = nudged = false; save(); return; }
    if (!working() || e.type === 'pointercancel') { nudged = false; return; }
    if (mix || pick || rest || nip) return; if (phase === 'knock') { const c = clips.near(aimP.x, aimP.z, ptr.touch ? 0.09 : 0.06); if (c) { if (ptr.moved < 24 && !kicks.includes(c)) kicks.push(c); } else if (ptr.moved < 14) strike(clamp((now - ptr.t0) / 0.9, 0.1, 1), hp.x, hp.z); } else if (phase === 'place') {
      // puštanje nikad ne spušta pločicu; za to su gumb, Enter i dvoklik na nju
      const tap = onTile && ptr.moved < 9 && now - ptr.t0 < 0.35; park = true; if (tap && tapT && now - tapT < 0.55) { tapT = 0; drop(); } else tapT = tap ? now : 0;
    } else if (phase === 'bed' && laid && !wiping) { if (!nudged && now - ptr.t0 < 0.22 && onLevel(hp.x, hp.z)) setLevel(0); /* kratak klik je pokupi, a duži je udarac */ else if (nudged) { adhesive.squeeze(tile); info = adhesive.info(tile); nudged = false; } else { strike(clamp((now - ptr.t0) / 0.9, 0.1, 1), hp.x, hp.z); lastTap.set(hp.x, hp.z); if (levelAxis && job.mode === 'it') { testAt = now + 0.9; rerun = true; } } } else if (phase === 'spread') coverage();
    save();
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', e => {
    if (ptr.down || help) return; ptr.over = false;
  });
  // zglob: na početku gleter stoji ravno, za potez od gore prema dolje; namješten okret ostaje isti kroz cijeli potez, a može se mijenjati i dok ruka vuče; u načinu Auto alat sam prati potez
  const path = new Stroke(); /** lim je prešao na gotovu pločicu */ let climbed = false;
  /** Rub gotove pločice vodi gleter kao u stvarnosti: lim se nasloni na nju. Tko ga gurne dalje, popne se i zamaže je. */
  const edgeGuide = (g: THREE.Vector3) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), half = BLADE / 2 + 0.006, on = (u: number, n = 0) => laidAt(g.x + c * u - s * n, g.z + s * u + c * n) >= 0;
    const deep = (e: number) => { for (let d = 0.09; d >= 0; d -= 0.0025) if (on(e * (half - d))) return d + 0.0025; return 0; }, a = deep(1), b = deep(-1), k = climbed ? 0.03 : 0.085;
    climbed = Math.max(a, b) > k; if (climbed) { if (Math.min(a, b) > k || on(0)) { for (let d = 0.0025; d <= 0.03; d += 0.0025) for (const e of [1, -1]) if (!on(0, e * d) && !on(half - 0.06, e * d) && !on(0.06 - half, e * d)) { g.x -= s * e * d; g.z += c * e * d; climbed = false; return; } } return; }
    const m = a && b ? (b - a) / 2 : b - a; g.x += c * m; g.z += s * m;
  };
  /** Crta na podu: ovdje će lim sjesti. Narančasta je kad bi zamazao gotovu pločicu. */
  const mark = new THREE.Group(), markMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false }); for (const [w, d, x] of [[BLADE, 0.006, 0], [0.005, 0.2, BLADE / 2], [0.005, 0.2, -BLADE / 2]] /* stranice pokazuju i kuda će lim proći */) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), markMat); m.rotation.x = -Math.PI / 2; m.position.x = x; m.renderOrder = 4; mark.add(m); } mark.visible = false; scene.add(mark);
  /** Žuti krug na podu: ondje fuga još najviše fali. */
  /** Okvir u veličini pločice: žuti je mjesto na koje ide, a drugi pokazuje gdje bi sada sjela. */
  const outline = (color: number, wide: number, over: boolean) => { const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, depthTest: !over }), bars = [0, 1, 2, 3].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); m.rotation.x = -Math.PI / 2; m.renderOrder = over ? 4 : 3; g.add(m); return m; }); g.visible = false; scene.add(g); return { g, mat, fit: () => { const { hx, hz } = PIECE; bars.forEach((m, i) => { const s = i % 2 ? 1 : -1; if (i < 2) { m.scale.set(hx * 2, wide, 1); m.position.set(0, 0, s * (hz - wide / 2)); } else { m.scale.set(wide, hz * 2, 1); m.position.set(s * (hx - wide / 2), 0, 0); } }); } }; };
  const spot = outline(0xffc21a, 0.007, false), shade = outline(0xffffff, 0.006, true);
  const showFrames = () => {
    const on = settings.assist && !help && working() && !busy() && !wiping; spot.g.visible = on && (phase === 'spread' || phase === 'place' && dropT < 0); if (spot.g.visible) { spot.fit(); spot.g.position.set(TARGET[0], phase === 'spread' ? 0.0015 : 0.012, TARGET[1]); }
    shade.g.visible = on && phase === 'place' && dropT < 0; if (!shade.g.visible) return; shade.fit(); shade.g.position.set(tile.x, TOP + 0.001, tile.z); shade.g.rotation.y = tile.rot;
    const { hx, hz } = PIECE, c = Math.cos(tile.rot), s = Math.sin(tile.rot); let over = false; for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { const x = u * (hx - 0.002), z = v * (hz - 0.002); if (laidAt(tile.x + c * x + s * z, tile.z - s * x + c * z) >= 0) over = true; }
    shade.mat.color.set(homed() ? 0x7be05a : over ? 0xff7a1a : 0xffffff);
  };
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.036, 0.045, 40), new THREE.MeshBasicMaterial({ color: 0xffc21a, transparent: true, opacity: 0.9, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.visible = false; scene.add(ring);
  let handOn = true, stroked = false, wy = 0, /* nagib ramena za teške okrete */ dip3 = 0, armYaw3 = 0, wrDir = 0, wrT = 0; const TURN: [number, number] = [WRIST[0] * REST, WRIST[1] * REST], /* pola kruga pokrije svaki smjer oštrice, a desna ruka je cijelo vrijeme na svojoj strani i nikad ne mora prehvatiti */ wrNow = () => clamp(handOn ? wy : yaw + body.yaw, ...TURN);
  const canWrist = () => working() && !busy() && ((phase === 'spread' && !wiping) || phase === 'grout');
  /** Okret gletera u stupnjevima kako ga igrač vidi: 0 je ravno ispred njega, udesno je pozitivno. Broj se mijenja samo kad ga mijenja igrač. */
  const turnHand = (deg: number, set = false) => { if (!canWrist()) return; const v = clamp(set ? deg * REST : wrNow() + deg * REST, ...TURN); handOn = true; wy = v; };
  /** Smjer poteza zaglađen na nekoliko centimetara, da sitno drhtanje ruke ne vrti alat. Naprijed i natrag je isti smjer, pa se zbraja dvostruki kut. */
  const course = { c: 1, s: 0 }, along = (x: number, z: number, d: number, fit: (v: number) => number) => {
    const k = Math.exp(-d / 0.04), q = d * d; course.c = course.c * k + (1 - k) * (z * z - x * x) / q; course.s = course.s * k - (1 - k) * 2 * x * z / q;
    // od dva moguća okreta uzmi onaj koji zapešće može, a kad su podjednaki ostani na istoj strani
    const t = Math.atan2(course.s, course.c) / 2, u = t > 0 ? t - Math.PI : t + Math.PI, cost = (v: number) => Math.abs(fit(v) - v) + 0.35 * Math.abs(v - yaw); return fit(cost(t) <= cost(u) ? t : u);
  };
  const holdHand = (d: number) => { wrDir = d; wrT = 0; if (d) turnHand(d * 1.5); };
  const wristStep = (dt: number) => { if (wrDir) { wrT += dt; if (wrT > 0.2) turnHand(wrDir * dt * Math.min(80, 25 + 110 * (wrT - 0.2))); } };
  ui.onWrist = { hold: d => holdHand(d), set: v => turnHand(v, true), turn: v => { if (phase === 'place') spin(-v * 0.3); else turnHand(v); }, auto: () => { if (!canWrist()) return; if (handOn) handOn = false; else turnHand(0); wrDir = 0; sound.click(); note = { text: handOn ? 'hint.hand' : 'hint.auto', till: now + 4 }; } };
  const dial = (d: number) => { if (phase === 'spread') go2(clamp(angle + d * 3, 30, 85)); else if (phase === 'grout') go2(clamp(gAngle + d * 4, 15, 85));  };
  const go2 = (v: number) => { const i = ui.root.querySelector<HTMLInputElement>('.slider.tool input')!; i.value = String(v); i.dispatchEvent(new Event('input')); };
  let volD = 0; canvas.addEventListener('wheel', e => { e.preventDefault(); if (isShot(phase)) return; const d = clamp((e.deltaY || e.deltaX) * (e.deltaMode ? 33 : 1), -120, 120); if (phase !== 'place' && working() && !radio.broken && overRadio(e.clientX, e.clientY)) { volD += e.deltaMode ? 100 * Math.sign(d) : d; if (Math.abs(volD) >= 40) { useRadio(volD < 0 ? 'up' : 'down'); volD = 0; } return; } if (help) return; // nad radijem mijenja glasnoću, a inače okreće ono što držiš; uz Ctrl, desnu tipku ili štipanje na podlozi naginje te bliže
    if (e.ctrlKey || e.metaKey || e.buttons & 2) leanIn(-d * (Math.abs(d) < 30 ? 0.0028 : 0.0007)); else if (phase === 'place') spin(-d * (e.shiftKey ? 0.001 : 0.005)); else if (canWrist()) { if (e.shiftKey) dial(-d / 100); else turnHand(d * 0.06); } else leanIn(-d * 0.0007); }, { passive: false });
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && !isShot(phase)) ui.close(); if ((e.target as HTMLElement).matches?.('input,select') && e.key.startsWith('Arrow')) return;
    if (!working() || help) return; if (e.key === 'Enter' && phase === 'place' && !(e.target as HTMLElement).matches?.('button,input,select,a')) { e.preventDefault(); if (!e.repeat) drop(); return; } if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (!e.repeat) undo(); return; } if (e.code === 'KeyQ' || e.code === 'KeyE') { const d = e.code === 'KeyQ' ? 1 : -1; if (phase !== 'place' && phase !== 'bed') { if (e.shiftKey) dial(d); else if (!e.repeat) holdHand(-d); } else if (!e.repeat) { if (e.shiftKey && phase === 'place') quarter(d); else { spinDir = d; spinT = 0; spin(d * 0.1); } } return; } keys.add(e.code);
  });
  addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'KeyQ' || e.code === 'KeyE') spinDir = wrDir = 0; }); addEventListener('blur', () => { keys.clear(); spinDir = wrDir = 0; });
  ui.onEye = {
    down: () => { if (!working() || haul || pend) return false; sound.start(); eyeHeld = looking = true; look.x = look.y = 0; two = null; pinch = 0; ptr.down = false; ui.power(0, 0, 0); return true; },
    move: (x, y) => { look.x = x; look.y = y; },
    up: tap => { eyeHeld = false; look.x = look.y = 0; if (!active.size) looking = false; if (tap) { eyeOn = !eyeOn; sound.click(); } },
  };
  ui.onPad = (x, y) => { pad.x = x; pad.y = y; };
  document.addEventListener('visibilitychange', () => { sound.pause(document.hidden); if (document.hidden) save(); });

  // ---- sučelje ----
  const reopen = () => { if (phase === 'report') report(); else if (phase === 'done') finish(); };
  const settingsChanged = () => { void write('settings', settings).then(ok => { canSave = ok; }); sound.on = settings.sound; if (settings.radio && radio.broken) { radio.repair(); sound.radioNew(); save(); } sound.radio = settings.radio; sound.station = settings.station; sound.volume = settings.volume; ui.padOn = settings.pad; };
  /** Zvučnik pali i gasi, skala i gumbi mijenjaju postaju. */
  const useRadio = (what: 'power' | 'next' | 'prev' | 'up' | 'down') => { if (what === 'up' || what === 'down') { const v = clamp(Math.round(settings.volume * 10 + (what === 'up' ? 1 : -1)) / 10, 0, 1); menuTill = now + 5; if (v === settings.volume) return; settings.volume = v; if (!settings.radio && what === 'up') settings.radio = true; sound.tick(); settingsChanged(); return; } sound.click(); if (settings.radio && what !== 'power') settings.station = ORDER[(ORDER.indexOf(settings.station) + (what === 'next' ? 1 : ORDER.length - 1)) % ORDER.length]; else settings.radio = !settings.radio; menuTill = now + 5; settingsChanged(); };
  let menuTill = 0; ui.onRadio = useRadio;
  /** Izbornik iskoči iznad radija kad mu se približi ruka ili pokazivač. */
  const radioMenu = () => {
    const p = room.radio.group.position, ok = working() && phase !== 'title' && !radio.broken && !lift && (!ptr.down || !!help);
    if (ok && (!help && Math.hypot(hp.x - p.x, hp.z - p.z) < 0.27 && tool || ptr.over && !ptr.touch && overRadio(ptr.x, ptr.y) || ui.onMenu)) menuTill = Math.max(menuTill, now + 0.7);
    if (!ok || now > menuTill) { ui.radioMenu(null); return; }
    v1.set(p.x, p.y + 0.12, p.z).project(cam); const s = sound.radioState, st = STATIONS[settings.station], name = st.name || t('w.radio');
    ui.radioMenu({ volume: settings.volume, x: (v1.x + 1) / 2 * innerWidth, y: (1 - v1.y) / 2 * innerHeight, on: settings.radio, name, sub: !settings.radio ? t('s.off') : settings.station !== 'game' && s.lost ? t('s.lost') : settings.station !== 'game' && !s.playing ? t('s.tuning') : st.place || t('s.offline') });
  };
  ui.consent = { get: () => settings.consent, set: v => {
    // bez pristanka radio svira glazbu iz igre; stanicu tada pali samo igrač
    const first = !settings.consent; settings.consent = v; settings.count = v === 'all'; if (v === 'min') settings.station = 'game'; else { if (!first && settings.station === 'game') settings.station = 'max'; void countVisit(() => ui.setCount(visits())); } settingsChanged(); sound.allow = true;
  } };
  sound.onLost = () => { ui.sms(t('sms.noRadio')); smsAt = now + lull(); };
  ui.onTop.calc = () => ui.calculator(); ui.onTop.settings = () => ui.settings(settings, canSave, settingsChanged, () => { void remove('game'); saved = undefined; best = jobs = 0; fresh(); phase = 'title'; sound.playing = false; ui.setCount(visits()); ui.showTitle(false, title); }, phase === 'title' ? null : () => ui.modes(m => { fresh(); setJob(career(m)); stand('work'); ui.showHud(); go('spread'); save(); }), phase === 'title' ? null : askLeave);
  onLang(() => { redrawLabels(); ui.refreshTitle(); if (phase === 'spread' || phase === 'place' || phase === 'bed') { const s = ui.root.querySelector('.slider.tool span'); if (s) s.textContent = t(phase === 'spread' ? 'g.angle' : 'g.rot'); } });
  /** Je li majstor upravo otišao s gradilišta i treba li ga netko dočekati kad se vrati. */ let left = false, welcome = false; await inbox.load(); let saved = await read<SaveGame>('game'); if (saved?.v !== 2) saved = undefined;
  /** Ustani i idi: posao se spremi, a na početnoj čeka „Nastavi”. */
  const walkOff = () => {
    const g = save(); if (g) saved = structuredClone(g); left = true; endDunk(); /* započeti pokret se prekida */ if (lift) { lift = null; hairline.visible = threads.visible = heldPrint.visible = backTile.visible = false; person.grip.k = 0; } haul = pend = back = null; pendT = blow = null; scoopT = -1; hangUp(); callAt = Infinity; people.cast.stop(); keys.clear(); sound.scrape(0, 0); sound.kneePop(); sound.grunt(0.4);
    fresh(); note.till = 0; phase = 'title'; sound.playing = false; setJargon(false); filmCut('spread'); film.fade = 0; post.fade = 1; ui.setCount(visits()); ui.showTitle(!!saved, title);
  };
  const askLeave = () => ui.quit(phase === 'done' ? t('quit.done') : inbox.next(job.mode === 'it' ? 'quit.it' : 'quit.story'), [t(canSave ? 'quit.saved' : 'quit.nosave'), ...(people.cast.on ? [t('quit.live')] : [])], walkOff);
  ui.onTop.quit = askLeave;
  const title = {
    start: () => ui.modes(m => ui.howMany(TO_LAY, wanted, n => title.begin(m, n), title.start)),
    begin: (m: Mode, n = wanted) => { sound.playing = true; sound.start(); persist(); filmEnd(); fresh(); wanted = n; setJob(career(m)); ui.showHud(); go('spread'); hello = true; smsAt = now + 2.5; phoneOn(); },
    cont: () => {
      const g = saved; if (!g) { title.start(); return; } sound.playing = true; sound.start(); persist(); filmEnd(); fresh(); setJob(g.career ? { ...career(g.career.mode), ...g.career, seen: g.career.seen } : { ...career('pro'), seen: undefined }); ({ load, angle, age, hits, cracked, best, jobs, laid, levelBroken, ruined } = g);
      // igra spremljena dok se slagala samo jedna pločica: ta je pločica deveta na podu
      const late = g.phase === 'grout' || g.phase === 'wash' || g.phase === 'done', F = g.floor ?? { n: START + (late ? 1 : 0), want: 1, poses: late ? [[START, g.tile.x, g.tile.z, g.tile.rot, g.tile.y, g.tile.ax, g.tile.az, g.turn ?? 0]] : [], props: [0.3, 1.12, 2.2, 0.98] }; if (!g.floor) { g.laidBroken = g.laidBroken.map(i => i < 5 ? i : i + 1); g.laidHits = g.laidHits?.map(q => ({ ...q, i: q.i < 5 ? q.i : q.i + 1 })); if (late) { g.phase = 'grout'; g.turn = 0; job.placed = 1; } }
      wanted = F.want; setFloor(F.n); for (const [i, x, z, rot, y, ax, az, turn] of F.poses) { poses.set(i, { x, z, rot, y, ax, az, turn }); putTile(i, poses.get(i)!); } moveProps(F.props); floorSync(false); adhesive.load(g.adhesive); Object.assign(tile, g.tile); setTurn(g.turn ?? 0); breakTile(g.tileBroken); [sawn, sawGap] = g.cut ?? [g.phase === 'place' || g.phase === 'bed' ? PIECE.i : -1, EDGE_GAP]; if (g.buckets && g.buckets.length >= 4) placeBuckets(g.buckets); if (g.radioBroken) { radio.smash(g.radioBroken); radio.settle(); sound.radioGone(); } level.setBroken(levelBroken); for (const i of g.laidBroken) { const { i: _, ...b } = g.laidHits?.find(q => q.i === i) ?? { i, x: 0, z: 0, seed: (i + 1) * 0.137 }; breakLaid(i, b); } grout.restore(g.grout); pot.fill(g.grout.pot ?? 1.4); if (g.mortar) mortar.load(g.mortar); bedRatio = g.bedRatio ?? 1; loadRatio = g.loadRatio ?? 1; bedL = 0.6; consistency(); drunk = g.drunk ?? 0; bottleLook(); if (g.bar) { bar.turn = g.bar.turn; g.bar.at.forEach((q, i) => { const T = things[i]; if (T && !q.length) bar.sendHome(T.key); else if (T) { T.on = !!q[0]; [T.x, T.z, T.rot] = [q[1], q[2], q[3]]; } }); bar.wine.litres = g.bar.wine; bar.w = g.bar.w; bar.m = g.bar.m; if (g.bar.beer) { bar.beer.litres = g.bar.beer[0]; bar.opened = !!g.bar.beer[1]; bar.kaj.cap.visible = !bar.opened; } bar.setSlices(g.bar.slices ?? SLICES); if (g.bar.slices === undefined) { placeThings(); const T = bar.things.slices, S = PROPS.stack, L = landing(T, S.x + T.x, S.z + T.z); if (L.ok) { T.on = L.on; T.x = L.on ? L.x - S.x : L.x; T.z = L.on ? L.z - S.z : L.z; } } bar.grease.load(g.bar.grease); loadRag(g.bar.rag); if (g.bar.food) food.load(g.bar.food); else { /* starija igra: gablec stane gdje ima mjesta */ placeThings(); for (const k of ['gablec', 'beer'] as const) { const T = bar.things[k], S = PROPS.stack, L = landing(T, S.x + T.x, S.z + T.z); T.x = L.x - S.x; T.z = L.z - S.z; putThing(T); } } } clips.load(g.clips, g.phase === 'place' || g.phase === 'bed'); placeThings(); strew(late ? [] : g.old); hello = false; for (let i = 0; i + 2 < (g.stubs?.length ?? 0); i += 3) addStub(g.stubs![i], g.stubs![i + 1], g.stubs![i + 2]); for (const b of g.skip ?? []) { tipped.push(b); for (const m of pieces(shatter(b, glaze))) { underside(m); skip.add(m, true); } } if (g.rubble) loadRubble(g.rubble, g.tileBroken, g.gone ?? []); grime = g.grime ?? 0; room.sack.left = g.sack ?? SACK; const l = laid;
      ui.showHud(); coverage(); const p = g.phase as Phase; if (p === 'done') { groutDone = true; finish(); } else { go(p); if (left || Date.now() - g.at > 6e5) { welcome = true; smsAt = now + 2.5; } left = false; phoneOn(); laid = l; if (l) { info = adhesive.info(tile); riding = ledge(tile).length > 0; } }
    },
  };
  // ---- drugi ljudi: ljestvica, tjedni zadatak, izazovi i gledanje uživo ----
  /** Što majstor stvarno čuje s radija; gledatelji slušaju isto. */
  const heard = () => { const r = sound.radioState; return !settings.sound || !r.on ? '' : r.lost ? 'game' : r.station; };
  const net = new Online(), people = new People(ui, net, canvas, { play: (n, extra) => ui.modes(m => { title.begin(m, n); Object.assign(job, extra); save(); }), ding: () => { sound.ding(); smsAt = Math.max(smsAt, now + 12); }, calm: () => { save(); },
    hear: o => sound.hear(o), mayHear: () => settings.consent === 'all' && settings.sound, playing: () => phase !== 'title' && !document.hidden && !ui.covered });
  net.on(() => { ui.people = net.up ? { board: () => people.board(), master: () => people.master(), air: () => people.air(), airLabel: () => people.airLabel(), label: () => net.hello?.live ? t('net.boardLive', { n: net.hello.live }) : t('net.board') } : null; ui.refreshTitle(); if (net.up && net.hello?.gold && net.hello.gold === net.id && !golden) { golden = true; gild(); } });
  let messV = 0, messAt = 0; const messNow = () => { if (now > messAt) { messV = adhesive.mess(); messAt = now + 0.35; } return messV; };
  /** Pogled prati ono što ruke rade, a tijelo se okrene samo djelomično. */
  /** Pogled prati točku. Strana na koju se glava okrenula ostaje ista i kad je točka iza leđa; inače bi skakao lijevo-desno bez kraja. */
  const watch = (p: THREE.Vector3, yaw0: number, turnK: number, dt: number) => { const dx = p.x - cam.position.x, dy = p.y - cam.position.y, dz = p.z - cam.position.z, k = 1 - Math.exp(-dt * 4.5); const now0 = clamp((body.yaw - yaw0) / turnK, -1, 1), off0 = Math.atan2(-dx, -dz) - yaw0 - now0, dy0 = now0 + Math.atan2(Math.sin(off0), Math.cos(off0)); body.yaw += (yaw0 + dy0 * turnK - body.yaw) * k; body.pitch += (clamp(Math.atan2(dy, Math.hypot(dx, dz)) + 0.04, -1.3, -0.15) - body.pitch) * k; };
  let back: { to: View; from: { x: number; z: number; h: number; yaw: number; pitch: number }; t: number } | null = null; const relax = (q: { yaw: number; pitch: number }, dt: number) => { const k = 1 - Math.exp(-dt * 6); body.yaw += (q.yaw - body.yaw) * k; body.pitch += (q.pitch - body.pitch) * k; };

  // ---- micanje kante ----
  interface Haul { B: Bucket; root: THREE.Object3D; heavy: boolean; to: THREE.Vector3; off: THREE.Vector3; v: THREE.Vector3; on: boolean; done: boolean; t: number }
  let haul: Haul | null = null, pend: { B: Bucket; x: number; y: number; id: number } | null = null; const away = new THREE.Vector3(), tiltAxis = new THREE.Vector3(), htmp = new THREE.Vector3(), yaws = new Map([[room.bucket, room.bucket.rotation.y], [water.bucket as THREE.Object3D, water.bucket.rotation.y], [pot.group as THREE.Object3D, 0], [skip.root as THREE.Object3D, 0.5]]), UP = new THREE.Vector3(0, 1, 0);
  const startHaul = (B: Bucket, x: number, y: number) => { if (busy()) return; drift.set(0, 0, 0); follow.set(0, 0, 0); const h = aim(x, y, B.h), c = new THREE.Vector3(B.x, 0, B.z); haul = { B, root: B === PROPS.water ? water.bucket : B === PROPS.pot ? pot.group : B === PROPS.skip ? skip.root : room.bucket, heavy: B === PROPS.bucket || B === PROPS.skip && skip.full > 0.25, to: c.clone(), off: h ? c.clone().sub(h).setY(0) : new THREE.Vector3(), v: new THREE.Vector3(), on: false, done: false, t: 0 }; levelAxis = 0; };
  /** Kanta ne prolazi kroz zid, pločice na hrpi, vreću, radio, drugu kantu ni kroz mjesto gdje se radi. */
  const settleBucket = (B: Bucket) => {
    const box = (x: number, z: number, hx: number, hz: number) => { const nx = clamp(B.x, x - hx, x + hx), nz = clamp(B.z, z - hz, z + hz), dx = B.x - nx, dz = B.z - nz, d = Math.hypot(dx, dz), R2 = B.r + 0.006; if (d >= R2) return; if (d > 1e-5) { B.x = nx + dx / d * R2; B.z = nz + dz / d * R2; } else { const ox = hx - Math.abs(B.x - x), oz = hz - Math.abs(B.z - z); if (ox < oz) B.x = x + Math.sign(B.x - x || 1) * (hx + R2); else B.z = z + Math.sign(B.z - z || 1) * (hz + R2); } };
    for (let k = 0; k < 3; k++) {
      for (const T of things) if (!T.on && !T.gone) box(T.p.x, T.p.z, T.r * 0.8, T.r * 0.8);
      box(PROPS.stack.x, PROPS.stack.z, 0.21, 0.21); box(PROPS.bag.x, PROPS.bag.z, 0.11, 0.21); if (!after()) box(TARGET[0], TARGET[1], PIECE.hx + 0.005, PIECE.hz + 0.005); if (!radio.broken) box(room.radio.group.position.x, room.radio.group.position.z, 0.14, 0.085); if (backTile.visible) box(backTile.position.x, backTile.position.z, 0.225, 0.225);
      for (const O of tubs()) { if (O === B) continue; const dx = B.x - O.x, dz = B.z - O.z, d = Math.hypot(dx, dz) || 1, m = B.r + O.r + 0.012; if (d < m) { B.x = O.x + dx / d * m; B.z = O.z + dz / d * m; } } B.x = clamp(B.x, B.r + 0.01, 2.39 - B.r); B.z = clamp(B.z, B.r + 0.01, HALL.end - 0.05 - B.r);
    }
  };
  const haulStep = (dt: number) => {
    const H = haul!, { B, root, v } = H, damp = (q: number) => 1 - Math.exp(-dt * q); H.t += dt; away.set(base.x - B.x, 0, base.z - B.z); const dist = away.length(); away.normalize(); v1.set(-right.x, 0, -right.z); const lean3 = clamp(away.dot(v1), -0.6, 0.6);
    // desna i lijeva hvataju rub s igračeve strane
    const rim = (side: number, out: THREE.Vector3) => { const a = Math.atan2(away.z, away.x) - side * 0.62 + lean3 * 0.2; return out.set(B.x + Math.cos(a) * B.r * 0.97, root.position.y + B.h + 0.004, B.z + Math.sin(a) * B.r * 0.97); };
    rim(1, goal); if (!H.on) { reach(goal, 17, dt); if (hp.distanceTo(goal) < 0.03 || H.t > 0.75) { H.on = true; sound.plastic(0.2); sound.grunt(H.heavy ? 0.45 : 0.2); buzz(12); } } else { hp.lerp(goal, damp(40)); hv.copy(v); }
    grab.root.position.copy(hp); grab.root.rotation.set(-0.12, Math.atan2(base.x - hp.x, base.z - hp.z), 0, 'YXZ'); const G = person.grip; rim(-1, G.p); G.yaw = Math.atan2(base.x - right.x * 0.38 - G.p.x, base.z - right.z * 0.38 - G.p.z); G.k = Math.min(1, G.k + dt * 4);
    // trenje: puna kanta kreće teže i zapinje
    v2.set(H.to.x - B.x, 0, H.to.z - B.z); if (H.done || !H.on) v2.set(0, 0, 0); const max = H.heavy ? 0.36 : 0.52, stick = 0.78 + 0.22 * Math.sin(now * (H.heavy ? 23 : 31)) * Math.sin(now * 7.3); v2.multiplyScalar(5); if (v2.length() > max) v2.setLength(max); const ox = v.x, oz = v.z; v.lerp(v2.multiplyScalar(stick), damp(H.heavy ? 6 : 9));
    const px = B.x, pz = B.z; B.x += v.x * dt; B.z += v.z * dt; settleBucket(B); old.wake(B.x, B.z, B.r + 0.07); v.set((B.x - px) / dt, 0, (B.z - pz) / dt); if (v.length() > 0.7) v.setLength(0.7); const sp = v.length();
    const fy = footing(B); if (fy > root.position.y + 0.006 && sp > 0.02) sound.plastic(0.3); root.position.set(B.x, root.position.y + (fy - root.position.y) * damp(16), B.z);
    // rub se pod povlačenjem malo nagne prema rukama
    if (sp > 1e-3) tiltAxis.lerp(htmp.set(v.z, 0, -v.x).multiplyScalar(-0.13), damp(9)); else tiltAxis.multiplyScalar(1 - damp(9)); const ta = tiltAxis.length(); root.quaternion.setFromAxisAngle(UP, yaws.get(root)!); if (ta > 1e-4) root.quaternion.premultiply(rq.setFromAxisAngle(htmp.copy(tiltAxis).divideScalar(ta), ta));
    if (B === PROPS.water) water.shake((v.x - ox) / dt, (v.z - oz) / dt, dt); sound.scrape(sp, H.heavy ? 1 : 0.5, 3); if (H.heavy) tire = Math.min(1, tire + dt * sp * 0.25); if (H.heavy && sp > 0.15 && now > gruntAt) { sound.grunt(0.4 + 0.3 * tire); gruntAt = now + 1.6; }
    // igrač ide za kantom na koljenima
    push.set(0, 0, 0); if (dist > 0.66) push.copy(away).multiplyScalar(-Math.min(0.55, (dist - 0.66) * 5)); creep.lerp(push, damp(6)); body.x = clamp(body.x + creep.x * dt, 0.25, 2.15); body.z = clamp(body.z + creep.z * dt, 0.72, HALL.knees); prev.copy(hp);
    if (H.done && sp < 0.02) { root.quaternion.setFromAxisAngle(UP, yaws.get(root)!); tiltAxis.set(0, 0, 0); sound.plastic(0.12); haul = null; sound.scrape(0, 0); setPos(); save(); }
  };

  // ---- pranje spužve ----
  let dunk: View & { t: number; /** koliko stvarno traje: što god bilo na putu, pranje se ne vrti u krug */ run: number; beat: number; tw: number; flow: number; /** kad je kraj; krpa se posebno pere, a posebno cijedi */ end: number; wring: boolean } | null = null, soak = 0.3, dripT = 0, trail = 0, skin = sponge.skin; /** Prljavština i vlaga onoga što trenutno nije u šaci. */ const other = { dirt: 0, soak: 0.03 };
  const swapWiper = (toRag: boolean) => { if ((sponge === ragT) === toRag) return; const d = grout.dirt, s = soak; grout.dirt = other.dirt; soak = other.soak; other.dirt = d; other.soak = s; sponge = toRag ? ragT : spongeT; skin = sponge.skin; };
  const rinse = (part?: 'wash' | 'wring') => { if (busy()) return; if (sponge === ragT && !part) part = soak > 0.5 && grout.dirt < 0.3 ? 'wring' : 'wash'; if (sponge === spongeT) part = undefined; dunk = { ...view(), t: part === 'wring' ? 2.5 : 0, run: 0, beat: 0, tw: 0, flow: 0, end: part === 'wash' ? 3 : 5.4, wring: part === 'wring' }; back = null; ptr.down = false; };
  /** Preko ruba se ide odozgo: uz kantu se ruka prvo digne, pa tek onda pomakne u stranu. Vraća je li još nad kantom ili uz nju. */
  let leave = false; const overRim = () => { const f = flat(solids.water, hp.x, hp.z), top = PROPS.water.h + water.bucket.position.y + 0.035; if (f > 0.125) return false; if (hp.y < top && f > -0.05) { const k = f > 0 ? 0.125 - f : 0; goal.x = hp.x + outward.nx * k; goal.z = hp.z + outward.nz * k; } goal.y = Math.max(goal.y, top + 0.05); return true; };
  const endDunk = () => { if (!dunk) return; const home = dunk; dunk = null; leave = true; goHome({ ...(home as View) }); skin.press = 0; person.grip.roll = 0; sponge.lock = false; for (const s of water.streams) s.r = 0; skin.reseed(); if (sponge === ragT) { rag.bunch(home.wring); wrung = home.wring; } save(); if (sponge === spongeT && eggs.rinsed()) window.setTimeout(() => { sound.squeak(); eggs.say('egg.duck'); }, 900); };
  /** Točka na spužvi skupljenoj u uže, `s` metara ulijevo od desne šake i `y` od osi. */
  const ropeAt = (s: number, y: number, out: THREE.Vector3) => { const kp = Math.max(5 * skin.wring, 0.02), th = kp * s; sponge.root.updateMatrixWorld(true); return out.set(-Math.sin(th) / kp, 0.066 + (skin.wring < 0.4 && y ? -0.05 : 0), 0.004 - (1 - Math.cos(th)) / kp).applyMatrix4(sponge.root.matrixWorld).setY(hp.y + 0.066 + (skin.wring < 0.4 && y ? -0.05 : 0) + y); };
  /** Uroni, tri puta zgnječi pod vodom, digni i iscijedi objema rukama. */
  const dunkStep = (dt: number) => {
    const D = dunk!, B = PROPS.water, near = Math.hypot(B.x - base.x, B.z - base.z); if (near > 0.5) { const k = Math.min(0.9, (near - 0.48) * 4) * dt / near; body.x += (B.x - base.x) * k; body.z += (B.z - base.z) * k; if (near > 0.85 && D.run < 3) D.t = Math.min(D.t, 0.3); }
    D.t += dt; D.run += dt; const off = Math.hypot(hp.x - B.x, hp.z - B.z); if (D.wring && D.beat === 0) { if (off > 0.05) D.t = 2.5; else D.beat = 4; } else if (D.beat === 0 && off > 0.035 && D.run < 5) D.t = Math.min(D.t, 0.55); /* spušta se tek kad je iznad sredine */ const t = D.t, W = water.level + water.bucket.position.y; watch(v1.set(B.x - 0.03, t < 2.5 ? 0.2 : 0.29, B.z), D.yaw, 0.97, dt); const knead = t > 1.05 && t < 2.45 ? (t - 1.05) / 1.4 : -1, pulse = knead >= 0 ? Math.sin(knead * 3 * Math.PI * 2) : 0;
    goal.set(B.x - 0.012, t < 0.62 ? W + 0.2 : t < 2.5 ? W - 0.05 + 0.018 * pulse : W + 0.17, B.z + 0.004); if (t < 0.62 || D.wring && D.beat === 0) overRim(); if (t > 2.7) goal.addScaledVector(right, 0.035); if (knead >= 0) goal.x += 0.024 * Math.sin(knead * 3 * Math.PI * 2 + 1.1);
    if (D.beat === 0 && hp.y < W + 0.01 && t > 0.62) { D.beat = 1; sound.plunge(); water.ripple(hp.x, hp.z, 0.006); soak = 1; for (let i = 0; i < 7; i++) { const a = Math.random() * 6.28; water.drop(hp.x + Math.cos(a) * 0.07, W + 0.006, hp.z + Math.sin(a) * 0.05, Math.cos(a) * 0.25, 0.5 + 0.7 * Math.random(), Math.sin(a) * 0.25, 0.0013); } }
    if (knead >= 0 && D.beat <= 3 && knead > (D.beat - 1) / 3 + 0.08) { D.beat++; const out = grout.dirt * 0.62; water.release(hp.x, hp.z, 0.12 + out); water.ripple(hp.x + 0.03, hp.z, 0.004); sound.slosh(0.6 + 0.4 * Math.random()); grout.dirt = Math.max(water.murk * 0.14, grout.dirt - out); skin.rinse(0.62); skin.fat *= 0.6; if (sponge === ragT) rag.bunch(); }
    if (!D.wring && t > 2.5 && t < 2.5 + dt * 1.5) { sound.slosh(0.7); water.ripple(B.x, B.z, 0.005); grout.dirt = water.murk * 0.14; skin.rinse(0.9); }
    // lijeva šaka uhvati drugi kraj, spužva se skupi u uže, pa se šake okreću u suprotnim smjerovima; popusti, uhvati bolje i još jednom
    const g = person.grip, tight = (D.end < 4 ? 0 : 1) * jerk((t - 2.9) / 0.4) * (1 - jerk((t - 4.95) / 0.45)), first = jerk((t - 3.2) / 0.5), slack = jerk((t - 3.92) / 0.24) * (1 - jerk((t - 4.2) / 0.42)), tw = first * (1 - 0.6 * slack) * (1 - jerk((t - 4.85) / 0.3)), force = Math.max(0, tw - D.tw) / Math.max(dt, 1e-3); D.tw = tw;
    skin.press = 0.75 * Math.max(0, pulse); skin.wring = tight; skin.twist = tw + 0.02 * tw * Math.sin(now * 41); if (t > 2.5) { goal.y = W + 0.185; goal.x += tw * 0.0012 * Math.sin(now * 37); }
    g.k = (D.end < 4 ? 0 : 1) * jerk((t - 2.55) / 0.42) * (1 - jerk((t - 4.98) / 0.32)); g.roll = -0.62 * tw - 1e-4; sponge.lock = tight > 0.02; ropeAt(0.132, 0, a1); g.p.lerpVectors(a2.copy(hp).addScaledVector(right, -0.125).setY(hp.y + 0.066), a1, tight); g.yaw = sponge.root.rotation.y - 0.6 * tight;
    if (t > 3.2 && D.beat < 10) { D.beat = 10; sound.wring(0.95); sound.grunt(0.25); } if (t > 4.25 && D.beat < 11) { D.beat = 11; sound.wring(0.6); sound.grunt(0.45); buzz(14); }
    // voda: dok se steže teče u mlazovima, zatim se mlaz prekine i ostane kapanje
    if (t > 2.5) {
      const spare = Math.max(0, soak - 0.3), lift3 = t < 2.95 ? 0.5 * (1 - jerk((t - 2.5) / 0.45)) : 0, flow = lift3 + Math.min(1.6, 0.62 * force + 0.16 * tw) * Math.min(1, spare * 2.4); soak = Math.max(0.3, soak - dt * flow * 0.5);
      water.streams.forEach((s, i) => { const at3 = tight > 0.4 ? [0.066, 0.05, 0.083, 0.036, 0.097][i] : [0.05, 0.02, 0.09, -0.01, 0.11][i], share = clamp(flow * 1.9 - i * 0.24, 0, 1); ropeAt(at3 + 0.003 * Math.sin(now * 3 + i * 2), -0.017 + 0.004 * Math.abs(at3 - 0.066) / 0.03, a1); Object.assign(s, { x: a1.x, y: a1.y, z: a1.z, r: share > 0.12 ? 0.0013 + 0.0032 * share : 0 }); });
      D.flow += (flow > 0.05 ? 7 + 34 * flow : 5 * spare + 1.2) * dt; while (D.flow > 1) { D.flow--; ropeAt(0.066 + (Math.random() - 0.5) * 0.09, -0.018, a1); water.drop(a1.x, a1.y, a1.z + (Math.random() - 0.5) * 0.012, (Math.random() - 0.5) * 0.05, -0.1, (Math.random() - 0.5) * 0.05, 0.0014 + 0.0013 * Math.random()); }
    }
    if (t > D.end) endDunk();
  };
  let armYawS = 0;

  // ---- dizanje pločice ----
  interface Lift { home: View; t: number; hold: number; from: TilePose; peeled: boolean; next: number; hand: THREE.Vector3; grab: number; yaw: number; pitch: number; bx: number }
  let lift: Lift | null = null; const lp = new THREE.Vector3(), lq = new THREE.Quaternion(), le = new THREE.Euler(0, 0, 0, 'YXZ'), tm = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  const THREADS = 110, threads = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), room.mortarMat, THREADS), thread: { lx: number; lz: number; x: number; y: number; z: number; max: number }[] = []; threads.frustumCulled = false; threads.castShadow = true; threads.visible = false; scene.add(threads);
  /** Što je masa punija i starija, to dulje drži. */
  const startLift = () => { if (busy()) return; const [sx, sz] = openSpot(0.202, body.x > 0.65 ? -0.385 : 0.45, -0.1); backTile.position.x = sx; backTile.position.z = sz; levelAxis = 0; wiping = false; if (clips.loosen()) sound.plastic(0.4); clips.mine = []; info = adhesive.info(tile); const home = view(); back = null; lift = { home, t: 0, hold: 0.9 + 1.7 * info.contact * info.fill + 1.6 * clamp((age - 200) / 160, 0, 1), from: { ...tile }, peeled: false, next: 0, hand: new THREE.Vector3(), grab: 0, yaw: body.yaw, pitch: body.pitch, bx: body.x }; };
  const jerk = (v: number) => { const s = clamp(v, 0, 1); return s * s * s * (10 - 15 * s + 6 * s * s); };
  const liftStep = (dt: number) => {
    const L = lift!, f = L.from, damp = (r: number) => 1 - Math.exp(-dt * r); L.t += dt; const A = 0.95, B = A + L.hold, C = B + 0.95, D = C + 1.5, E = D + 1.25, F = E + 0.4, t = L.t, pull = clamp((t - A) / L.hold, 0, 1), shake = t > A && t < B ? 0.35 + 0.65 * pull : 0;
    // poza pločice: prednji rub popusti, zatim gore prema licu, pa naopako na pod
    let th = Math.atan(f.az) + (t > A ? 0.011 * pull * pull + shake * 0.0009 * Math.sin(now * 61) * Math.sin(now * 17) : 0); const edgeY = f.y - f.az * PIECE.hz + TILE.thick / 2;
    if (t > B) th += 0.4 * jerk((t - B) / (C - B)) ** 0.8; lp.set(f.x, edgeY + Math.sin(th) * PIECE.hz, f.z - PIECE.hz + Math.cos(th) * PIECE.hz); let yw = f.rot;
    if (t > C) { const k = jerk((t - C) / 0.95); th += (1.12 - th) * k; lp.lerp(v1.set(f.x + 0.03, 0.315 + 0.004 * Math.sin(now * 9), f.z + 0.12), k); }
    if (t > D) { const k = jerk((t - D) / (E - D)); th = 1.12 + (Math.PI - 1.12) * k; lp.lerp(v1.copy(backTile.position), k); lp.y += 0.2 * Math.sin(Math.PI * k) ** 1.2; yw += (-0.12 - yw) * k; }
    lq.setFromEuler(le.set(-th, yw, f.ax * (1 - jerk((t - B) / (C - B))))); tileMesh.position.copy(lp); tileMesh.quaternion.copy(lq); tm.compose(lp, lq, one);
    if (t > B && !L.peeled) {
      L.peeled = true; const back = adhesive.lift(f); showBack(back); heldPrint.visible = true; sound.peel(0.95); sound.grunt(0.95); buzz(60); thread.length = 0; threads.visible = true;
      for (let i = 0; i < 900 && thread.length < THREADS; i++) { const a = Math.floor(Math.random() * BACK), b = Math.floor(Math.random() * BACK); if (back[b * BACK + a] < 0.0008) continue; const lx = ((a + 0.5) / BACK - 0.5) * 2 * PIECE.hx, lz = ((b + 0.5) / BACK - 0.5) * 2 * PIECE.hz, c = Math.cos(f.rot), s = Math.sin(f.rot); thread.push({ lx, lz, x: f.x + c * lx + s * lz, y: Math.max(0.001, f.y * 0.6), z: f.z - s * lx + c * lz, max: 0.012 + 0.055 * Math.random() ** 2 }); }
    }
    // niti se istanjuju i pucaju jedna po jedna
    if (threads.visible) { let live = 0; for (let i = 0; i < THREADS; i++) { const q = thread[i]; if (q && q.max > 0) { v1.set(q.lx, -TILE.thick / 2, q.lz).applyMatrix4(tm); v2.set(q.x, q.y, q.z); const d = v1.distanceTo(v2); if (d > q.max) q.max = 0; else { live++; const r = 0.0021 * (1 - 0.8 * d / q.max) + 0.0002; bm.compose(v2.clone().add(v1).multiplyScalar(0.5), rq.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v1.clone().sub(v2).normalize()), new THREE.Vector3(r, Math.max(d, 1e-4), r)); threads.setMatrixAt(i, bm); continue; } } threads.setMatrixAt(i, bm.makeScale(0, 0, 0)); } threads.instanceMatrix.needsUpdate = true; if (!live) threads.visible = false; }
    // napor se čuje i vidi: stenjanje, drhtanje, sve dublje disanje
    if (t > A && t < B) { tire = Math.min(1, tire + dt * 0.16); if (t > L.next) { sound.strain(pull); buzz(10); L.next = t + 0.24 - 0.12 * pull; } if (now > gruntAt) { sound.grunt(0.45 + 0.5 * pull); gruntAt = now + 1.15; } cam.position.x += shake * 0.0011 * Math.sin(now * 47); cam.position.y += shake * 0.0013 * Math.sin(now * 39); }
    // desna: gleter kao poluga, pa hvat za desni rub; lijeva hvata lijevi rub čim se otvori
    const side = (s: number, lz: number) => v1.set(s * (PIECE.hx - 0.004), 0, Math.min(lz, PIECE.hz * 0.6)).applyMatrix4(tm);
    if (t < C) {
      const k = jerk(t / A); goal.set(f.x + 0.07, t < A ? 0.06 - 0.054 * k : f.y - f.az * PIECE.hz + Math.sin(th) * 2 * PIECE.hz - 0.003, f.z + PIECE.hz + (t < A ? 0.07 - 0.055 * k : -0.006 - 0.014 * pull)); reach(goal, 16, dt); if (shake) hp.x += shake * 0.0005 * Math.sin(now * 53);
      yaw += ((t < A * 0.8 ? clamp(0, -arm.yaw - 0.8, -arm.yaw + 0.6) : 0) - yaw) * damp(7); lean += (1 - lean) * damp(9); ang += ((t < A ? 30 : 30 - 11 * pull) + (t > B ? 12 : 0) - ang) * damp(9); placeTrowel(yaw, ang, lean, 0, 0); trowel.root.updateMatrixWorld(true); trowel.glove.getWorldPosition(L.hand);
    } else { L.grab = Math.min(1, L.grab + dt / 0.38); hp.lerpVectors(L.hand, side(1, 0.07), jerk(L.grab)); if (t > E) hp.lerp(v2.copy(base).addScaledVector(fwd, 0.25).setY(0.25), jerk((t - E) / (F - E))); grab.root.position.copy(hp); grab.root.rotation.set(0, twist(t > E ? facing(hp.x, hp.z) : 1.0, dt), 0); }
    const G = person.grip, off = t > E; if (t > B + 0.3) { side(-1, 0.07); if (!off) G.p.copy(v1); G.yaw = -1.0; G.k = off ? 1 - jerk((t - E) / (F - E)) : jerk((t - B - 0.3) / 0.4); }
    if (t < E) watch(lp, L.yaw, 0.7, dt); else relax(L, dt); { const d = L.bx - backTile.position.x, room4 = Math.abs(backTile.position.z - body.z) < 0.35 ? clamp(0.455 - Math.abs(d), 0, 0.1) : 0; body.x += (clamp(L.bx + Math.sign(d) * room4, 0.25, 2.15) - body.x) * damp(3); } prev.copy(hp); hv.multiplyScalar(0.9);
    if (t > E && heldPrint.visible) { sound.setDown(); heldPrint.visible = false; backTile.visible = true; tileMesh.visible = false; buzz(20); }
    if (t > F) { const { home } = L; G.k = 0; stress = 0; hairline.visible = false; lift = null; riding = false; threads.visible = false; tile.y = 0.06; tile.rot = tile.ax = tile.az = 0; go('spread'); goHome(home); backTile.visible = true; laid = false; coverage(); save(); }
  };

  // ---- zajedničko za radnje s vlastitim pogledom ----
  /** Gdje je igrač bio prije radnje: tijelo, pogled, i točka na podu kamo je ruka ciljala. */
  interface View { yaw: number; pitch: number; x: number; z: number; h: number; ax: number; az: number; px: number; py: number }
  let scoopLook: View = { yaw: 0, pitch: 0, x: 0, z: 0, h: 0, ax: 0, az: 0, px: 0, py: 0 }, scoopGot = 0, loadRatio = 1, bedRatio = 1, bedL = 0, sinkAt = 0, breakMenu = false, note: { text: string; till: number; v?: Record<string, string> } = { text: '', till: 0 };
  const view = (): View => back ? { ...back.to } : { yaw: body.yaw, pitch: body.pitch, x: body.x, z: body.z, h: body.h, ax: aimP.x, az: aimP.z, px: ptr.x, py: ptr.y };
  const goHome = (to: View) => { back = { to, from: { ...body }, t: 0 }; };
  /** Vrati tijelo i pogled točno na staro mjesto; ruka ide na staru točku, a ako je miš u međuvremenu pomaknut, pod miša. */
  const homeStep = (dt: number) => {
    const b = back!; b.t = Math.min(1, b.t + dt / 0.85); const k = jerk(b.t); for (const q of ['x', 'z', 'h', 'yaw', 'pitch'] as const) body[q] = b.from[q] + (b.to[q] - b.from[q]) * k;
    if (phase === 'place') { /* pločica čeka gdje jest */ } else if (ptr.touch || Math.hypot(ptr.x - b.to.px, ptr.y - b.to.py) < 3) { if (!ptr.down) aimP.set(b.to.ax, aimP.y, b.to.az); } else if (ptr.over || ptr.down) setPos();
    if (b.t >= 1) back = null;
  };
  const busy = () => !!(saw || fish || dump || lift || lay || douse || dunk || haul || mix || rest || pick || nip) || scoopT >= 0;
  /** Glava se nagne nad kantu, malo ulijevo od ruke, pa se vidi što se unutra događa. */
  const lean3 = new THREE.Vector3(), leanTo = new THREE.Vector3(); let leaning = 0; const peer = (x: number, z: number, side: number, off: number, h: number) => { const yf = facing(x, z), rx = Math.cos(yf), rz = -Math.sin(yf); leanTo.set(x - rx * side + Math.sin(yf) * off - body.x, h - body.h, z - rz * side + Math.cos(yf) * off - body.z); if (leanTo.length() > 0.42) leanTo.setLength(0.42); leaning = 3; };
  /** Priđi na koljenima dok rame nije na `d` metara od točke. */
  /** Tko je preblizu, malo se odmakne; inače bi se nagnuo u vlastita prsa. */
  const backOff = (x: number, z: number, d: number, dt: number) => { const dx = base.x - x, dz = base.z - z, l = Math.hypot(dx, dz) || 1; if (l >= d) return; const k = Math.min(0.7, (d - l + 0.02) * 4) * dt / l; body.x = clamp(body.x + dx * k, 0.25, 2.15); body.z = clamp(body.z + dz * k, 0.72, HALL.knees); bob += k * l; };
  const near = (x: number, z: number, d: number, dt: number) => { const dx = x - base.x, dz = z - base.z, l = Math.hypot(dx, dz) || 1; if (l > d) { const k = Math.min(0.9, (l - d + 0.02) * 4) * dt / l; body.x = clamp(body.x + dx * k, 0.25, 2.15); body.z = clamp(body.z + dz * k, 0.72, HALL.knees); bob += k * l; } return l; };
  const facing = (x: number, z: number) => Math.atan2(base.x - x, base.z - z);
  /** Omjer mase koja je na gleteru mijenja kako se ljepilo ponaša i kako izgleda. */
  const consistency = () => { adhesive.runny = clamp((loadRatio - 1.1) / 0.35, 0, 1); adhesive.dry = clamp((0.9 - loadRatio) / 0.3, 0, 1); const k = 1 - 0.28 * adhesive.runny + 0.35 * adhesive.dry; adhesive.tone = k; room.mortarMat.color.setScalar(k); room.mortarMat.roughness = 0.75 - 0.35 * adhesive.runny + 0.2 * adhesive.dry; };
  const aq = new THREE.Quaternion(), aq2 = new THREE.Quaternion(), ae = new THREE.Euler(0, 0, 0, 'YXZ'), a1 = new THREE.Vector3(), a2 = new THREE.Vector3(), a3 = new THREE.Vector3(), a4 = new THREE.Vector3(), am = new THREE.Matrix4();

  // ---- grabljenje: gleter uđe krajem, povuče kroz masu i iznese je ----
  let scoopRoll = 0, plopped = false, scoopH = 0.72;
  const scoopStep = (dt: number) => {
    const B = PROPS.bucket, nd = near(B.x, B.z, 0.39, dt); body.h += (Math.max(0.93, scoopH) - body.h) * (1 - Math.exp(-dt * 5)); if (scoopT < 1.9) peer(B.x, B.z, 0.17, 0.2, 0.7); const back0 = load > 0.76 && !dipped; if (nd > 0.8) scoopT = Math.min(scoopT, 0.3); scoopT += dt; const k = scoopT, y0 = room.bucket.position.y, lvl = mortar.level + y0, yf = facing(B.x, B.z), rx = Math.cos(yf), rz = -Math.sin(yf), fx = Math.sin(yf), fz = Math.cos(yf), unload = back0 || scoopGot < 0; if (k === dt) plopped = false;
    watch(a1.set(B.x, y0 + (k < 1.9 ? Math.max(0.03, mortar.level - 0.02) : 0.16), B.z), scoopLook.yaw, 0.95, dt);
    let u = 0.02, v = -0.05, ty = 0.33 + y0; if (unload) { u = 0.02; v = 0; ty = 0.3 + y0; scoopRoll = 1.25 * jerk(k / 0.7) * (1 - jerk((k - 1.25) / 0.4)); if (k > 0.8 && !dipped) { dipped = true; scoopGot = -1; mortar.giveBack(load - 0.12, loadRatio); load = 0.12; sound.plop(); } } else {
      const deep = Math.max(0.018 + y0, lvl - 0.05), dn = jerk((k - 0.5) / 0.42), go3 = jerk((k - 0.92) / 0.62), up3 = jerk((k - 1.42) / 0.56); ty += (deep - ty) * dn; ty += (0.37 + y0 - ty) * up3; v += 0.1 * go3; u -= 0.036 * go3; scoopRoll = 1.2 * jerk(k / 0.4) * (1 - 0.92 * jerk((k - 1.88) / 0.45)); // ispravi se tek iznad ruba
      // zahvat slijedi stvarni vrh gletera
      const c = Math.cos(roll), sn = -Math.sin(roll), tx = hp.x + rx * 0.14 * c, tz = hp.z + rz * 0.14 * c, tipY = hp.y - 0.14 * sn; if (k > 0.85 && k < 1.75 && tipY < lvl + 0.012) { if (!dipped) { dipped = true; sound.scoop(); tire += 0.07; } const want = Math.max(0, Math.min(0.42 * (1 - 0.45 * mortar.runny), 0.75 - load + scoopGot) - scoopGot), part = Math.min(want, dt * 0.85); if (part > 0) { const rt = mortar.ratio, got = mortar.carve(tx + rx * 0.02 - fx * 0.012, tz + rz * 0.02 - fz * 0.012, tx + rx * 0.02 + fx * 0.012, tz + rz * 0.02 + fz * 0.012, part); if (got > 0) { grime = Math.min(1, grime + got * 3); loadRatio = (load * loadRatio + got * rt) / (load + got); load += got; scoopGot += got; consistency(); } } }
      if (k > 1.78 && !plopped && load > 0.2) { plopped = true; mortar.giveBack(0.02, loadRatio); load -= 0.02; sound.plop(); }
    }
    goal.set(B.x + rx * (u - 0.14 * Math.cos(scoopRoll)) + fx * v, ty + 0.14 * Math.sin(scoopRoll), B.z + rz * (u - 0.14 * Math.cos(scoopRoll)) + fz * v); /* donji kraj je onaj uz mali prst: šaka je kao pri rukovanju, palac gore */ yaw += (Math.atan2(-fx, fz) - yaw) * (1 - Math.exp(-dt * 10));
    // prvo gore, pa tek onda preko ruba
    if (k < 0.5) { const up = clamp((hp.y - B.h - y0 - 0.02) / 0.06, 0, 1); if (up < 1 && Math.hypot(hp.x - B.x, hp.z - B.z) > 0.12) { goal.x = hp.x + (goal.x - hp.x) * up; goal.z = hp.z + (goal.z - hp.z) * up; goal.y = Math.max(goal.y, B.h + y0 + 0.14); scoopT = Math.min(scoopT, 0.2); } }
    if (k > (unload ? 1.65 : 2.45)) { if (!unload && age > 5) age *= 0.7; scoopT = -1; goHome(scoopLook); if (mortar.litres < 0.14) { ui.sms(inbox.next('sms.empty')); smsAt = now + lull(); } save(); }
  };

  let bathBeat = 0, bathDrip = 0;
  /** Gleter uđe u vodu na rubu, tri puta prođe gore-dolje, pa se iznad kante ocijedi. */
  const bathStep = (dt: number) => {
    const B = PROPS.water, y0 = water.bucket.position.y, nd = near(B.x, B.z, 0.39, dt), W = water.level + y0; body.h += (Math.max(0.93, scoopH) - body.h) * (1 - Math.exp(-dt * 5)); if (scoopT < 3.1) peer(B.x, B.z, 0.17, 0.2, 0.7); if (nd > 0.8) scoopT = Math.min(scoopT, 0.3); scoopT += dt; const k = scoopT, yf = facing(B.x, B.z), rx = Math.cos(yf), rz = -Math.sin(yf), fx = Math.sin(yf), fz = Math.cos(yf);
    watch(a1.set(B.x, y0 + (k < 2.8 ? 0.16 : 0.27), B.z), scoopLook.yaw, 0.95, dt);
    const rub = clamp((k - 1.0) / 1.7, 0, 1), wave = k > 1.0 && k < 2.7 ? Math.sin(rub * 3 * Math.PI * 2) : 0, down = jerk((k - 0.5) / 0.5), up3 = jerk((k - 2.75) / 0.55), deep = Math.max(0.03 + y0, W - 0.13); let ty = B.h + 0.09 + y0; ty += (deep + 0.03 + 0.032 * wave - ty) * down; ty += (B.h + 0.07 + y0 - ty) * up3; scoopRoll = 1.34 * jerk(k / 0.45) * (1 - 0.86 * jerk((k - 4.1) / 0.4)); const shake = k > 3.35 && k < 3.85 ? Math.sin((k - 3.35) * 38) * 0.007 * (1 - (k - 3.35) / 0.5) : 0;
    const c = Math.cos(scoopRoll), s = Math.sin(scoopRoll), v = 0.042 + 0.012 * wave; goal.set(B.x + rx * (-0.032 - 0.14 * c) + fx * v + rx * shake, ty + 0.14 * s, B.z + rz * (-0.032 - 0.14 * c) + fz * v + rz * shake); yaw += (Math.atan2(-fx, fz) - yaw) * (1 - Math.exp(-dt * 10));
    if (k < 0.5) { const up = clamp((hp.y - B.h - y0 - 0.02) / 0.06, 0, 1); if (up < 1 && Math.hypot(hp.x - B.x, hp.z - B.z) > 0.12) { goal.x = hp.x + (goal.x - hp.x) * up; goal.z = hp.z + (goal.z - hp.z) * up; goal.y = Math.max(goal.y, B.h + y0 + 0.16); scoopT = Math.min(scoopT, 0.2); } }
    const cr = Math.cos(roll), sr = -Math.sin(roll), tx = hp.x + rx * 0.13 * cr, tz = hp.z + rz * 0.13 * cr, tip4 = hp.y - 0.14 * sr;
    if (!dipped && k > 0.6 && tip4 < W) { dipped = true; sound.plunge(); water.ripple(tx, tz, 0.006); for (let i = 0; i < 8; i++) { const a = Math.random() * 6.28; water.drop(tx + Math.cos(a) * 0.03, W + 0.006, tz + Math.sin(a) * 0.03, Math.cos(a) * 0.3, 0.5 + 0.7 * Math.random(), Math.sin(a) * 0.3, 0.0013); } }
    if (dipped && k < 2.7) { gunk.wet = 1; const was = grime; grime = Math.max(0, grime - dt * 0.62 * (0.35 + Math.abs(wave))); if (load > 0) { const q = Math.min(load, dt * 0.6); load -= q; if (load < 0.003) load = 0; } if (rub * 6 > bathBeat && bathBeat < 6) { bathBeat++; water.release(tx, tz, 0.06 + 0.2 * was); water.ripple(tx, tz, 0.004); sound.slosh(0.45 + 0.4 * Math.random()); buzz(8); } }
    if (k > 2.7 && k < 2.7 + dt * 1.5) { grime = Math.max(0, water.murk * 0.1 - 0.02); sound.slosh(0.7); water.ripple(tx, tz, 0.005); }
    // voda se slijeva po limu i kaplje s donjeg ruba
    if (k > 2.75) { bathDrip += dt * (55 * Math.exp(-(k - 2.75) * 1.9) + 5 + (shake ? 60 : 0)); while (bathDrip > 1) { bathDrip--; const q = Math.random() * 0.1; water.drop(tx - rx * q * cr - fx * 0.004, tip4 + q * sr * 0.98, tz - rz * q * cr - fz * 0.004, shake * 30 * rx + (Math.random() - 0.5) * 0.06, -0.05, shake * 30 * rz + (Math.random() - 0.5) * 0.06, 0.0012 + 0.0011 * Math.random()); } }
    if (k > 4.5) { scoopT = -1; bathing = false; goHome(scoopLook); note = { text: 'bath.done', till: now + 4 }; save(); }
  };
  /** Fugir masa: kraj gletera uđe u zdjelu, povuče i iznese masu na gumi; pun gleter se ostruže o rub. */
  const dipStep = (dt: number) => {
    const B = PROPS.pot, y0 = pot.group.position.y, top = B.h + y0, nd = near(B.x, B.z, 0.46, dt), unload = scoopGot < 0; body.h += (Math.max(0.84, scoopH) - body.h) * (1 - Math.exp(-dt * 5)); if (scoopT < 1.8) peer(B.x, B.z, 0.16, 0.22, 0.68); if (nd > 0.8) scoopT = Math.min(scoopT, 0.3); scoopT += dt; const k = scoopT, yf = facing(B.x, B.z), rx = Math.cos(yf), rz = -Math.sin(yf), fx = Math.sin(yf), fz = Math.cos(yf);
    watch(a1.set(B.x, y0 + 0.05, B.z), scoopLook.yaw, 0.95, dt); let u = -0.02, v = -0.035, ty = top + 0.07;
    if (unload) {
      const down = jerk((k - 0.35) / 0.35), pullv = jerk((k - 0.75) / 0.5), up3 = jerk((k - 1.3) / 0.35); u = -0.06 + 0.05 * pullv; ty += (top - 0.028 - ty) * down; ty += (top + 0.09 - ty) * up3; scoopRoll = 1.0 * jerk(k / 0.4) * (1 - jerk((k - 1.3) / 0.4));
      if (k > 0.8 && k < 1.35 && grout.load > 0) { if (!dipped) { dipped = true; sound.scoop(); } const q = Math.min(grout.load, dt * 0.75); grout.load -= q; if (grout.load < 0.002) grout.load = 0; pot.take(B.x - rx * 0.03, B.z - rz * 0.03, -q); if (grout.load === 0) sound.plop(); }
    } else {
      const deep = Math.max(0.014 + y0, pot.level + y0 - 0.024), dn = jerk((k - 0.45) / 0.4), go3 = jerk((k - 0.86) / 0.55), up3 = jerk((k - 1.35) / 0.5); ty += (deep - ty) * dn; ty += (top + 0.1 - ty) * up3; v += 0.07 * go3; scoopRoll = 1.15 * jerk(k / 0.4) * (1 - jerk((k - 1.7) / 0.45));
      const c = Math.cos(roll), tx = hp.x + rx * 0.115 * c, tz = hp.z + rz * 0.115 * c, tipY = hp.y + 0.12 * Math.sin(roll); if (k > 0.78 && k < 1.6 && tipY < pot.level + y0 + 0.01) { if (!dipped) { dipped = true; sound.scoop(); tire += 0.03; } const q = pot.take(tx, tz, Math.min(dt * 0.36, FULL_FLOAT - grout.load)); if (q > 0) { gBias = (gBias * grout.load + 0.85 * q) / (grout.load + q); grout.load += q; scoopGot += q; } }
    }
    const c = 0.12 * Math.cos(scoopRoll); goal.set(B.x - rx * (u + c) + fx * v, ty + 0.12 * Math.sin(scoopRoll), B.z - rz * (u + c) + fz * v); yaw += (Math.atan2(-fx, fz) - yaw) * (1 - Math.exp(-dt * 10));
    // prvo gore, pa preko ruba
    if (k < 0.45) { const up = clamp((hp.y - top - 0.02) / 0.05, 0, 1); if (up < 1 && Math.hypot(hp.x - B.x, hp.z - B.z) > 0.12) { goal.x = hp.x + (goal.x - hp.x) * up; goal.z = hp.z + (goal.z - hp.z) * up; goal.y = Math.max(goal.y, top + 0.13); scoopT = Math.min(scoopT, 0.2); } }
    if (k > (unload ? 1.75 : 2.2)) { scoopT = -1; goHome(scoopLook); save(); }
  };

  // ---- miješanje: voda, prah pa mješalica ----
  interface Mix extends View { mode: 'idle' | 'water' | 'powder' | 'stir'; t: number; left: number; full: number; spin: number; out: boolean; dug: boolean; drag: number; /** igrač sam traži još vode ili praha */ want?: 'water' | 'powder'; /** nakon vađenja mješalice odmah natrag na posao */ leave?: boolean }
  let mix: Mix | null = null; const mixAt = new THREE.Vector3();
  const startMix = () => { if (busy()) return; if (room.sack.left <= 2.5) { cut(() => { newSack(); startMix(); }); return; } mix = { ...view(), mode: 'idle', t: 0, left: 0, full: 0, spin: 0, out: false, dug: false, drag: 0 }; back = null; wiping = false; levelAxis = 0; ptr.down = false; };
  const endMix = () => { if (!mix) return; const home: View = mix; mix = null; goHome({ ...home }); sound.motor(0, 0); sound.scrape(0, 0); ui.showSlider(true); save(); };
  ui.onMix = (what, v) => { if (!mix || mix.mode !== 'idle') return; Object.assign(mix, { mode: what, t: 0, left: v, full: v, dug: false, want: undefined }); };
  /** Što kanti sada treba: voda, prah ili ništa (null) pa se samo miješa. `need` je količina po receptu, a `zone` raspon koji još valja; oboje samo uz pomoćne mjere. */
  const mixNeed = (): { step: 'water' | 'powder' | null; need: number; zone: [number, number] | null } => {
    const { w, p } = mortar, [lo, hi] = LIMITS[job.mode].mix, help = settings.assist, ready = p > 0.05 && w > 0.02, off = help ? mortar.ratio < lo ? -1 : mortar.ratio > hi ? 1 : 0 : mortar.mixed < 0.96 ? 0 : mortar.dry > 0.05 ? -1 : mortar.runny > 0.05 ? 1 : 0;
    const step = mix?.want ?? (mortar.litres > FULL - 0.4 ? null : w <= 0.02 || (mortar.litres < 0.3 && (!ready || off <= 0)) ? 'water' : p <= 0.05 || off > 0 ? 'powder' : off < 0 ? 'water' : null), a = lo + 0.02, b = hi - 0.02;
    const need = step === 'powder' ? w / IDEAL - p : step === 'water' && p > 0.05 ? p * IDEAL - w : 0; if (!help || need < (step === 'water' ? 0.02 : 0.1)) return { step, need: 0, zone: null };
    return { step, need, zone: step === 'powder' ? [w / IDEAL / b - p, w / IDEAL / a - p] : [p * IDEAL * a - w, p * IDEAL * b - w] };
  };
  const mixStep = (dt: number) => {
    const M = mix!, B = PROPS.bucket, y0 = room.bucket.position.y, top = B.h + y0, damp = (q: number) => 1 - Math.exp(-dt * q), nd = near(B.x, B.z, 0.46, dt), yf = facing(B.x, B.z); body.h += ((M.mode === 'stir' ? 1.13 : 0.98) - body.h) * damp(2.2); if (nd > 0.75) M.t = Math.min(M.t, 0.2); M.t += dt; if (M.mode === 'powder' && M.t < 0.95) peer(PROPS.bag.x, PROPS.bag.z, 0.12, 0.5, 1.12); else peer(B.x, B.z, M.mode === 'stir' ? 0.24 : 0.14, 0.27, M.mode === 'stir' ? 0.86 : 0.84); const k = M.t; prev.copy(hp);
    if (M.mode === 'powder' && k < 1.05) watch(a1.set(PROPS.bag.x, PROPS.bag.h, PROPS.bag.z), M.yaw, 0.95, dt); else watch(a1.set(B.x, y0 + Math.max(0.05, mortar.level * 0.8), B.z), M.yaw, 0.95, dt);
    if (M.mode === 'water') {
      const pourT = clamp((k - 0.75) / 0.45, 0, 1), edge = jugTilt(M.left), tilt = (edge + 0.07) * jerk(pourT) * (M.left > 0 ? 1 : 0), cur = jug.root.rotation.z + (tilt - jug.root.rotation.z) * damp(9); jug.root.rotation.set(0, yf, cur, 'YXZ'); aq.setFromEuler(jug.root.rotation);
      goal.set(B.x + Math.cos(yf) * 0.045, top + 0.09 + 0.15 * (1 - clamp(cur / 0.55, 0, 1)), B.z - Math.sin(yf) * 0.045).sub(a1.copy(jug.lip.position).applyQuaternion(aq)); if (M.left > 0 && cur < 0.3 && hp.y < goal.y - 0.05) { goal.x = hp.x; goal.z = hp.z; M.t = Math.min(M.t, 0.7); } if (M.left <= 0 && cur < 0.25) { goal.copy(base).addScaledVector(right, 0.25).setY(0.35); M.dug = true; } reach(goal, 12, dt); jug.root.position.copy(hp); jug.root.updateMatrixWorld(true); jug.lip.getWorldPosition(a2); jug.fill(M.left);
      const flows = M.left > 0 && cur > edge - 0.03 && Math.hypot(a2.x - B.x, a2.z - B.z) < mortar.radius * 0.85; if (flows) { const q = Math.min(M.left, dt * 0.38 * clamp((cur - edge + 0.03) * 14, 0.2, 1)); M.left = Math.max(0, M.left - q); if (M.left < 1e-4) M.left = 0; a3.set(-Math.cos(yf), 0, Math.sin(yf)); const arc = mortar.pour(a2, 0.0088, a3, mortar.level + y0); a2.addScaledVector(a3, arc); mortar.addWater(q, a2.x, a2.z); for (let i = 0; i < 2; i++) if (Math.random() < dt * 45) { const a = Math.random() * 6.28; water.drop(a2.x + Math.cos(a) * 0.02, mortar.level + y0 + 0.004, a2.z + Math.sin(a) * 0.02, Math.cos(a) * 0.25, 0.7 * Math.random() + 0.3, Math.sin(a) * 0.25, 0.0009); } } else mortar.pour(null, 0); sound.pour(flows ? 1 : 0); jug.fill(M.left);
      if (M.dug && hp.distanceTo(goal) < 0.12) { sound.scrape(0, 0); M.mode = 'idle'; M.t = 0; save(); }
    } else if (M.mode === 'powder') {
      // lopatica po lopatica, najviše kilogram u svakoj
      const G = PROPS.bag, amt = Math.min(1, M.left), toB = jerk((k - 1.0) / 0.62), tip = jerk((k - 1.62) / 0.45) * (1 - jerk((k - 2.62) / 0.25)); ae.set(2.1 * tip, yf + 0.5 * (1 - toB), 0.55 * jerk((k - 0.4) / 0.25) * (1 - jerk((k - 0.75) / 0.25)), 'YXZ'); aq.setFromEuler(ae); ladle.root.quaternion.slerp(aq, damp(16));
      a1.set(G.x - 0.02, G.h + 0.16 - (G.h + 0.145 - room.sack.level) * jerk((k - 0.42) / 0.25) + (G.h + 0.205 - room.sack.level) * jerk((k - 0.75) / 0.3), G.z); a1.lerp(a2.set(B.x, top + 0.12 - 0.03 * tip, B.z), toB); a1.y += 0.05 * Math.sin(Math.PI * toB); goal.copy(a1).sub(a2.set(-0.137, 0, 0).applyQuaternion(ladle.root.quaternion)); reach(goal, 17, dt); ladle.root.position.copy(hp);
      if (k > 0.66 && !M.dug) { M.dug = true; sound.dig(); M.drag = amt; room.sack.dig(amt); mortar.puff(G.x, G.h + 0.05, G.z, 0.1); } const H = ladle.heap; H.visible = M.dug && M.drag > 0.02; H.scale.setScalar(Math.cbrt(Math.max(0.01, M.drag)));
      const pours = tip > 0.6 && M.drag > 0; if (pours) { const q = Math.min(M.drag, dt * amt / 0.7); M.drag -= q; if (M.drag < 1e-3) M.drag = 0; a3.set(-0.137, 0, 0).applyQuaternion(ladle.root.quaternion).add(hp); mortar.addPowder(q, B.x + (a3.x - B.x) * 0.5 + (Math.random() - 0.5) * 0.07, B.z + (a3.z - B.z) * 0.5 + (Math.random() - 0.5) * 0.07); a4.set(Math.cos(yf), 0, -Math.sin(yf)); const px = a3.x, py = a3.y, pz = a3.z; a3.y -= 0.03; mortar.fall(a3, a4, 0.052, mortar.level + y0); mortar.dust(px, py - 0.03, pz, Math.ceil(dt * 900)); if (Math.random() < dt * 26) mortar.puff(B.x, mortar.level + y0 + 0.05, B.z, 0.12); } else mortar.fall(null); sound.pour(pours ? 1 : 0, true);
      if (k > 2.8) { mortar.fall(null); M.left = Math.max(0, Math.round((M.left - amt) * 100) / 100); M.t = 0.0; M.dug = false; tire += 0.03; if (M.left <= 0) { sound.scrape(0, 0); M.mode = 'idle'; save(); } }
    } else if (M.mode === 'stir') {
      const lim = Math.max(0.03, mortar.radius - 0.056), h = !help && (ptr.over || ptr.down) ? aim(ptr.x, ptr.y, mortar.level + y0) : null; if (h) mixAt.set(h.x - B.x, 0, h.z - B.z); if (mixAt.length() > lim) mixAt.setLength(lim); const inn = k > 0.75 && !M.out, bottom = 0.022 + y0; goal.set(B.x + (inn ? mixAt.x : 0), M.out || k < 0.55 ? top + 0.05 : bottom, B.z + (inn ? mixAt.z : 0)); reach(goal, 11, dt); if (!M.out && hp.y < top) { const dx = hp.x - B.x, dz = hp.z - B.z, d = Math.hypot(dx, dz); if (d > lim) { hp.x = B.x + dx / d * lim; hp.z = B.z + dz / d * lim; } } hp.y = Math.max(bottom, hp.y);
      const on = ptr.down && !looking && hp.y < mortar.level + y0 + 0.03 && !M.out; M.spin += ((on ? 1 : 0) - M.spin) * damp(on ? 4 : 6); if (hp.y < mortar.level + y0) M.drag = mortar.stir(hp.x, hp.z, M.spin, dt, now); else M.drag = 0; sound.motor(M.spin, M.drag);
      // motor vuče u stranu i trese ruke
      const sh = M.spin * (0.5 + M.drag); mixer.root.position.copy(hp).add(a1.set(0.0009 * sh * Math.sin(now * 71), 0.0006 * sh * Math.sin(now * 93), 0.0009 * sh * Math.sin(now * 83))); mixer.root.rotation.set(-0.05 + 0.25 * (hp.z - B.z), yf, -0.25 * (hp.x - B.x) + 0.02 * M.drag * M.spin, 'YXZ'); mixer.shaft.rotation.y -= M.spin * dt * 34; mixer.root.updateMatrixWorld(true); const G = person.grip; mixer.leftGrip.getWorldPosition(G.p); G.yaw = yf; G.k = Math.min(1, G.k + dt * 4); if (on) { tire = Math.min(1, tire + dt * (0.012 + 0.03 * M.drag)); if (Math.random() < dt * 5) buzz(8); }
      if (M.out && hp.y > top + 0.02) { M.mode = 'idle'; M.t = 0; M.out = false; M.spin = 0; sound.motor(0, 0); save(); if (M.leave) endMix(); }
    }
    if (M.mode !== 'stir') sound.motor(0, 0);
  };

  // ---- krhotine: svaka se uhvati, otkine od ljepila i odnese na hrpu ----
  let gripF = 0.5, gripT = 0.5, gripS2 = 0;
  /** Prsti kreću prema zadanom stisku svojom brzinom. */
  const fingers = (f: number, th: number, small: number, dt: number, rate = 14) => { const q = 1 - Math.exp(-dt * rate); gripF += (f - gripF) * q; gripT += (th - gripT) * q; gripS2 += (small - gripS2) * (1 - Math.exp(-dt * 7)); picker.set(gripF, gripT, gripS2); };
  interface Shard { m: THREE.Mesh; i: number; seed: number; t: number; torn: boolean; done: boolean; g0: THREE.Vector3; gl: THREE.Vector3; q0: THREE.Quaternion; qh: THREE.Quaternion; pe: THREE.Vector3; qe: THREE.Quaternion; /** sitni komadi koje ruka zagrabi usput */ more: { m: THREE.Mesh; i: number; p0: THREE.Vector3; q0: THREE.Quaternion; d: THREE.Vector3; late: number }[] }
  interface Falling { m: THREE.Mesh; p0: THREE.Vector3; q0: THREE.Quaternion; p1: THREE.Vector3; q1: THREE.Quaternion; t: number }
  let pick: (View & { /** ruka kupi sama, dok igrač ne kaže da će on */ auto: boolean; drops: Falling[]; parts: { m: THREE.Mesh; i: number }[]; cur: Shard | null; queue: THREE.Mesh[]; total: number }) | null = null;
  const gone = new Set<number>(), rubble = new THREE.Group(), heapAt = { x: 0.715, z: 1.1 }, rubbleList: Broken[] = []; scene.add(rubble);
  const clearRubble = () => { rubble.clear(); rubbleList.length = 0; tippedN = 0; Object.assign(heapAt, { x: 0.715, z: 1.1 }); };
  const chip = (n: number, k: number) => { const v = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  /** Mjesto n-tog komada na hrpi. */
  const heapPose = (area: number, p: THREE.Vector3, q: THREE.Quaternion) => { const n = rubble.children.length, big = Math.min(1, area / 0.02), full = rubble.children.reduce((s, m) => s + Math.min(1, (m.userData.area as number) / 0.02), 0), layer = Math.floor(full / 2.6), a = n * 2.4 + chip(n, 1), rr = 0.035 + (0.075 + 0.045 * (1 - big)) * chip(n, 2) * (1 - Math.min(0.6, layer * 0.08)); /* sitni komadi se rasporede šire, pa hrpa raste koliko i krš */ p.set(heapAt.x + Math.cos(a) * rr, 0.0062 + layer * 0.0098, heapAt.z + Math.sin(a) * rr); q.setFromEuler(ae.set((chip(n, 3) - 0.5) * 0.2 * Math.min(1, layer), chip(n, 4) * 6.28, (chip(n, 5) - 0.5) * 0.2 * Math.min(1, layer), 'YXZ')); };
  const underside = (m: THREE.Mesh) => { const o = new THREE.Mesh(m.geometry, room.mortarMat); o.scale.set(0.84, 0.5, 0.84); o.position.y = -TILE.thick * 0.42; o.castShadow = true; m.add(o); };
  const loadRubble = (r0: NonNullable<SaveGame['rubble']>, broken: SaveGame['tileBroken'], left: number[]) => { Object.assign(heapAt, { x: r0.x, z: r0.z }); const put = (b: Broken, only?: number[]) => { for (const m of pieces(shatter(b, glaze))) { if (only && !only.includes(m.userData.id)) continue; underside(m); heapPose(m.userData.area, m.position, m.quaternion); rubble.add(m); } }; for (const b of r0.list) { put(b); rubbleList.push(b); } tippedN = Math.min(r0.n ?? 0, rubble.children.length); for (let i = 0; i < tippedN; i++) skip.add(rubble.children[rubble.children.length - 1] as THREE.Mesh, true); if (broken && left.length && shards) { put(broken, left); left.forEach(i => gone.add(i)); for (const m of pieces(shards)) if (gone.has(m.userData.id)) shards.remove(m); } };
  const startPick = () => {
    if (busy() || !shards || !tileBroken) return; if (levelGone) newLevel(); if (!rubbleList.length && !gone.size) { [heapAt.x, heapAt.z] = openSpot(0.17, body.x > 0.65 ? -0.385 : 0.45, -0.1); }
    tileMesh.updateMatrixWorld(true); landAll(); const parts = pieces(shards).map(m => ({ m, i: m.userData.id as number })), all = parts.length + gone.size; for (const q of parts) scene.attach(q.m); pick = { ...view(), auto: false, drops: [], parts, cur: null, queue: [], total: all }; back = null; levelAxis = 0; wiping = false; ptr.down = false; if (!parts.length) endPick(); // sve je već smrvljeno
  };
  /** Komad pod pokazivačem ili najbliži unutar deset centimetara. */
  const partAt = (x: number, z: number, d0 = 0.1) => { let best: THREE.Mesh | null = null; for (const { m } of pick!.parts) { if (pick!.cur?.m === m || pick!.cur?.more.some(q => q.m === m) || pick!.queue.includes(m)) continue; a1.set(x, m.position.y, z).applyMatrix4(am.copy(m.matrixWorld).invert()); const [cx, cz] = m.userData.c, d = inPoly(m.userData.poly, a1.x + cx, a1.z + cz) ? 0 : Math.hypot(a1.x, a1.z); if (d < d0) { d0 = d; best = m; } } return best; };
  const pickAt = (near2 = 0.1) => { const m = partAt(aimP.x, aimP.z, near2); if (m && pick!.queue.length < 8) pick!.queue.push(m); };
  const CRUMB = 0.0045, areaOf = (m: THREE.Mesh) => m.userData.area as number;
  /** Redoslijed kad ruka kupi sama: prvo veliki komadi, pa sitni ondje gdje ih je najviše na hrpi. */
  const chooseShard = () => {
    const P = pick!, big = P.parts.filter(q => areaOf(q.m) >= CRUMB); if (big.length) return big.reduce((a, b) => areaOf(b.m) > areaOf(a.m) ? b : a).m;
    let best: THREE.Mesh | undefined, most = -1; for (const { m } of P.parts) { const n = P.parts.filter(q => Math.hypot(q.m.position.x - m.position.x, q.m.position.z - m.position.z) < 0.08).length; if (n > most) { most = n; best = m; } } return best;
  };
  const nextShard = () => { const P = pick!, m = P.queue.shift() ?? (P.auto ? chooseShard() : undefined); if (!m) return; const i = P.parts.find(q => q.m === m)!.i; m.updateMatrixWorld(true);
    // hvata se za rub bliži igraču
    let best = -9; const gl = new THREE.Vector3(), [cx, cz] = m.userData.c, out = a2.set(base.x - m.position.x, 0, base.z - m.position.z).normalize(); for (const [x, z] of m.userData.poly as number[][]) { a1.set(x - cx, 0, z - cz); const v = a3.copy(a1).applyQuaternion(m.quaternion).dot(out); if (v > best) { best = v; gl.copy(a1); } } gl.multiplyScalar(0.86); const g0 = a1.copy(gl).applyQuaternion(m.quaternion).add(m.position).clone(), dir = a3.copy(m.position).sub(g0).setY(0); if (dir.lengthSq() < 1e-6) dir.copy(out).negate(); dir.normalize(); const axis = new THREE.Vector3(0, 1, 0).cross(dir), qe = new THREE.Quaternion(), pe = new THREE.Vector3(); heapPose(m.userData.area, pe, qe);
    P.cur = { m, i, seed: 0, t: 0, torn: false, done: false, g0, gl, q0: m.quaternion.clone(), qh: new THREE.Quaternion().setFromAxisAngle(axis, 0.95).multiply(m.quaternion), pe, qe, more: [] };
    if (P.auto) { const near3 = P.parts.filter(q => q.m !== m && areaOf(q.m) < CRUMB).map(q => ({ q, l: Math.hypot(q.m.position.x - g0.x, q.m.position.z - g0.z) })).filter(q => q.l < 0.115).sort((a, b) => a.l - b.l).slice(0, areaOf(m) < CRUMB ? 8 : 4);
      near3.forEach(({ q }, n) => { const a = n * 2.4 + chip(n, 6); q.m.updateMatrixWorld(true); P.cur!.more.push({ m: q.m, i: q.i, p0: q.m.position.clone(), q0: q.m.quaternion.clone(), d: new THREE.Vector3(Math.cos(a) * 0.013, -0.004 - 0.006 * chip(n, 7), Math.sin(a) * 0.013), late: 0.12 * chip(n, 8) }); }); P.queue = P.queue.filter(v => !P.cur!.more.some(q => q.m === v)); }
  };
  /** Komad ode iz ležaja na hrpu. */
  const shardGone = (m: THREE.Mesh, i: number) => { const P = pick!; rubble.add(m); gone.add(i); P.parts = P.parts.filter(q => q.m !== m); const cr = shards?.userData.crumbs as THREE.InstancedMesh | undefined; if (cr) cr.count = Math.floor(cr.count * P.parts.length / (P.parts.length + 1)); };
  const dropsFall = (dt: number) => { const P = pick!; for (const q of P.drops) { q.t = Math.min(1, q.t + dt / 0.2); q.m.position.lerpVectors(q.p0, q.p1, q.t); q.m.position.y = q.p0.y + (q.p1.y - q.p0.y) * q.t * q.t; q.m.quaternion.copy(q.q0).slerp(q.q1, q.t); } P.drops = P.drops.filter(q => q.t < 1); };
  let tip3 = 0;
  const pickStep = (dt: number) => {
    const P = pick!, C = P.cur!, m = C.m, area = Math.min(1, m.userData.area / 0.02), quick = (1.55 - 0.55 * area) * (P.auto ? 1.35 + 0.35 * clamp((P.total - 8) / 20, 0, 1) : 1), stick = 0.32 + 0.4 * info.contact * area, A = 0.5, CL = 0.2, Bt = A + CL + stick, E = Bt + 0.8, F = E + 0.34, small = 1 - THREE.MathUtils.smoothstep(m.userData.area, 0.0012, 0.004); near(C.t < Bt ? C.g0.x : heapAt.x, C.t < Bt ? C.g0.z : heapAt.z, 0.66, dt); if (C.t < A && C.t + dt * quick >= A && hp.distanceTo(C.g0) > 0.035) C.t = A - dt * quick * 1.01; C.t += dt * quick; /* sitno ide brže */ const t3 = C.t, G = a4.copy(C.g0); dropsFall(dt); prev.copy(hp);
    if (t3 < A) { goal.copy(C.g0); goal.y += 0.001 + 0.055 * (1 - jerk(t3 / A)); reach(goal, 18, dt); fingers(0.3 * (1 - area), 0.28 * (1 - area), small, dt, 11); /* prije hvata se šaka rastvori, za veći komad šire */ } else {
      if (t3 < E) fingers(jerk((t3 - A) / CL), 0.55 * jerk((t3 - A) / CL) + 0.45 * jerk((t3 - Bt + 0.06) / 0.22), small, dt, 40); else fingers(0.12, 0.1, small, dt, 17); /* nad hrpom popusti i pusti komad */
      const pull = clamp((t3 - A - CL) / stick, 0, 1), k = jerk((t3 - Bt) / (E - Bt)); aq.copy(C.q0).slerp(C.qh, 0.16 * pull * pull + 0.84 * jerk((t3 - Bt) / 0.3)); if (k > 0.45) aq.slerp(C.qe, jerk((k - 0.45) / 0.55)); a1.copy(C.gl).applyQuaternion(C.qe).add(C.pe); G.y += 0.014 * pull * pull; G.lerp(a1, k); G.y += 0.17 * Math.sin(Math.PI * Math.pow(k, 0.8)); if (t3 < Bt) { G.x += 0.0007 * Math.sin(now * 61) * pull; tire = Math.min(1, tire + dt * 0.05); if (Math.random() < dt * 9) sound.strain(0.4 * pull); }
      if (t3 >= Bt && !C.torn) { C.torn = true; const poly = m.userData.poly as number[][]; adhesive.lift(tile, (x, z) => inPoly(poly, x, z)); underside(m); for (const q of C.more) { const p3 = q.m.userData.poly as number[][]; adhesive.lift(tile, (x, z) => inPoly(p3, x, z)); underside(q.m); } sound.peel(0.35); sound.shard(0.35); buzz(18); if (Math.random() < 0.3) sound.grunt(0.3); }
      hp.lerp(G, 1 - Math.exp(-dt * 45)); if (!C.done) { m.quaternion.copy(aq); m.position.copy(hp).sub(a1.copy(C.gl).applyQuaternion(aq));
        // sitni komadi doklize pod prste i idu s rukom
        for (const q of C.more) { const k3 = jerk((t3 - A - q.late) / (CL + stick)); q.m.position.lerpVectors(q.p0, a1.copy(hp).add(q.d), k3); if (t3 < Bt) q.m.position.y = q.p0.y + 0.012 * k3 * k3; else q.m.position.y = Math.max(q.p0.y, q.m.position.y); } }
      if (t3 >= E && !C.done) { C.done = true; m.position.copy(C.pe); m.quaternion.copy(C.qe); shardGone(m, C.i); for (const q of C.more) { const p1 = new THREE.Vector3(), q1 = new THREE.Quaternion(); heapPose(areaOf(q.m), p1, q1); shardGone(q.m, q.i); P.drops.push({ m: q.m, p0: q.m.position.clone(), q0: q.m.quaternion.clone(), p1, q1, t: 0 }); } sound.shard(0.9); buzz(12); }
      if (t3 > E + 0.13) hp.y += dt * 0.42;
    }
    tip3 += ((t3 > A + CL && t3 < E ? 0.25 : 0) - tip3) * (1 - Math.exp(-dt * 10)); picker.root.position.copy(hp); picker.root.position.y += 0.002; picker.root.rotation.set(-0.12 - tip3, facing(hp.x, hp.z), 0, 'YXZ'); if (t3 < E) watch(t3 < Bt ? C.g0 : hp, P.yaw, 0.55, dt); else relax(P, dt); hv.multiplyScalar(0.9);
    if (t3 > F && !P.drops.length) { P.cur = null; if (P.queue.length || P.auto && P.parts.length) nextShard(); else if (!P.parts.length) endPick(); else save(); }
  };
  const endPick = () => { goHome({ ...(pick as View) }); const b = back; pick = null; rubbleList.push({ ...tileBroken! }); gone.clear(); breakTile(null); sawn = -1; tile.x += 0.03; tile.z += 0.05; tile.rot = 0; laid = false; coverage(); go('spread'); back = b; };
  // ---- krhotine s hrpe u korpu za šutu, šaku po šaku ----
  interface Dump extends View { m: THREE.Mesh | null; more: { m: THREE.Mesh; d: THREE.Vector3; q: THREE.Quaternion; p0: THREE.Vector3; q0: THREE.Quaternion }[]; g0: THREE.Vector3; gl: THREE.Vector3; q0: THREE.Quaternion; qh: THREE.Quaternion; stage: 'take' | 'carry' | 'drop'; t: number; n: number; stop: boolean }
  let dump: Dump | null = null, tippedN = 0; const tipped: Broken[] = [];
  /** Sve što je još na hrpi odmah završi u korpi. */
  const tipAll = () => { for (const m of [...rubble.children] as THREE.Mesh[]) skip.add(m, true); tipped.push(...rubbleList); clearRubble(); };
  const nextLoad = (D: Dump) => {
    // najprije ono što je na vrhu; sitno se pokupi u šaku zajedno
    const all = [...rubble.children] as THREE.Mesh[], m = D.m = all.sort((a, b) => b.position.y - a.position.y || (b.userData.area as number) - (a.userData.area as number))[0] ?? null; D.t = 0; D.stage = 'take'; D.more = []; if (!m) return; m.updateMatrixWorld(true);
    const [cx, cz] = m.userData.c, out = a2.set(base.x - m.position.x, 0, base.z - m.position.z).normalize(); let best = -9; for (const [x, z] of m.userData.poly as number[][]) { a1.set(x - cx, 0, z - cz); const v = a3.copy(a1).applyQuaternion(m.quaternion).dot(out); if (v > best) { best = v; D.gl.copy(a1); } } D.gl.multiplyScalar(0.84); D.q0.copy(m.quaternion); D.g0.copy(D.gl).applyQuaternion(m.quaternion).add(m.position);
    const dir = a3.copy(m.position).sub(D.g0).setY(0); if (dir.lengthSq() < 1e-6) dir.copy(out).negate(); dir.normalize(); D.qh.setFromAxisAngle(a1.set(0, 1, 0).cross(dir), 1.2).multiply(m.quaternion);
    let sum = m.userData.area as number; if (sum < 0.007) for (const o of all) { if (o === m || D.more.length > 7 || sum + o.userData.area > 0.011 || o.position.distanceTo(m.position) > 0.13) continue; sum += o.userData.area; const i = D.more.length; D.more.push({ m: o, d: new THREE.Vector3((Math.random() - 0.5) * 0.034, -0.012 - 0.0055 * i, (Math.random() - 0.5) * 0.034), q: new THREE.Quaternion().setFromEuler(new THREE.Euler((Math.random() - 0.5) * 1.1, Math.random() * 6, (Math.random() - 0.5) * 1.1)), p0: o.position.clone(), q0: o.quaternion.clone() }); }
  };
  /** Prazna vreća se zamijeni novom dok se ne gleda. */
  const newSack = () => { if (room.sack.left > 2.5) return; room.sack.left = SACK; note = { text: 'sack.new', till: now + 6 }; };
  const startDump = () => { if (busy() || !rubble.children.length) return; dump = { ...view(), m: null, more: [], g0: new THREE.Vector3(), gl: new THREE.Vector3(), q0: new THREE.Quaternion(), qh: new THREE.Quaternion(), stage: 'take', t: 0, n: 0, stop: false }; back = null; levelAxis = 0; wiping = false; ptr.down = false; ui.power(0, 0, 0); note.till = 0; nextLoad(dump); };
  const endDump = () => { const D = dump!; dump = null; if (!rubble.children.length) { tipped.push(...rubbleList); clearRubble(); note = { text: skip.full > 0.8 ? 'skip.full' : 'skip.done', till: now + 5 }; } goHome({ ...(D as View) }); save(); };
  const dumpStep = (dt0: number) => {
    const D = dump!, S = PROPS.skip, dt = dt0, quick = D.n > 2 ? 1.3 : 1.08, m = D.m; prev.copy(hp); if (!m) { endDump(); return; } D.t += dt * quick; const area = Math.min(1, m.userData.area / 0.02), small = 1 - THREE.MathUtils.smoothstep(m.userData.area, 0.0012, 0.004), rim = skip.root.position.y + S.h; let tilt4 = 0;
    if (D.stage === 'take') {
      near(D.g0.x, D.g0.z, 0.62, dt); const d = Math.hypot(hp.x - D.g0.x, hp.z - D.g0.z); goal.copy(D.g0); goal.y += 0.002 + Math.min(0.06, d * 0.8); hurdle(goal, 0.07); reach(goal, 17, dt); fingers(0.3 * (1 - area), 0.26 * (1 - area), small, dt, 12); watch(D.g0, D.yaw, 0.6, dt);
      if (hp.distanceTo(D.g0) < 0.013 || D.t > 3.2) { D.stage = 'carry'; D.t = 0; sound.shard(0.3); if (area > 0.7 && Math.random() < 0.35) sound.grunt(0.3); buzz(10); }
    } else {
      const over = D.stage === 'drop', shut = over ? 0 : jerk(D.t / 0.17); if (over) fingers(0.1, 0.08, small, dt, 20); else fingers(shut, 0.55 * shut + 0.42 * jerk((D.t - 0.15) / 0.2), small, dt, 36);
      const long = Math.max(...(m.userData.poly as number[][]).map(v => Math.hypot(v[0] - m.userData.c[0], v[1] - m.userData.c[1]))), high = rim + 0.05 + long * 1.5, flat4 = Math.hypot(hp.x - S.x, hp.z - S.z), up4 = D.t < 0.2 ? 0.002 : 1; near(S.x, S.z, 0.56, dt); watch(a1.set(S.x, rim * 0.7, S.z), D.yaw, 0.7, dt); tilt4 = 0.25;
      // najprije ravno gore, pa tek onda prema korpi: komad ne struže po rubu
      if (up4 < 1) goal.copy(D.g0).setY(D.g0.y + up4); else { goal.set(S.x, high, S.z); if (hp.y < high - 0.06 && flat4 > S.r * 0.5) { const k = clamp((flat4 - S.r - long * 0.7 - 0.05) / Math.max(0.05, flat4), 0, 1) * clamp((hp.y - D.g0.y) / 0.08, 0, 1); goal.x = hp.x + (S.x - hp.x) * k; goal.z = hp.z + (S.z - hp.z) * k; } } reach(goal, over ? 8 : 13, dt);
      if (!over) {
        aq.copy(D.q0).slerp(D.qh, jerk((D.t - 0.17) / 0.4)); m.quaternion.copy(aq); m.position.copy(hp).sub(a1.copy(D.gl).applyQuaternion(aq)); const k = jerk(D.t / 0.22); for (const o of D.more) { o.m.position.copy(o.p0).lerp(a1.copy(hp).add(o.d), k); o.m.quaternion.copy(o.q0).slerp(o.q, k); }
        if (flat4 < 0.045 && hp.y > high - 0.05 || D.t > 4) { D.stage = 'drop'; D.t = 0; for (const o of [m, ...D.more.map(q => q.m)]) { skip.add(o); tippedN++; } D.n++; }
      } else if (D.t > 0.3) { if (D.stop) endDump(); else nextLoad(D); if (dump && !dump.m) endDump(); }
    }
    tip3 += (tilt4 - tip3) * (1 - Math.exp(-dt * 9)); picker.root.position.copy(hp); picker.root.position.y += 0.002; picker.root.rotation.set(-0.12 - tip3, facing(hp.x, hp.z), 0, 'YXZ'); hv.multiplyScalar(0.94);
  };
  skip.onLand = k => { sound.shard(0.4 + 0.6 * k); buzz(8); if (k > 0.15) mortar.puff(PROPS.skip.x, skip.root.position.y + 0.16, PROPS.skip.z, 0.03 + 0.05 * k); };
  /** Je li pokazivač na hrpi krhotina? */
  const overHeap = (x: number, y: number) => { if (!rubble.children.length || !working() || phase === 'place') return false; const h = aim(x, y, 0.02); return !!h && Math.hypot(h.x - heapAt.x, h.z - heapAt.z) < 0.13; };

  // ---- nivelatori: klipse pod rub, klinovi kroz klipse, a kad se ljepilo stvrdne, čekićem uzduž fuge ----
  interface Nip extends View { q: Clip[]; wedge: boolean; t: number; beat: number; then: (() => void) | null }
  let nip: Nip | null = null, kickT = 0, kickAll = 0, clipSms = false; const kicks: Clip[] = [];
  /** Koliku razliku klin još povuče: ljepilo koje se hvata daje manje. */
  /** Koliko bi ljepilo najviše ispunilo kad pločica sjedne u razinu: ako je i to premalo, kucanje ne pomaže. */
  const cap4 = () => Math.min(1, info.fill * info.meanGap / TILE.bed); let tapHere = false, /** čekić, nivelator ili dizanje su na redu prije spužve */ first4 = false;
  const pullMax = () => PULL * (1 - 0.6 * clamp((age - 240) / 120, 0, 1));
  const startNip = (q: Clip[], wedge: boolean, then: Nip['then'] = null) => { if (busy() || !q.length) return; nip = { ...view(), q: [...q], wedge, t: 0, beat: 0, then }; back = null; levelAxis = 0; wiping = false; ptr.down = nudged = false; note.till = 0; ui.power(0, 0, 0); };
  const takeTile = () => { if (busy()) return; if (inBed().length) { note = { text: 'fish.block', till: now + 5 }; sound.plastic(0.2); return; } if (needCut()) { startSaw(true); return; } clips.plan(); startNip(clips.mine, false, () => go('place')); };
  const nipStep = (dt: number) => {
    const N = nip!, c = N.q[0], { wedge } = N, k = tail(c), A = 0.36, B = 0.2, E = A + (wedge ? 2 * B : B), grip = wedge ? TAIL : 0, h = wedge ? 0.0095 : 0.0215; near(c.x, c.z, 0.6, dt); prev.copy(hp);
    const at = (s: number) => a1.set(c.x + k.x * (grip + s), TOP + h + 0.05 * (1 - jerk(N.t / A)), c.z + k.z * (grip + s)), from4 = wedge ? 0.034 : 0.045;
    if (N.t < A && N.t + dt >= A && hp.distanceTo(at(from4)) > 0.022) N.t = A - dt * 1.01; N.t += dt; const t4 = N.t;
    // klin ide u dva poteza, klipsa u jednom
    at(t4 < A ? from4 : wedge ? 0.034 - 0.02 * jerk((t4 - A) / (B * 0.7)) - 0.014 * jerk((t4 - A - B) / (B * 0.7)) : 0.045 * (1 - jerk((t4 - A) / (B * 0.85)))); if (t4 < A) reach(goal.copy(a1), 19, dt); else hp.lerp(a1, 1 - Math.exp(-dt * 50));
    const free4 = t4 > E; fingers(free4 ? 0.35 : 0.86, free4 ? 0.3 : 0.84, 0.5, dt, 24); if (!free4 && t4 > 0.1 && !c.gone) (c.held ??= new THREE.Vector3()).set(hp.x - k.x * (wedge ? TAIL - SEAT : 0), hp.y - h, hp.z - k.z * (wedge ? TAIL - SEAT : 0));
    if (wedge && N.beat === 0 && t4 > A + B * 0.6) { N.beat = 1; sound.tick(); sound.plastic(0.12); buzz(8); }
    if (wedge && N.beat === 1 && t4 > A + B * 1.55) {
      N.beat = 2; const e = Math.abs(clips.gap(c, tile)), m = pullMax(); c.n = 1; c.held = null; buzz(14);
      if (e > m) { clips.pop(c, bits, c.a ? 1 : -1, 0.5); sound.crack(); sound.plastic(0.7); note = { text: 'clip.snap', till: now + 7, v: { v: mm(e), m: mm(m) } }; if (!clipSms) { clipSms = true; tell('sms.clip'); } N.q.length = 1; }
      else { clips.hold(tile); adhesive.squeeze(tile); info = adhesive.info(tile); sound.tick(); sound.plastic(0.2); }
    }
    if (!wedge && t4 >= E && c.set < 1) { c.set = 1; c.held = null; sound.plastic(0.1); sound.tick(); buzz(8); }
    if (t4 > E) hp.y += dt * 0.25;
    picker.root.position.copy(hp); picker.root.position.y += 0.002; picker.root.rotation.set(-0.12, facing(hp.x, hp.z), 0, 'YXZ'); watch(a2.set(c.x, TOP, c.z), N.yaw, 0.4, dt); hv.multiplyScalar(0.9); sound.scrape(0, 0);
    if (t4 > E + 0.09) { N.q.shift(); N.t = N.beat = 0; if (!N.q.length) { goHome({ ...(N as View) }); const b = back; nip = null; if (N.then) { N.then(); back = b; } else save(); } }
  };
  /** Udarac uzduž fuge: klipsa se odlomi na oslabljenom mjestu, a klin odleti. */
  const kick = (c: Clip, power: number) => { const v = c.a ? hv.x : hv.z; clips.pop(c, bits, Math.abs(v) > 0.15 ? Math.sign(v) : c.a ? 1 : -1, power); swingV = 1; sound.tick(); sound.plastic(0.3 + 0.4 * power); sound.tap(power * 0.4, 0.95); buzz(16); tire += 0.008; };
  /** Klinovi koji su na redu za odbijanje; čekić ih može i samo pomesti u prolazu. */
  const kickStep = (dt: number) => {
    const K = kicks[0]; if (K) { kickT += dt; aimP.x = K.x; aimP.z = K.z; const ok = Math.hypot(hp.x - K.x, hp.z - K.z) < 0.045; if (K.gone || ok || kickT > 6) { kicks.shift(); kickT = 0; if (!K.gone) kick(K, 0.4 + 0.3 * Math.random()); if (!kicks.length) save(); } }
    else if (phase === 'knock' && ptr.down && !miss && !looking && Math.hypot(hv.x, hv.z) > 0.25) { const c = clips.near(hp.x, hp.z, 0.034); if (c) kick(c, clamp(Math.hypot(hv.x, hv.z) * 0.6, 0.3, 1)); }
  };
  const kickNext = () => { let best: Clip | null = null, d = 1e9; const L = kicks[kicks.length - 1] ?? hp; for (const c of clips.floor) { const q = Math.hypot(c.x - L.x, c.z - L.z); if (!kicks.includes(c) && q < d) { d = q; best = c; } } if (best) kicks.push(best); };

  // ---- pauza: boca ili cigareta ----
  interface Rest extends View { /** visina na koju se boca digne iznad ostalih */ beat3?: number; kind: 'drink' | 'smoke' | 'gem' | 'food' | 'move'; t: number; beat: number; stop: boolean; puff: number; wisp: number; left: number; ash: number; /** čik ide na krpu */ lay?: boolean; from?: THREE.Vector3; /** gdje je žar bio u prošlom koraku */ tip?: THREE.Vector3 }
  let rest: Rest | null = null, drunk = 0; const btl = room.bottle.group, bHome = bar.things.btl.p, bQ = new THREE.Quaternion(), stubs: number[][] = [], stubG = new THREE.Group(); scene.add(stubG);
  const bottleLook = () => { bar.soda.litres = SODA * (1 - drunk); };
  const addStub = (x: number, z: number, a: number) => { const c = makeCig(); c.set(0.02, 0); c.root.rotation.set(Math.PI / 2 - 0.05, a, 0, 'YXZ'); c.root.position.set(x, 0.0045, z); stubG.add(c.root); stubs.push([x, z, a]); water.spot(x + Math.sin(a) * 0.03, 0, z + Math.cos(a) * 0.03, 0.012, 0.5, 1e6); };
  const clearStubs = () => { stubG.clear(); stubs.length = 0; };
  // ---- skrivene šale ----
  const eggs = new Eggs(raw => { ui.sms(raw); sound.ding(); smsAt = Math.max(smsAt, now + 14); }); water.bucket.add(eggs.duck); let canHit = 0, golden = false, goldSay = false, actAt = 0; const canRot = room.can.rotation.x;
  const overIt = (o: THREE.Object3D) => o.visible && ray.intersectObject(o, true)[0];
  const egg = (x: number, y: number) => {
    nd.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(nd, cam); if (tool && hp.distanceTo(cam.position) < 0.1) return false;
    if (overIt(eggs.duck)) { eggs.squeeze(); sound.squeak(); buzz(10); water.ripple(water.bucket.position.x, water.bucket.position.z, 0.004); if (Math.random() < 0.5) eggs.say('egg.duck'); return true; }
    if (overIt(room.can) || overIt(room.pipe)) { canHit = 1; sound.knock(); buzz(12); if (eggs.knock('pipe', 3, now)) window.setTimeout(() => { sound.burp(); eggs.say('egg.pipe'); }, 350); return true; }
    if (overIt(room.tag)) { sound.tap(0.15, 1); if (eggs.knock('tag', 3, now)) eggs.say('egg.tag'); return true; }
    return false;
  };
  const gild = () => trowel.root.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.metalness === 1) { m.color.setHex(0xffb52e); m.needsUpdate = true; } });
  ui.onTop.version = () => { sound.start(); sound.click(); if (golden || !eggs.knock('gold', 7, performance.now() / 1000)) return; golden = true; gild(); sound.good(); goldSay = true; };
  for (const k of ['pointerdown', 'keydown', 'wheel'] as const) addEventListener(k, () => { actAt = now; }, { passive: true });
  const eggStep = (dt: number) => {
    eggs.update(dt, now, water.level, !!dunk); if (canHit > 0.01) { canHit *= Math.exp(-dt * 5); room.can.rotation.x = canRot + 0.05 * canHit * Math.sin(now * 46); }
    if (working() && now - actAt > 75) { actAt = now + 420; eggs.say('egg.idle'); }
  };
  const startRest = (kind: 'drink' | 'smoke' | 'gem' | 'food') => {
    breakMenu = false; if (busy()) return; const G4 = bar.things; if (kind === 'drink' ? G4.btl.gone : kind === 'gem' && (G4.glass.gone || G4.jug.gone)) { cut(() => { tidyThings(false, body); note = { text: 'bar.new', till: now + 5 }; startRest(kind); }); return; }
    if (rag.burning) { startDouse(); return; } if (kind === 'drink' && drunk > 0.95) { note = { text: 'rest.empty', till: now + 4 }; return; } rest = newRest(kind); if (kind === 'gem') gem = newGem(); if (kind === 'food') eat = newEat(); back = null; wiping = false; levelAxis = 0; ptr.down = false; if (kind === 'smoke') cig.set(1, 0); };
  /** Šaka oko dršcaste stvari: os Y prati predmet, zapešće gleda prema ramenu. */
  let aimTwist = 0, twistTo = 0; const GRIPB = GRIP.btl, wrap = (p: THREE.Vector3, axis: THREE.Vector3, who: Tool = fist) => { a3.copy(base).sub(p); a3.addScaledVector(axis, -a3.dot(axis)); if (a3.lengthSq() < 1e-6) a3.set(0, 0, 1); a3.normalize(); if (who === grasp && aimTwist) a3.applyAxisAngle(axis, aimTwist); who.root.quaternion.setFromRotationMatrix(am.makeBasis(new THREE.Vector3().crossVectors(axis, a3), axis, a3)); };
  const camPt = (x: number, y: number, z: number, out: THREE.Vector3) => out.set(x, y, z).applyQuaternion(cam.quaternion).add(cam.position);
  /** Priđi raširenom šakom s desne strane, primakni dlan i tek onda stisni prste. Gotovo je kad `t` dođe do 0,7. */
  const SIDE = 0.012; const reachPts: Record<string, Float32Array> = {};
  /** Ostale stvari na hrpi kao prepreke. */
  const posts = (T: Thing) => things.filter(o => o !== T && !o.gone && o.h > 0.03).flatMap(o => o.key === 'gablec' ? [-0.066, 0, 0.066].map(k => ({ x: o.p.x + k * Math.cos(o.rot), z: o.p.z - k * Math.sin(o.rot), r: 0.046, top: o.p.y + food.tall })) : [{ x: o.p.x, z: o.p.z, r: o.r, top: o.p.y + o.h }]);
  const twistAt = (T: Thing, x: number, y: number, z: number, grip: number) => { const o0 = grasp.open; if (!reachPts[T.key]) { grasp.open = 1; reachPts[T.key] = handPoints(grasp.root, 14); grasp.open = o0; } return clearTwist(reachPts[T.key], x, y + grip, z, facing(x, z), SIDE, posts(T)); };
  /** Koliko visoko mora biti dno predmeta `T` na putu do cilja. */
  const over = (T: Thing, to: THREE.Vector3, grip: number, r = T.r) => Math.max(T.p.y + 0.02, overTop(hp.x, hp.z, to.x, to.z, hp.y - grip, r + 0.03, posts(T)) + 0.012) + grip;
  /** Iznad svega pokraj čega se spušta raširena šaka, a iznad same boce prsti prolaze oko nje. */
  const crest = (T: Thing, x: number, z: number) => { let y = T.p.y + T.h; for (const o of posts(T)) if (Math.hypot(o.x - x, o.z - z) < o.r + 0.13) y = Math.max(y, o.top); return y + 0.05; };
  /** Raširena šaka dođe iznad boce, spusti se oko nje, primakne dlan i tek onda stisne prste. Gotovo je kad `t` dođe do 0,7. */
  const seize = (R: { t: number; puff: number }, home: THREE.Vector3, grip: number, yaw0: number | null, dt: number) => {
    const T = things.find(o => o.p === home)!, g = R.puff; if (g === 0 && R.t === 0) aimTwist = twistTo = twistAt(T, home.x, home.y, home.z, grip); goal.copy(home); goal.y += grip; wrap(goal, a2.set(0, 1, 0), grasp); a4.set(1, 0, 0).applyQuaternion(grasp.root.quaternion); goal.addScaledVector(a4, SIDE * (1 - jerk(g / 0.4))); grasp.open = 1 - jerk((g - 0.3) / 0.7);
    if (g === 0) { const at = goal.y, d = Math.hypot(hp.x - goal.x, hp.z - goal.z); if (d > 0.006) { goal.y = crest(T, home.x, home.z) + 0.02; if (hp.y < goal.y - 0.05 && d > 0.02) { goal.x = hp.x; goal.z = hp.z; } } reach(goal, d > 0.006 ? 13 : 11, dt); if (Math.hypot(hp.x - goal.x, hp.z - goal.z, hp.y - at) < 0.006) R.puff = 0.001; } else { R.puff += dt / 0.4; hp.lerp(goal, 1 - Math.exp(-dt * 30)); hv.set(0, 0, 0); }
    R.t = R.puff >= 1 ? 0.7 : Math.min(0.69, R.t + dt); grasp.root.position.copy(hp); wrap(hp, a2.set(0, 1, 0), grasp); if (yaw0 !== null) watch(home, yaw0, 0.8, dt);
  };
  /** Prsti se rašire, dlan se odmakne, a šaka ode ravno gore i iz kadra. */
  const unhand = (T: Thing, t3: number, dt: number, exit = true) => {
    grasp.open = jerk(t3 / 0.26); a4.set(1, 0, 0).applyQuaternion(grasp.root.quaternion); if (t3 > 0.26) { const y = crest(T, T.p.x, T.p.z); if (hp.y < y - 0.02) goal.set(T.p.x + a4.x * SIDE, y + 0.02, T.p.z + a4.z * SIDE); else if (exit) camPt(0.3, -0.33, -0.24, goal); else goal.copy(hp); if (exit) goal.y = Math.max(goal.y, y, overTop(hp.x, hp.z, goal.x, goal.z, 9, 0.12, posts(T)) + 0.07); reach(goal, 12, dt); } else { hp.lerp(goal.set(T.p.x + a4.x * SIDE, hp.y, T.p.z + a4.z * SIDE), 1 - Math.exp(-dt * 14)); hv.set(0, 0, 0); }
    grasp.root.position.copy(hp); return t3 > 0.3 && (exit ? camPt(0.3, -0.33, -0.24, e4).setY(goal.y).distanceTo(hp) < 0.05 : hp.y > crest(T, T.p.x, T.p.z) - 0.02) || t3 > 1.6;
  }, e4 = new THREE.Vector3(), enter = () => { camPt(0.3, -0.33, -0.24, hp); hp.y = Math.max(hp.y, room.top + 0.12); hv.set(0, 0, 0); };
  const drinkStep = (dt: number) => {
    const R = rest!, damp = (q: number) => 1 - Math.exp(-dt * q), G = person.grip; if (R.t < 0.7) near(bHome.x, bHome.z, 0.74, dt); prev.copy(hp);
    if (R.t < 0.7) { seize(R, bHome, GRIPB, R.yaw, dt); return; }
    R.t += dt; const t3 = R.t;
    if (R.beat === 0) { R.beat = 1; sound.plastic(0.12); btl.parent!.updateMatrixWorld(); }
    const high = R.beat3 ??= Math.max(0.03, overTop(bHome.x, bHome.z, body.x + 0.33 * fwd.x + 0.06 * right.x, body.z + 0.33 * fwd.z + 0.06 * right.z, bHome.y, 0.075, posts(bar.things.btl)) + 0.012 - bHome.y), chest = jerk((t3 - 1.0) / 0.6) * (1 - jerk((t3 - 5.15) / 0.6)), mouth = jerk((t3 - 2.15) / 0.65) * (1 - jerk((t3 - 4.55) / 0.55)); aimTwist *= 1 - damp(chest > 0 ? 4 : 0); if (t3 > 5.2) aimTwist = 0; a1.copy(bHome); a2.set(body.x, 0, body.z).addScaledVector(fwd, 0.33).addScaledVector(right, 0.06); a2.y = body.h - 0.4; a1.lerp(a2, chest); a1.y = Math.max(a1.y, bHome.y + high * jerk((t3 - 0.7) / 0.4) * (1 - jerk((t3 - 5.7) / 0.42))); const axis = new THREE.Vector3(0, 1, 0); camPt(0.0, -0.062, -0.052, a2); const ax2 = new THREE.Vector3(0.12, -0.2 - 0.12 * Math.sin(Math.max(0, t3 - 2.8) * 1.4), 0.95).normalize().applyQuaternion(cam.quaternion); axis.lerp(ax2, mouth).normalize(); a2.addScaledVector(ax2, -0.292); a1.lerp(a2, mouth); btl.position.copy(a1); btl.quaternion.setFromUnitVectors(a2.set(0, 1, 0), axis).multiply(bQ); hp.copy(a1).addScaledVector(axis, GRIPB); wrap(hp, axis, grasp); grasp.open = jerk((t3 - 6.15) / 0.2); if (t3 > 6.3) hp.addScaledVector(a4.set(1, 0, 0).applyQuaternion(grasp.root.quaternion), 0.13 * jerk((t3 - 6.3) / 0.35)); grasp.root.position.copy(hp); hv.set(0, 0, 0);
    // lijeva odvrne čep pa ga vrati
    const cp = t3 < 2.3 ? jerk((t3 - 1.3) / 0.35) * (1 - jerk((t3 - 1.95) / 0.3)) : jerk((t3 - 5.0) / 0.2) * (1 - jerk((t3 - 5.35) / 0.2)); G.k = cp; if (cp > 0) { G.p.copy(a1).addScaledVector(axis, 0.331 + 0.24 * (1 - cp)).addScaledVector(right, -0.02); G.yaw = facing(G.p.x, G.p.z) - 0.6 + 0.5 * Math.sin(t3 * 14) * cp; } if (t3 > 1.8 && R.beat === 1) { R.beat = 2; sound.fizz(); } room.bottle.cap.visible = t3 < 1.8 || t3 > 5.3;
    if (t3 > 2.85 && t3 < 4.5 && t3 > 2.85 + (R.beat - 2) * 0.52) { R.beat++; sound.gulp(); drunk = Math.min(1, drunk + 0.035); promil = Math.max(0, promil - 0.012); bottleLook(); tire = Math.max(0.05, tire - 0.13); buzz(8); }
    const look = 0.12 * mouth; body.pitch += ((mouth > 0.05 ? look : -0.35) - body.pitch) * damp(mouth > 0.05 ? 4 : 2.5); if (t3 > 5.2) watch(bHome, R.yaw, 0.6, dt);
    if (t3 > 4.75 && R.beat < 20) { R.beat = 20; if (Math.random() < 0.45) sound.burp(); else sound.sigh(1); }
    if (t3 > 6.15 && R.beat < 30) { R.beat = 30; btl.position.copy(bHome); btl.quaternion.copy(bQ); sound.plastic(0.15); } if (t3 > 6.15) { btl.position.copy(bHome); btl.quaternion.copy(bQ); }
    if (t3 > 6.68) { G.k = 0; goHome({ ...(R as View) }); rest = null; save(); }
  };
  // ---- stvari s hrpe: kutija cigareta, boca, čaša i vrč ----
  const things = Object.values(bar.things), SODA = bar.soda.cap * 0.93, seat = (x: number, z: number, r: number) => { let y = groundAt(x, z); for (let a = 0; a < 6; a++) y = Math.max(y, groundAt(x + Math.cos(a * 1.047) * r * 0.8, z + Math.sin(a * 1.047) * r * 0.8)); return y; };
  const putThing = (T: Thing) => { const S = PROPS.stack; T.p.set(T.on ? S.x + T.x : T.x, 0, T.on ? S.z + T.z : T.z); T.p.y = T.on ? room.top : seat(T.p.x, T.p.z, T.r); T.group.position.copy(T.p); T.group.quaternion.setFromAxisAngle(UP, T.rot); if (T.key === 'btl') bQ.copy(T.group.quaternion); if (T.key === 'gablec') food.rest(); standAt(T.key, T.p, T.h, T.rot, T.gone || pinchy(T.key) && T.on); };
  const placeThings = () => { things.forEach(putThing); bar.grease.place(PROPS.stack.x, PROPS.stack.z, room.top, (x, z) => seat(x, z, 0.03)); };
  /** Najbliže mjesto na kojem stvar može stajati. Pločica koja se upravo slaže nije polica. */
  const landing = (T: Thing, x: number, z: number) => {
    const S = PROPS.stack, r = T.r, p = { x, z }, on = Math.abs(x - S.x) < 0.2 && Math.abs(z - S.z) < 0.2; let moved = 0;
    const circ = (cx: number, cz: number, m: number) => { const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz); if (d >= m) return; moved += m - d; const k = d > 1e-5 ? m / d : 0; p.x = cx + (k ? dx * k : m); p.z = cz + dz * k; };
    const box = (cx: number, cz: number, hx: number, hz: number) => { const nx = clamp(p.x, cx - hx, cx + hx), nz = clamp(p.z, cz - hz, cz + hz), d = Math.hypot(p.x - nx, p.z - nz); if (d >= r) return; if (d > 1e-5) { moved += r - d; p.x = nx + (p.x - nx) / d * r; p.z = nz + (p.z - nz) / d * r; return; } moved += r; const ox = hx - Math.abs(p.x - cx), oz = hz - Math.abs(p.z - cz); if (ox < oz) p.x = cx + Math.sign(p.x - cx || 1) * (hx + r); else p.z = cz + Math.sign(p.z - cz || 1) * (hz + r); };
    const wall = (x0: number, x1: number, z0: number, z1: number) => { const a = p.x, b = p.z; p.x = clamp(a, x0 + r, x1 - r); p.z = clamp(b, z0 + r, z1 - r); moved += Math.abs(a - p.x) + Math.abs(b - p.z); };
    for (let k = 0; k < 9; k++) {
      moved = 0; for (const O of things) if (O !== T && !O.gone && O.on === on) circ(O.p.x, O.p.z, r + O.r + 0.004);
      if (on) wall(S.x - 0.2, S.x + 0.2, S.z - 0.2, S.z + 0.2); else {
        box(S.x, S.z, 0.206, 0.206); box(PROPS.bag.x, PROPS.bag.z, 0.11, 0.21); if (!after()) box(TARGET[0], TARGET[1], PIECE.hx + 0.004, PIECE.hz + 0.004); if (!radio.broken) box(room.radio.group.position.x, room.radio.group.position.z, 0.142, 0.08); if (backTile.visible) box(backTile.position.x, backTile.position.z, 0.225, 0.225);
        for (const c of clips.wedged) circ(c.x, c.z, r + 0.035); for (const [a, b] of old.spots()) circ(a, b, r + 0.012); for (const B of tubs()) circ(B.x, B.z, B.r + r + 0.006); if (rubble.children.length) circ(heapAt.x, heapAt.z, 0.13 + r); circ(body.x, body.z, 0.17 + r); wall(0.006, 2.394, 0.006, HALL.end - 0.06);
      } if (moved < 1e-4) break;
    } return { x: p.x, z: p.z, on, ok: moved < 0.002, y: on ? room.top : seat(p.x, p.z, r) };
  };
  /** Prije sljedećeg koraka: razbijeno se pomete i zamijeni, a što smeta poslu vrati se na hrpu. */
  const tidyThings = (all: boolean, K: { x: number; z: number }) => {
    if (sponge === ragT) dropRag(false); if (rag.char > 0.03 && !rag.burning) { bar.things.krpa.gone = true; other.dirt = 0; other.soak = 0.03; } bar.face(K.x - PROPS.stack.x, K.z - PROPS.stack.z); const got = bar.renew(); if (got.includes('btl')) { drunk = 0; bottleLook(); } for (const T of things) { putThing(T); if (T.on) continue; const L = landing(T, T.x, T.z); if (all || !L.ok || L.on || Math.hypot(L.x - T.x, L.z - T.z) > 0.004 || Math.hypot(T.x - K.x, T.z - K.z) < 0.34 || Math.hypot(T.x - K.x, T.z - K.z) > 1.5) bar.sendHome(T.key); }
    placeThings(); if (things.some(a => a.on && things.some(b => b !== a && b.on && Math.hypot(a.x - b.x, a.z - b.z) < a.r + b.r))) for (const T of things) if (T.on) bar.sendHome(T.key);
    placeThings(); return got;
  };
  /** Što je pod pokazivačem; prst smije i malo promašiti. */
  const overThing = (x: number, y: number, wide = false): Key | null => { for (const [a, b] of wide ? [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]] : [[0, 0]]) { nd.set((x + a) / innerWidth * 2 - 1, 1 - (y + b) / innerHeight * 2); ray.setFromCamera(nd, cam); let best: Key | null = null, d = 1e9; for (const T of things) { if (T.gone) continue; const h = ray.intersectObject(T.group, true)[0]; if (h && h.distance < d) { d = h.distance; best = T.key; } } if (best) return best; } return null; };
  const spill = (p: THREE.Vector3, l: number) => { if (l < 0.004) return; const R = 0.04 + 0.13 * Math.sqrt(l), at = (x: number, z: number) => bar.debris.ground(x, z); for (let i = Math.min(30, 5 + Math.round(l * 45)); i > 0; i--) { const a = Math.random() * 6.28, d = R * Math.sqrt(Math.random()), x = clamp(p.x + Math.cos(a) * d, 0.02, 2.38), z = Math.max(0.02, p.z + Math.sin(a) * d); water.spot(x, at(x, z), z, 0.02 + 0.045 * Math.random() * Math.sqrt(0.2 + l), 0.42, 150 + 60 * Math.random()); } for (let i = Math.min(26, 6 + Math.round(l * 50)); i > 0; i--) { const a = Math.random() * 6.28, v = 0.3 + 0.8 * Math.random(); water.drop(p.x + Math.cos(a) * 0.03, p.y + 0.03 + 0.06 * Math.random(), p.z + Math.sin(a) * 0.03, Math.cos(a) * v, 0.4 + 0.7 * Math.random(), Math.sin(a) * v, 0.0012 + 0.0016 * Math.random()); } };
  /** Udarac u stvar: slab je samo zazveči, a jači razbije staklo i prolije što je unutra. */
  const hitThing = (T: Thing, power: number, x: number, z: number) => {
    if (T.key === 'cigs') { T.group.scale.y = Math.max(0.28, T.group.scale.y * (1 - 0.6 * power)); sound.plastic(0.1); buzz(10); return; }
    if (T.key === 'krpa') { rag.mash(power); sound.flop(other.soak); if (other.soak > 0.4) spill(T.p, 0.02); buzz(10); return; }
    if (T.key === 'slices') { bar.slices.mash(power); sound.plop(); buzz(12); return; }
    // kruh se samo spljošti
    if (T.key === 'gablec') { if (food.eaten) { sound.paper(0.6); return; } food.flatten(0.15 + power * 0.75); T.h = food.tall; putThing(T); food.crumb(a1.set(T.p.x, T.p.y + 0.03, T.p.z), 10 + Math.round(26 * power), 0.3 * power, 0.05); sound.plop(); sound.paper(0.8); buzz(18); if (power > 0.4 && now > glassAt) { glassAt = now + 12; tell('sms.squash'); } save(); return; }
    if (power < 0.28) { sound.clink(0.8); buzz(10); if (!T.on) { const dx = T.p.x - x, dz = T.p.z - z, d = Math.hypot(dx, dz) || 1, L = landing(T, T.x + dx / d * 0.05 * power, T.z + dz / d * 0.05 * power); if (L.ok && !L.on) { T.x = L.x; T.z = L.z; putThing(T); } } return; }
    const l = bar.shatter(T.key, x, z, power); if (T.key === 'btl') drunk = 1; putThing(T); sound.glass(); sound.crack(); window.setTimeout(() => sound.shard(0.8), 130); buzz(35); spill(T.p, l); if (now > glassAt) { glassAt = now + 12; tell(T.key === 'beer' ? 'sms.spill' : 'sms.glass'); } save();
  };
  let glassAt = 0, clinkAt = 0, blow: { T: Thing; power: number; at: number } | null = null;
  /** Vani od `d`: stvar koju alat na (x, z) dodiruje. Ono na hrpi je izvan dohvata alata. */
  const touching = (x: number, z: number, d: number) => things.find(T => !T.gone && Math.hypot(T.p.x - x, T.p.z - z) - T.r < (T.on || pinchy(T.key) ? 0 : d));

  /** Stvar u šaci, `axis` je njezina uspravna os. */
  let holdYaw = 0; const inHand = (T: Thing, axis: THREE.Vector3, grip: number) => { aimTwist += (twistTo - aimTwist) * 0.07; wrap(hp, axis, grasp); a4.set(0, 0, 1).applyQuaternion(grasp.root.quaternion); const hy = Math.atan2(a4.x, a4.z), dy4 = Math.atan2(Math.sin(hy - holdYaw), Math.cos(hy - holdYaw)); holdYaw = hy; if (axis.y > 0.95 && Math.abs(dy4) < 0.2) T.rot += dy4; /* boca se okreće zajedno sa šakom */ grasp.root.position.copy(hp); T.group.position.copy(hp).addScaledVector(axis, -grip); T.group.quaternion.setFromUnitVectors(UP, axis).multiply(rq.setFromAxisAngle(UP, T.rot)); };
  /** Prvo gore, pa u stranu, pa dolje. */
  const rise = (to: THREE.Vector3, y: number) => { const d = Math.hypot(hp.x - to.x, hp.z - to.z); if (d < 0.025) return; if (hp.y < y - 0.025) { to.x = hp.x; to.z = hp.z; to.y = y; } else to.y = Math.max(to.y, y); };
  /** Šaka popusti i odmakne se. */
  const letGo = (t3: number, dt: number) => { grasp.open = jerk(t3 / 0.2); if (t3 > 0.14) hp.addScaledVector(a4.set(1, 0, 0).applyQuaternion(grasp.root.quaternion), 0.5 * dt); grasp.root.position.copy(hp); return t3 > 0.42; };
  const jugGrip = (yaw3: number, tilt: number, out: THREE.Vector3) => out.copy(GRIP.jug).applyQuaternion(aq.setFromEuler(ae.set(0, yaw3, tilt, 'YXZ')));
  /** Koliko prsti smiju biti otvoreni kad je šaka još `k` puta do ručke, a da ne uđu u staklo. */
  const hookOpen = (k: number) => clamp(0.06 + 1.45 * k, 0, 1) * (k > 0 ? 1 : 0);
  /** Otvorena šaka priđe ručki vrča i stisne je. */
  const grabJug = (S: { t: number; puff: number }, dt: number) => {
    const J = bar.things.jug, k = 1 - jerk(S.puff / 0.95), c = Math.cos(J.rot), s = Math.sin(J.rot); goal.copy(J.p).add(jugGrip(J.rot, 0, a1)); goal.x += (c * 0.07 + s * 0.03) * k; goal.z += (-s * 0.07 + c * 0.03) * k; hook.open = hookOpen(k); S.t += dt; if (S.puff === 0) { const gx = goal.x, gz = goal.z; if (Math.hypot(hp.x - gx, hp.z - gz) > 0.02) { const top3 = Math.max(crest(J, J.p.x, J.p.z), overTop(hp.x, hp.z, gx, gz, 9, 0.11, posts(J)) + 0.08); if (hp.y < top3 - 0.03) goal.set(hp.x, top3 + 0.02, hp.z); else goal.y = top3; } }
    if (S.puff === 0) { goal.y += 0.05 * (1 - jerk(S.t / 0.5)); reach(goal, 15, dt); if (S.t > 0.3 && hp.distanceTo(goal) < 0.02 && hp.y < J.p.y + 0.16) S.puff = 0.001; } else { S.puff += dt / 0.45; hp.lerp(goal, 1 - Math.exp(-dt * 30)); hv.set(0, 0, 0); }
    hook.root.position.copy(hp); hook.root.rotation.set(0, J.rot, 0, 'YXZ'); return S.puff >= 1;
  };
  const holdJug = (yaw3: number, tilt: number) => { const g = bar.things.jug.group; jugGrip(yaw3, tilt, a1); g.quaternion.copy(aq); g.position.copy(hp).sub(a1); hook.root.quaternion.copy(aq); hook.root.position.copy(hp); };
  const freeJug = (t3: number, dt: number) => { const J = bar.things.jug, k = jerk(t3 / 0.4), c = Math.cos(J.rot), s = Math.sin(J.rot); hook.open = hookOpen(k); if (t3 < 0.42) { hp.copy(J.p).add(jugGrip(J.rot, 0, a1)); hp.x += (c * 0.07 + s * 0.03) * k; hp.z += (-s * 0.07 + c * 0.03) * k; } else hp.y += dt * 0.8; hook.root.position.copy(hp); return t3 > (gem ? 0.8 : 0.5); };

  // ---- krpa: uzmi, obriši, odloži, zapali i ugasi ----
  let lay: { t: number; then: () => void } | null = null, douse: View & { t: number; beat: number; l: number } | null = null, ragFall = 0, ragV = 0, wrung = false, ashed = false;
  const restRag = () => { const T = bar.things.krpa; rag.pose(0, T.on ? { x: T.x, z: T.z, rot: T.rot } : null); T.h = 0.012 + rag.peak * 0.4; if (other.soak > 0.35) for (let i = 0; i < 4; i++) water.spot(T.p.x + (Math.random() - 0.5) * 0.12, T.p.y + 0.0012, T.p.z + (Math.random() - 0.5) * 0.1, 0.04 + 0.03 * Math.random(), 0.2 + 0.3 * other.soak, 60); };
  const loadRag = (a?: number[]) => { rag.renew(); ragFall = 0; wrung = false; cig.root.visible = false; other.dirt = a?.[0] ?? 0; other.soak = a?.[1] ?? 0.03; rag.char = a?.[2] ?? 0; rag.skin.fat = a?.[3] ?? 0; rag.skin.blot(other.dirt); if (a) return; /* starija igra: krpa stane gdje ima mjesta */ placeThings(); const T = bar.things.krpa, S = PROPS.stack, L = landing(T, S.x + T.x, S.z + T.z); if (L.ok) { T.x = L.x - S.x; T.z = L.z - S.z; } };
  /** Krpa se uhvati prstima, podigne i skupi u šaku. */
  // ---- što leži po podu: gleter to gura, a ruka vadi iz ljepila, pere i odlaže ----
  const loose = [old, bar.debris, radio.debris], strings = new Strings(room.mortarMat); scene.add(strings.mesh); for (const d of [...loose, bits]) { d.clay = room.mortarMat; d.soft = (x, z) => adhesive.at(x, z); }
  let grime = 0, jam = 0, jamY = 0, pushAt = 0; const gunk = new Mud(trowel.root, trowel.root.children.slice(0, 8).filter(m => (m as THREE.Mesh).isMesh) as THREE.Mesh[], [0.13, 0.055, 0.0022], room.mortarMat, 9, 1);
  interface Fish extends View { b: Bit; from: Debris; stage: 'go' | 'pull' | 'look' | 'wash' | 'put'; t: number; beat: number; g: THREE.Vector3; q0: THREE.Quaternion; g0: THREE.Vector3; stuck: number; to: { x: number; y: number; z: number } | null; clean: boolean; drip: number }
  let fish: Fish | null = null, pendF: { b: Bit; x: number; y: number; id: number } | null = null, pendH: { x: number; y: number; id: number } | null = null;
  /** Komadi u ležaju pločice koja je na redu. */
  const inBed = () => loose.flatMap(d => d.list.filter(b => !b.held && Math.abs(b.o.position.x - TARGET[0]) < PIECE.hx + 0.004 && Math.abs(b.o.position.z - TARGET[1]) < PIECE.hz + 0.004));
  const overLoose = (x: number, y: number, wide = false): Bit | null => { if (phase !== 'spread' && phase !== 'wash' || busy()) return null; for (const [a, b] of wide ? [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]] : [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]]) { nd.set((x + a) / innerWidth * 2 - 1, 1 - (y + b) / innerHeight * 2); ray.setFromCamera(nd, cam); let best: Bit | null = null, m = 1e9; for (const d of loose) for (const q of d.list) { if (q.held || q.o.position.y > 0.12) continue; const h = ray.intersectObject(q.o, true)[0]; if (h && h.distance < m) { m = h.distance; best = q; } } if (best) return best; } return null; };
  /** Ondje nešto čvrsto stoji, pa komad nema kamo. */
  const blocked4 = (x: number, z: number, r: number) => { const e = Math.max(r, 0.074); /* uza zid ostane mjesta da oštrica dođe iza komada */ if (x < e || z < e || x > 2.4 - e || z > HALL.end - e) return true; for (const k of ['bucket', 'water', 'pot', 'skip', 'stack', 'bag', 'radio', 'btl', 'glass', 'jug', 'beer'] as const) { const S = solids[k]; if (S.y1 > 0.03 && S.y0 < 0.05 && flat(S, x, z) < r) return true; } return false; };
  const plough = (dt: number, sp: number) => {
    let n = 0; for (const d of loose) { const r = d.sweep(prev.x, prev.z, hp.x, hp.z, yaw, 0.14, dt, blocked4); n += r.n; if (r.jam) { jam = now + 0.25; jamY = r.jam + 0.006; } }
    // i ono što je igrač ostavio na pločicama
    const nx = -Math.sin(yaw), nz = Math.cos(yaw), f = Math.sign((hp.x - prev.x) * nx + (hp.z - prev.z) * nz); if (f) for (const T of things) { if (T.gone || T.on || T.key === 'krpa' && rag.burning) continue; const dx = T.p.x - hp.x, dz = T.p.z - hp.z, u = dx * -nz + dz * nx, u2 = Math.abs(u), v = (dx * nx + dz * nz) * f, need = T.r + 0.012; if (u2 > 0.14 + T.r * 0.6 || v >= need || v < -T.r * 0.3) continue; const m = Math.min(need - v, 0.03), L = landing(T, T.x + nx * f * m, T.z + nz * f * m); if (!L.ok || L.on) continue; T.x = L.x; T.z = L.z; putThing(T); n++; }
    if (n && now > pushAt) { pushAt = now + 0.13 + 0.12 * Math.random(); sound.plastic(Math.min(0.14, 0.03 + 0.12 * sp)); }
  };
  const startFish = (b: Bit) => {
    const from = loose.find(d => d.list.includes(b)); if (busy() || !from) return; const h = [b.hx, b.hy, b.hz], i = h.indexOf(Math.max(...h)), g = new THREE.Vector3().setComponent(i, h[i] * 0.84), q0 = b.o.quaternion.clone(), a = a1.copy(g).applyQuaternion(q0); if ((a.x * (base.x - b.o.position.x) + a.z * (base.z - b.o.position.z)) < 0) g.negate();
    fish = { ...view(), b, from, stage: 'go', t: 0, beat: 0, g, q0, g0: g.clone().applyQuaternion(q0).add(b.o.position), stuck: adhesive.at(b.o.position.x, b.o.position.z) > 0.0012 ? 1 : 0, to: null, clean: false, drip: 0 }; back = null; ptr.down = false; ui.power(0, 0, 0); note.till = 0;
  };
  const fishWash = () => { const F = fish; if (!F || F.stage !== 'look') return; F.stage = 'wash'; F.t = F.beat = 0; };
  const fishPut = (x?: number, z?: number) => {
    const F = fish; if (!F || F.stage !== 'look') return; const r = Math.max(F.b.hx, F.b.hz, 0.02) + 0.012, T = { r, on: false } as Thing, B = PROPS.water; let best: { x: number; y: number; z: number } | null = null, low4 = 1e9;
    if (x !== undefined && z !== undefined) { const L = landing(T, x, z); if (!L.on) best = { x: L.x, y: L.y, z: L.z }; }
    if (!best) for (let i = 0; i < 160; i++) { const a = i * 2.4, d = 0.31 + 0.004 * i, X = B.x + Math.cos(a) * d, Z = B.z + Math.sin(a) * d, L = landing(T, X, Z); if (!L.ok || L.on || L.y < 0 || TALL.some(k => k !== 'stack' && solids[k].y1 > 0.05 && flat(solids[k], L.x, L.z) < 0.11)) continue; const bx = body.x - L.x, bz = body.z - L.z, u = clamp(((B.x - L.x) * bx + (B.z - L.z) * bz) / (bx * bx + bz * bz || 1), 0, 1), gap = Math.hypot(L.x + bx * u - B.x, L.z + bz * u - B.z), c = d + 1.3 * Math.hypot(X - body.x, Z - body.z) + 6 * Math.max(0, B.r + 0.11 - gap); if (c < low4) { low4 = c; best = { x: L.x, y: L.y, z: L.z }; } }
    F.to = best ?? { x: body.x + 0.3, y: 0, z: body.z - 0.3 }; F.stage = 'put'; F.t = F.beat = 0;
  };
  const fishStep = (dt: number) => {
    const F = fish!, { b } = F, o = b.o, W = water.level + water.bucket.position.y, B = PROPS.water; F.t += dt; prev.copy(hp); let shut = 1; const q = aq.copy(F.q0);
    if (F.stage === 'go') {
      near(F.g0.x, F.g0.z, 0.62, dt); const d = Math.hypot(hp.x - F.g0.x, hp.z - F.g0.z); goal.copy(F.g0); goal.y += 0.004 + Math.min(0.05, d * 0.7); hurdle(goal, 0.06); reach(goal, 15, dt); shut = 0; if (hp.distanceTo(F.g0) < 0.011 || F.t > 3) { F.stage = 'pull'; F.t = 0; b.held = true; sound.plastic(0.06); } watch(F.g0, F.yaw, 0.55, dt);
    } else if (F.stage === 'pull') {
      const D = F.stuck ? 0.6 : 0.16, k = clamp((F.t - 0.16) / D, 0, 1); shut = 1; goal.copy(F.g0); goal.y += 0.009 * k * k; if (F.stuck && k > 0) goal.x += 0.0006 * Math.sin(now * 57) * k; hp.lerp(goal, 1 - Math.exp(-dt * 40)); hv.set(0, 0, 0); a3.set(1, 0, 0).applyQuaternion(F.q0); q.premultiply(rq.setFromAxisAngle(a4.set(F.g0.z - o.position.z, 0, o.position.x - F.g0.x).normalize(), 0.12 * k * k)); watch(F.g0, F.yaw, 0.55, dt);
      if (F.stuck && !F.beat && k > 0.05) { F.beat = 1; F.from.soil(b, Math.min(1, Math.max(b.mud?.amount ?? 0, 0.72) + 0.15 * Math.random())); strings.start(o, [b.hx, b.hy, b.hz], 0); }
      if (k >= 1) { if (F.stuck) { a3.set(1, 0, 0).applyQuaternion(F.q0); const y4 = Math.atan2(-a3.z, a3.x), flat4 = Math.abs(a2.set(0, 1, 0).applyQuaternion(F.q0).y) > 0.5; adhesive.pluck(o.position.x, o.position.z, y4, b.hx, flat4 ? b.hz : b.hy); sound.peel(0.3); sound.plop(); buzz(16); if (Math.random() < 0.3) sound.grunt(0.25); } F.stage = 'look'; F.t = 0; }
    } else if (F.stage === 'look') {
      const m = b.mud?.amount ?? 0; camPt(0.085, -0.1, -0.4, a1); goal.copy(a1); hurdle(goal, 0.08); if (F.clean) overRim(); reach(goal, 10, dt); if (F.t < 0.8) relax(F, dt); if (m <= 0.08 && F.t > (F.clean ? 0.9 : 0.12)) fishPut();
    } else if (F.stage === 'wash') {
      const n4 = near(B.x, B.z, 0.4, dt); body.h += (Math.max(0.92, F.h) - body.h) * (1 - Math.exp(-dt * 5)); if (n4 > 0.85) F.t = Math.min(F.t, 0.3); const off = Math.hypot(hp.x - B.x, hp.z - B.z); if (!F.beat && off > 0.035) F.t = Math.min(F.t, 0.5); const t4 = F.t, dip4 = t4 > 0.55 && t4 < 2.5, sw = clamp((t4 - 0.95) / 1.45, 0, 1), s4 = sw > 0 && sw < 1 ? Math.sin(sw * 4 * Math.PI * 2) : 0; watch(v1.set(B.x, dip4 ? 0.2 : 0.3, B.z), F.yaw, 0.97, dt);
      goal.set(B.x + 0.035 * s4 - 0.02 * right.x - 0.012 * fwd.x, dip4 ? W + 0.004 + 0.012 * Math.sin(sw * 8 * Math.PI) : W + 0.15, B.z + 0.018 * Math.cos(sw * 25) * (sw > 0 && sw < 1 ? 1 : 0)); if (t4 < 0.55) overRim(); reach(goal, 12, dt); const mud = b.mud;
      if (!F.beat && dip4 && hp.y < W + 0.03) { F.beat = 1; sound.plunge(); water.ripple(hp.x, hp.z, 0.005); for (let i = 0; i < 6; i++) { const a = Math.random() * 6.28; water.drop(hp.x + Math.cos(a) * 0.03, W + 0.006, hp.z + Math.sin(a) * 0.03, Math.cos(a) * 0.25, 0.5 + 0.6 * Math.random(), Math.sin(a) * 0.25, 0.0012); } }
      if (mud && F.beat && dip4) { mud.wet = 1; mud.amount = Math.max(0, mud.amount - dt * 0.6 * (0.4 + Math.abs(s4))); mud.update(); if (sw * 5 > F.beat) { F.beat++; water.release(hp.x, hp.z, 0.05 + 0.1 * mud.amount); water.ripple(hp.x + 0.02 * s4, hp.z, 0.004); sound.slosh(0.35 + 0.3 * Math.random()); } }
      if (t4 > 3) { if (mud) { mud.amount = Math.max(0, water.murk * 0.12 - 0.03); mud.update(); } F.stage = 'look'; F.clean = true; F.t = 0; sound.good(); }
    } else {
      const T = F.to!, d = Math.hypot(hp.x - T.x, hp.z - T.z), y4 = T.y + Math.max(b.hy, 0.012) + 0.012; near(T.x, T.z, 0.6, dt); watch(a2.set(T.x, T.y, T.z), F.yaw, 0.6, dt);
      if (F.beat) { shut = 0; goal.copy(hp); goal.y = y4 + 0.09; reach(goal, 9, dt); if (F.t > 0.4) { const { b: _b, ...home } = F; fish = null; goHome(home as View); save(); } }
      else { goal.set(T.x, d > 0.03 ? Math.max(y4 + 0.09, 0) : y4, T.z); hurdle(goal, 0.08); if (F.clean && F.t < 2.2 && flat(solids.water, hp.x, hp.z) < 0.17 && d > 0.05) { if (!overRim()) goal.y = Math.max(goal.y, B.h + water.bucket.position.y + 0.07); } reach(goal, 13, dt); if (d < 0.02 && hp.y < y4 + 0.012 || F.t > 4) { F.beat = 1; F.t = 0; b.held = false; b.still = 0; b.v.set(0, -0.05, 0); b.w.set(Math.random() - 0.5, 0, Math.random() - 0.5); sound.plastic(0.12); buzz(10); } }
    }
    if (b.held) {
      // u šaci visi iz prstiju i polako se njiše
      if (F.stage !== 'pull') { const k = F.stage === 'look' && !F.clean ? jerk(F.t / 0.5) : 1, put = F.stage === 'put' ? 1 - clamp((hp.y - F.to!.y - 0.03) / 0.09, 0, 1) : 0; a3.copy(F.g).negate().normalize(); a4.set(-0.86, F.stage === 'look' ? 0.42 : -0.3, 0.12).applyQuaternion(cam.quaternion).normalize(); const hang = a4.lerp(a2.set(0, -1, 0), F.stage === 'wash' ? 0.75 : 0.1).normalize(); lq.setFromUnitVectors(a3, hang).premultiply(rq.setFromAxisAngle(hang, 0.5 * Math.sin(now * 0.9) + (F.stage === 'wash' ? 0.7 * Math.sin(F.t * 9) : 0))); q.slerp(lq, k); q.slerp(F.q0, put); }
      o.quaternion.slerp(q, 1 - Math.exp(-dt * (F.stage === 'pull' ? 40 : 11))); o.position.copy(hp).sub(a1.copy(F.g).applyQuaternion(o.quaternion)); const wet = b.mud?.wet ?? 0; if (wet > 0.1 && F.stage !== 'pull') { F.drip += dt * 7 * wet; b.mud!.wet = Math.max(0.1, wet - dt * 0.12); b.mud!.update(); if (F.drip > 1) { F.drip = 0; a2.copy(F.g).multiplyScalar(-1.3).applyQuaternion(o.quaternion).add(o.position); water.drop(a2.x, a2.y, a2.z, hv.x * 0.5, 0, hv.z * 0.5, 0.0015); } }
    }
    strings.update(o); const slim = b.hx < 0.03 && b.hy < 0.03 ? 0.8 : 0.5; fingers(shut ? 0.86 : 0.35, shut ? 0.84 : 0.3, slim, dt, shut ? 26 : 12); picker.root.position.copy(hp); picker.root.position.y += 0.002; picker.root.rotation.set(-0.12, facing(hp.x, hp.z), 0, 'YXZ'); sound.scrape(0, 0);
  };
  const takeRag = () => { const T = bar.things.krpa; if (T.gone || busy() || rag.burning) return; if (phase !== 'spread' && phase !== 'bed' && phase !== 'wash' || phase === 'bed' && (riding || tileBroken)) { note = { text: 'hint.ragLater', till: now + 4 }; return; } startCarry(T, 0, 0); if (carry) { carry.take = true; carry.off.set(0, 0, 0); } };
  /** Krpa je opet na svom mjestu; `fall` je visina s koje padne. */
  const dropRag = (fall: number | false) => { if (sponge !== ragT) return; const T = bar.things.krpa; swapWiper(false); T.gone = false; T.group.visible = true; putThing(T); const L = landing(T, T.p.x, T.p.z); if (L.ok) { T.on = L.on; T.x = L.on ? L.x - PROPS.stack.x : L.x; T.z = L.on ? L.z - PROPS.stack.z : L.z; } else bar.sendHome('krpa'); putThing(T); rag.crumple(other.soak, wrung); rag.drop(); wrung = false; ragFall = fall || 0; ragV = 0; if (!fall) rag.ease(9); };
  const layRag = (then: () => void) => { if (busy() || sponge !== ragT) return; lay = { t: 0, then }; back = null; ptr.down = false; };
  /** Iznad svega ostaloga do mjesta, pa pusti. */
  const layStep = (dt: number) => { const L = lay!, T = bar.things.krpa; L.t += dt; near(T.p.x, T.p.z, 0.6, dt); const d = Math.hypot(hp.x - T.p.x, hp.z - T.p.z), y = Math.max(T.p.y + 0.1, crest(T, T.p.x, T.p.z)); goal.set(T.p.x, y, T.p.z); if (hp.y < y - 0.04 && d > 0.05) { goal.x = hp.x; goal.z = hp.z; } if (d < 0.02 && Math.abs(hp.y - y) < 0.03 || L.t > 2.5) { lay = null; dropRag(hp.y - T.p.y); L.then(); save(); } };
  /** Mast i čađa: krpa ih upije baš tamo gdje je dirala. */
  const wipeFat = (d: number) => { const q = bar.grease.wipe(hp, d * (sponge === ragT ? 3.2 : 2.2)); if (q > 0) { skin.fat = Math.min(1, skin.fat + q * 0.8); const u = 0.5 * Math.sin(now * 3.1), w = 0.4 * Math.cos(now * 2.3); for (let i = 0; i < 5; i++) skin.touch(u + (Math.random() - 0.5) * 0.7, w + (Math.random() - 0.5) * 0.8, 0.00001); } return q; };
  const ragStep = (dt: number) => {
    const T = bar.things.krpa, held4 = sponge === ragT; if (held4) return; rag.skin.wet = other.soak; rag.skin.tint = 0; if (T.gone) { rag.fire.update(0, 0, T.group, 0, now, cam, low); return; }
    if (ragFall > 0) { ragV += 9 * dt; ragFall = Math.max(0, ragFall - ragV * dt); rag.ease(dt, 7); T.group.position.set(T.p.x, T.p.y + ragFall, T.p.z); rag.pose(0); if (!ragFall) { putThing(T); rag.ease(dt, 7); restRag(); sound.flop(other.soak); if (other.soak > 0.5) spill(T.p, 0.015); } } else if (carry?.T !== T) { rag.ease(dt, 11); rag.pose(0, T.on ? { x: T.x, z: T.z, rot: T.rot } : null); }
    other.soak = Math.max(0, other.soak - dt * (0.003 + 0.05 * rag.flame));
    const was = rag.burning, end = rag.burn(dt, now, cam, low); if (!was) return; const f = rag.flame; cig.glow(f > 0.4 ? 0 : 0.9); if (f > 0.4) cig.root.visible = false;
    if (Math.random() < dt * (38 + 12 * f)) { const a = Math.random() * 6.28, r = Math.min(0.07, rag.char) * Math.random(); smoke.add(a1.set(T.p.x + Math.cos(a) * r, T.p.y + 0.03 + 0.1 * f, T.p.z + Math.sin(a) * r), a2.set((Math.random() - 0.5) * 0.05, 0.16 + 0.22 * f, (Math.random() - 0.5) * 0.05), 0.007 + 0.024 * f, 0.13 + 0.12 * f, 1.7 + 1.5 * Math.random()); } if (Math.random() < dt * (1.5 + 12 * f)) sound.crackle(0.25 + 0.75 * f);
    if (f > 0.1 && !ashed) { ashed = true; tell('sms.fire'); } if (rag.char > 0.03) bar.grease.scorch(T.on, T.x, T.z, T.p, clamp((rag.char - 0.03) / 0.07, 0, 1));
    if (end) { T.gone = true; T.group.visible = false; ashed = false; cig.root.visible = false; other.dirt = 0; other.soak = 0.03; bar.debris.crumb(a1.copy(T.p).setY(T.p.y + 0.01), 60, ashM, 0.12, 0.06); note = { text: 'fire.gone', till: now + 7 }; save(); }
  };
  const ashM = new THREE.MeshStandardMaterial({ color: 0x1b1a19, roughness: 1 });
  /** Vrčem se zagrabi voda iz kante i polije vatra. */
  const startDouse = () => { if (busy() || !rag.burning) return; setLevel(0); wiping = false; back = null; ptr.down = false; douse = { ...view(), t: 0, beat: 0, l: 0 }; };
  const douseStep = (dt: number) => {
    const D = douse!, B = PROPS.water, T = bar.things.krpa, W = water.level + water.bucket.position.y, damp = (q: number) => 1 - Math.exp(-dt * q); D.t += dt; prev.copy(hp); let cur = jug.root.rotation.z, pours = false; const yf = facing(D.beat < 2 ? B.x : T.p.x, D.beat < 2 ? B.z : T.p.z), turn = (to: number, y: number) => { cur += (to - cur) * damp(8); const dy = Math.atan2(Math.sin(y - jug.root.rotation.y), Math.cos(y - jug.root.rotation.y)); jug.root.rotation.set(0, jug.root.rotation.y + dy * damp(9), cur, 'YXZ'); };
    if (D.beat < 2) {
      if (near(B.x, B.z, 0.5, dt) > 0.75) D.t = Math.min(D.t, 0.1); watch(a1.set(B.x, 0.22, B.z), D.yaw, 0.97, dt); const over5 = B.h + 0.17, off = Math.hypot(hp.x - B.x, hp.z - B.z); turn(D.beat === 0 ? D.t > 0.35 ? 1.05 : 0.25 : 1.05 * (1 - jerk((D.t - 0.35) / 0.4)), yf); const c = Math.cos(yf), s = Math.sin(yf); goal.set(B.x + c * 0.072, over5, B.z - s * 0.072);
      if (D.beat === 0) { if (off < 0.1 && D.t > 0.5) { goal.y = W + 0.035; if (hp.y < W + 0.05) { D.beat = 1; D.t = 0; sound.plunge(); water.ripple(B.x, B.z, 0.006); } } else if (hp.y < over5 - 0.05 && off > 0.1) { goal.x = hp.x; goal.z = hp.z; } } else { D.l = Math.min(1.5, D.l + dt * 2.4); goal.y = D.t < 0.55 ? W + 0.035 : over5; if (D.t > 0.55 && hp.y > over5 - 0.03) { D.beat = 2; D.t = 0; sound.slosh(0.6); } } reach(goal, 12, dt);
    } else if (D.beat === 2) {
      near(T.p.x, T.p.z, 0.6, dt); watch(a1.copy(T.p).setY(T.p.y + 0.05), D.yaw, 0.97, dt); const edge = jugTilt(D.l), lipY = Math.max(crest(T, T.p.x, T.p.z), T.p.y + 0.16); jug.root.updateMatrixWorld(true); jug.lip.getWorldPosition(a2); const d = Math.hypot(a2.x - T.p.x, a2.z - T.p.z), there = d < 0.07 && Math.abs(yf - jug.root.rotation.y) < 0.4; if (!there && D.l > 1.3) D.t = 0; turn(D.l > 0 && there ? (edge + 0.1) * jerk(D.t / 0.35) : D.l > 0 ? 0.04 : 0.1, yf); aq.setFromEuler(jug.root.rotation);
      goal.set(T.p.x + Math.cos(yf) * 0.035 + 0.02 * Math.sin(now * 5), lipY, T.p.z - Math.sin(yf) * 0.035 + 0.015 * Math.cos(now * 4)).sub(a1.copy(jug.lip.position).applyQuaternion(aq)); if (hp.y < goal.y - 0.05 && d > 0.12) { goal.x = hp.x; goal.z = hp.z; } if (D.l <= 0) goal.y += 0.05; reach(goal, 11, dt); jug.root.position.copy(hp); jug.root.updateMatrixWorld(true); jug.lip.getWorldPosition(a2);
      pours = D.l > 0 && cur > edge - 0.04 && there; if (pours) {
        const q = Math.min(D.l, dt * 0.55 * clamp((cur - edge + 0.04) * 12, 0.2, 1)); D.l -= q; if (D.l < 0.01) D.l = 0; a3.set(-Math.cos(yf), 0, Math.sin(yf)); const arc = jetS.pour(a2, 0.0075, a3, T.p.y + 0.01, dt), hx = a2.x + a3.x * arc, hz = a2.z + a3.z * arc; other.soak = Math.min(1, other.soak + q * 1.3); rag.flame = Math.max(0, rag.flame - q * 1.5);
        for (let i = 0; i < 2; i++) if (Math.random() < dt * 42) { const a = Math.random() * 6.28, v = 0.25 + 0.4 * Math.random(); water.drop(hx + Math.cos(a) * 0.015, T.p.y + 0.02, hz + Math.sin(a) * 0.015, Math.cos(a) * v, 0.4 + 0.6 * Math.random(), Math.sin(a) * v, 0.0013 + 0.001 * Math.random()); } if (Math.random() < dt * 9) { const a = Math.random() * 6.28, r = 0.03 + 0.12 * Math.random(), x = T.p.x + Math.cos(a) * r, z = T.p.z + Math.sin(a) * r; water.spot(x, bar.debris.ground(x, z), z, 0.03 + 0.035 * Math.random(), 0.45, 140); }
        if (rag.burning && Math.random() < dt * 40) { smoke.add(a1.set(hx, T.p.y + 0.03, hz), a4.set((Math.random() - 0.5) * 0.2, 0.3 + 0.3 * Math.random(), (Math.random() - 0.5) * 0.2), 0.03, 0.7, 1.8 + Math.random()); if (Math.random() < 0.4) sound.sizzle(1); }
        if (rag.burning && D.l < 0.75) { rag.quench(); ashed = false; cig.root.visible = false; sound.hissOut(); note = { text: 'fire.out', till: now + 7 }; rag.mash(0.5); }
      } else jetS.pour(null); if (D.l <= 0 && (D.t += dt) > 1.6 && cur < 0.3) { D.beat = 3; D.t = 0; }
    } else { goal.copy(base).addScaledVector(right, 0.28).setY(Math.max(0.35, hp.y)); reach(goal, 11, dt); turn(0, yf); if (D.t > 0.45) { jetS.pour(null); sound.pour(0); goHome({ ...(D as View) }); douse = null; ui.showSlider(true); save(); return; } }
    if (D.beat === 2 && T.gone) { D.beat = 3; D.t = 0; jetS.pour(null); } sound.pour(pours ? 1 : 0); jug.root.position.copy(hp); jug.fill(D.l);
  };

  // ---- premještanje: uhvati, prenesi, odloži ----
  interface Carry { T: Thing; to: THREE.Vector3; off: THREE.Vector3; beat: number; t: number; puff: number; done: boolean; edge: number; yaw: number; sag: number; aim?: boolean; /** krpa se diže da se njome briše */ take?: boolean }
  let carry: Carry | null = null, pendT: { T: Thing; x: number; y: number; id: number; t: number; touch: boolean } | null = null;
  // ---- rezač: rubni komad se izmjeri, zareže kotačićem i slomi preko hrpta ----
  /** `todo` su još neodrezane strane, `off` razmak kolica od prsta, `next` nakon reza odmah uzmi pločicu. */
  interface Saw extends View { todo: ('w' | 'd')[]; done: number; stage: 'mark' | 'score' | 'snap' | 'open' | 'bad'; t: number; m: number; to: number; off: number; auto: boolean; next: boolean; went: boolean; was: ReturnType<typeof clearSaw> }
  const rez = new Rezac(); scene.add(rez.group); let saw: Saw | null = null, sawn = -1, sawGap = EDGE_GAP, sawSms = false; /** Kad se ne reže, stoji uspravno uza zid hodnika da ne smeta. */ const parkSaw = () => { rez.group.position.set(0.62, 0.352, HALL.end - 0.004); rez.group.rotation.x = -Math.PI / 2; }; scene.add(rez.strips); parkSaw(); rez.group.visible = true;
  const needCut = () => (PIECE.hx < 0.199 || PIECE.hz < 0.199) && sawn !== PIECE.i;
  const cutNeed = () => saw!.todo[0] === 'w' ? 2 * PIECE.hx : 2 * PIECE.hz, cutOpen = () => cutNeed() + TILE.joint + EDGE_GAP;
  /** Rezač stoji u hodniku, ondje gdje nema kanti i hrpa. */
  const sawSpot = () => { let best = 1e9, at = 1.2; for (let x = 0.62; x < 1.8; x += 0.06) { let c = Math.abs(x - 1.2) * 0.1; for (const o of [...tubs(), { ...PROPS.stack, r: 0.21 }, { ...PROPS.bag, r: 0.2 }]) c += Math.max(0, 0.45 + o.r - Math.abs(o.x - x)) * Math.max(0, 0.62 + o.r - Math.abs(o.z - 2.86)); for (const T of things) if (!T.on && !T.gone && Math.abs(T.p.x - x) < 0.45 + T.r && Math.abs(T.p.z - 2.86) < 0.62 + T.r) c += 2; if (c < best) { best = c; at = x; } } return at; };
  /** Kante, hrpa i vreća odmaknu se s mjesta koje smeta (`hits3`); vraća kako je bilo. */
  const clearSaw = (x0: number) => clearSpot((x, z, r) => Math.abs(x - x0) < 0.46 + r && Math.abs(z - 2.88) < 0.68 + r);
  const clearSpot = (hits3: (x: number, z: number, r: number) => boolean) => {
    const was = { b: spots(), p: [PROPS.stack.x, PROPS.stack.z, PROPS.bag.x, PROPS.bag.z] }, all = [...tubs().map(o => ({ o, r: o.r + 0.02 })), { o: PROPS.stack, r: 0.24 }, { o: PROPS.bag, r: 0.23 }].map(q => ({ ...q, x: q.o.x, z: q.o.z })); let moved = false;
    for (const q of all) { if (!hits3(q.x, q.z, q.r)) continue; let best = 1e9, to: [number, number] = [q.x, q.z]; for (let x = q.r + 0.02; x < 2.38 - q.r; x += 0.05) for (let z = 0.3; z < HALL.end - 0.12 - q.r; z += 0.05) { if (all.some(o => o !== q && Math.hypot(o.x - x, o.z - z) < (o.r + q.r) * 1.12) || (Math.abs(x - TARGET[0]) < PIECE.hx + q.r && Math.abs(z - TARGET[1]) < PIECE.hz + q.r)) continue; const c = Math.hypot(x - q.x, z - q.z); if (c < best && !hits3(x, z, q.r)) { best = c; to = [x, z]; } } [q.x, q.z] = to; moved = true; }
    if (!moved) return null; const n = tubs().length, at = [...was.b]; tubs().forEach((o, i) => { const k = [PROPS.bucket, PROPS.water, PROPS.pot, PROPS.skip].indexOf(o); at[2 * k] = all[i].x; at[2 * k + 1] = all[i].z; }); placeBuckets(at); moveProps([all[n].x, all[n].z, all[n + 1].x, all[n + 1].z]); return was;
  };
  const loadCut = () => { const S = saw!; rez.load(glaze, TILE.size, S.todo[0] === 'd' && S.done ? 2 * PIECE.hx : TILE.size); if (S.stage !== 'bad') S.m = Math.round(cutOpen() * 1000) / 1000; /* nakon loma ostane zadnja mjera */ S.stage = 'mark'; S.t = 0; S.went = false; S.to = rez.z = rez.near + 0.03; rez.size(S.m); rez.down = 0; ptr.down = false;
    const o = Math.round(cutOpen() * 1000); ui.setSlider({ name: t('g.cut'), min: o - 80, max: Math.min(395, o + 20), step: 1, value: Math.round(S.m * 1000), fmt: v => `${v} mm` }); ui.onSlide = v => { if (saw?.stage === 'mark' && !saw.auto) saw.m = v / 1000; }; };
  const startSaw = (next: boolean) => { if (busy() || veil || !needCut()) return; cut(() => {
    if (busy() || phase !== 'spread') return; const home = view(), x = sawSpot(); saw = { ...home, todo: [...(PIECE.hx < 0.199 ? ['w' as const] : []), ...(PIECE.hz < 0.199 ? ['d' as const] : [])], done: 0, stage: 'mark', t: 0, m: 0, to: 0, off: 0, auto: false, next, went: false, was: clearSaw(x) };
    back = null; wiping = false; levelAxis = 0; drift.set(0, 0, 0); follow.set(0, 0, 0); rez.group.rotation.x = 0; rez.group.position.set(x, 0, 2.58); Object.assign(body, { x: x - 0.12, z: 2.58 + 0.66, h: 0.77, yaw: -0.08, pitch: -0.88 }); cam.position.set(body.x, body.h, body.z); loadCut(); hud(); }); };
  const endSaw = () => { const { next, todo: _t, ...S } = saw!; saw = null; if (S.was) { placeBuckets(S.was.b); moveProps(S.was.p); } parkSaw(); rez.empty(); person.grip.k = 0; sound.scrape(0, 0); Object.assign(body, { x: S.x, z: S.z, h: S.h, yaw: S.yaw, pitch: S.pitch }); aimP.set(S.ax, aimP.y, S.az); cam.position.set(body.x, body.h, body.z); go('spread'); ui.showSlider(true); save(); if (next && sawn === PIECE.i) takeTile(); };
  const toScore = () => { const S = saw!; S.stage = 'score'; S.t = 0; rez.mark(); sound.pick('metal'); sound.tick(); };
  const toSnap = () => { const S = saw!; if (S.stage !== 'score') return; S.stage = 'snap'; S.t = 0; ptr.down = false; };
  /** Koliko se lom izmakne crti: plitko, isprekidano ili izgaženo zarezivanje ga ne vodi. */
  const strayCut = () => rez.cover > 0.9 && rez.chewed < 0.3 ? 0 : clamp((0.9 - rez.cover) * 1.5 + rez.chewed * 0.7, 0.25, 1);
  const sawStep = (dt: number) => {
    const S = saw!, auto = S.auto || !!help, damp = (q: number) => 1 - Math.exp(-dt * q), O = rez.group.position; S.t += dt; prev.copy(hp); let lean = 0.95, down = 0, v = 0;
    if (S.stage === 'mark') { if (auto && S.t > 0.7) { const e = cutNeed() - S.m; S.m += clamp(e, -dt * 0.02, dt * 0.02); ui.setValue(Math.round(S.m * 1000)); if (Math.abs(e) < 1e-4 && S.t > 1.8) toScore(); } rez.size(S.m); S.to = rez.near + 0.03; }
    else if (S.stage === 'score') {
      if (auto) { const k = S.t - 0.6; ptr.down = k > 0 && k < 1.75; S.to = rez.near + 0.03 - (k > 0.3 ? jerk((k - 0.3) / 1.3) * (rez.near + 0.235) : 0); if (k > 2.2) toSnap(); }
      else if (ptr.down && !looking) { const h = aim(ptr.x, ptr.y, 0.03); if (h) S.to = h.z - O.z + S.off; } else S.to = rez.z;
      S.to = clamp(S.to, -0.205, rez.near + 0.03); if (ptr.down && !looking) { lean = 0.52; down = 1; }
    } else if (S.stage === 'snap') {
      S.to = rez.near - 0.075; const k = jerk((S.t - 0.65) / 0.75); lean = 0.95 - 0.68 * k; if (k > 0.1) { hp.x += 0.0005 * Math.sin(now * 70) * k; if (Math.random() < dt * 9) sound.strain(0.3 * k); tire = Math.min(1, tire + dt * 0.03); }
      if (S.t > 1.45) { const wild = strayCut(), e = S.m - cutNeed(); rez.snap(wild); sound.crack(); sound.shard(0.8); buzz(35); S.t = 0; S.went = false; const bad = wild ? 'cut.bad' : e > 0.005 ? 'cut.big' : e < -0.005 ? 'cut.small' : null; S.stage = bad ? 'bad' : 'open';
        if (bad) { job.wrecked++; if (!sawSms) { sawSms = true; tell('sms.cut'); } } else sawGap = cutOpen() - TILE.joint - S.m; note = { text: bad ?? 'cut.good', till: now + (bad ? 7 : 4), v: { v: mm(Math.abs(e), 0) } }; }
    } else { lean = S.t < 0.25 ? 0.27 : 0.95; if (!S.went && !veil && S.t > (S.stage === 'bad' ? 3 : 1.5)) { S.went = true; cut(() => { if (!saw) return; if (S.stage === 'bad') loadCut(); else { rez.waste(); S.done++; S.todo.shift(); if (S.todo.length) loadCut(); else { sawn = PIECE.i; endSaw(); } } }); } }
    const z0 = rez.z; rez.z += clamp((S.to - rez.z) * damp(20), -dt * 1.8, dt * 1.8); rez.lean += (lean - rez.lean) * damp(S.stage === 'snap' ? 20 : 11); rez.down += (down - rez.down) * damp(16); v = Math.abs(rez.z - z0) / dt;
    if (S.stage === 'score' && rez.down > 0.8) { const n = rez.score(z0, rez.z, v); if (n && Math.random() < dt * 14) buzz(6); const on = rez.z > -0.2 && rez.z < rez.near; sound.scrape(on ? v : 0, 0, 0, 1); } else sound.scrape(v > 0.02 ? v * 0.35 : 0, 0.3, 3);
    // desna šaka drži polugu, lijeva pridržava pločicu, a trup se malo nagne za rukom
    rez.grip(goal, axSaw); hp.lerp(goal, damp(45)); holdSaw(); fist.root.position.copy(hp); hv.set(0, 0, 0); const far = clamp(goal.z - O.z + 0.54, 0.53, 0.68); body.z += (O.z + far - body.z) * damp(3); body.x = O.x - 0.12; const G = person.grip; G.p.set(O.x - 0.2, 0.062, O.z + 0.13); G.yaw = -0.35; G.k = Math.min(1, G.k + dt * 4);
  };
  const axSaw = new THREE.Vector3();
  /** Hvat ručke rezača: podlaktica uvijek dolazi odostraga i malo zdesna, pa se zglob ne prevrne ni kad je ručka uperena ravno u rame. */
  const holdSaw = () => { a3.set(0.5, -Math.cos(rez.lean) * 0.87, Math.sin(rez.lean) * 0.87).normalize(); fist.root.quaternion.setFromRotationMatrix(am.makeBasis(new THREE.Vector3().crossVectors(axSaw, a3), axSaw, a3)); };
  const sawHud = () => {
    const S = saw!, auto = S.auto || !!help, gap = cutOpen() - TILE.joint - S.m, T = touch || ptr.touch, by: Btn = { label: t('btn.cutAuto'), run: () => { S.auto = true; if (S.stage === 'score') S.t = 0; } }; ui.showSlider(S.stage === 'mark' && !auto);
    ui.setGauges([[t('g.cut'), `${num(S.m * 1000, 0)} mm`], ...(settings.assist ? [[t('g.wall'), `${num(gap * 1000, 0)} mm`] as [string, string]] : []), ...(S.stage === 'score' || S.stage === 'snap' ? [[t('g.score'), `${num(rez.cover * 100, 0)} %`, rez.cover] as [string, string, number]] : [])]);
    ui.hint = note.till > now && (S.stage === 'open' || S.stage === 'bad') ? t(note.text as 'cut.bad', note.v) : auto ? t('help.cut') : S.stage === 'mark' ? t(S.todo[0] === 'w' ? 'cut.markW' : 'cut.markD', { o: num(cutOpen() * 1000, 0), f: num(TILE.joint * 1000, 0), g: num(EDGE_GAP * 1000, 0) }) : S.stage === 'score' ? t(rez.chewed > 0.3 ? 'cut.chewed' : rez.cover > 0.9 ? 'cut.ready' : rez.cover > 0.1 ? 'cut.more' : T ? 'cut.scoreTouch' : 'cut.score') : t('cut.snap');
    ui.setButtons(auto || veil ? [] : S.stage === 'mark' ? [{ label: t('btn.cutMark'), run: toScore, main: true }, by, { label: t('btn.back'), run: () => cut(() => { if (saw) { saw.next = false; endSaw(); } }) }] : S.stage === 'score' ? [{ label: t('btn.snap'), run: toSnap, main: rez.cover > 0.9, off: rez.cover < 0.15 }, by] : []);
  };

  const newRest = (kind: Rest['kind']): Rest => ({ ...view(), kind, t: 0, beat: 0, stop: false, puff: 0, wisp: 0, left: 1, ash: 0 });
  /** Pauza u kojoj ruka ništa ne drži: tada se stvari mogu i premještati. */
  const calm = () => eat?.mode === 'idle' || gem?.mode === 'idle'; let paused: { rest: Rest; eat: boolean } | null = null;
  const startCarry = (T: Thing, x: number, y: number) => { if (busy() && !calm() || T.gone) return; paused = calm() ? { rest: rest!, eat: !!eat } : null; if (paused) { eat = null; gem = null; enter(); } const h = aim(x, y, T.p.y + T.h * 0.5); rest = newRest('move'); back = null; levelAxis = 0; ptr.down = false; drift.set(0, 0, 0); follow.set(0, 0, 0); carry = { T, to: T.p.clone(), off: h ? T.p.clone().sub(h).setY(0) : new THREE.Vector3(), beat: 0, t: 0, puff: 0, done: false, edge: 0, yaw: T.rot, sag: 0 }; };
  const carryTo = (x: number, y: number) => { const C = carry!, h = aim(x, y, C.T.p.y + C.T.h * 0.5); if (h) C.to.copy(h).add(C.off); };
  const endCarry = () => { carry = null; rest = null; if (paused) { const { rest: r, eat: e } = paused; paused = null; rest = r; if (e) eat = newEat(); else gem = newGem(); } setPos(); save(); };
  const carryStep = (dt: number) => {
    const C = carry!, { T } = C, k = T.key, grip = k === 'btl' ? GRIP.btl : k === 'beer' ? KAJ_GRIP : GRIP.glass, touch4 = (p: number) => { if (pinchy(k)) sound.pick('soft'); else if (k === 'gablec') sound.paper(p + 0.3); else sound.clink(p); }, G = person.grip, damp = (q: number) => 1 - Math.exp(-dt * q); prev.copy(hp); G.k = Math.max(0, G.k - dt * 4);
    // kutija se hvata za bliži rub: prsti odozgo, palac sa strane
    const box3 = (y: number) => { const yw = facing(hp.x, hp.z); picker.root.position.copy(hp); picker.root.rotation.set(-0.12, yw, 0, 'YXZ'); return y; };
    if (C.beat === 0) {
      near(T.p.x, T.p.z, 0.66, dt); let ok = false; if (k === 'jug') ok = grabJug(C, dt); else if (k === 'gablec') { loafGrip(T, holdAt(food.bites), hq2, e1); ok = seizeOn(C, e1, hq2, dt); } else if (!pinchy(k)) { seize(C, T.p, grip, null, dt); ok = C.t >= 0.7; } else {
        const yw = facing(T.p.x, T.p.z), rel = yw - T.rot; C.edge = k === 'krpa' ? 0.003 : k === 'slices' ? SLICE_EDGE : Math.min(0.028 / Math.max(1e-3, Math.abs(Math.sin(rel))), 0.0435 / Math.max(1e-3, Math.abs(Math.cos(rel)))) - 0.012; C.yaw = rel; C.t += dt; goal.set(T.p.x + Math.sin(yw) * C.edge, T.p.y + (k === 'krpa' ? rag.peak - 0.004 : 0.004) + 0.06 * (1 - jerk(C.t / 0.4)), T.p.z + Math.cos(yw) * C.edge); reach(goal, 16, dt); fingers(0, 0, 0, dt, 12); box3(0); ok = C.t > 0.42 && hp.distanceTo(goal) < 0.012;
      }
      if (ok) { C.beat = 1; C.t = 0; C.yaw = pinchy(k) ? C.yaw : T.rot; touch4(0.35); buzz(10); } return;
    }
    if (C.beat === 1) {
      C.t += dt; const L = landing(T, C.to.x, C.to.z), P = L.ok ? L : { x: T.p.x, z: T.p.z, y: T.p.y, on: T.on }; near(P.x, P.z, 0.66, dt);
      const cx = T.group.position.x, cz = T.group.position.z, off3 = Math.hypot(P.x - cx, P.z - cz), down = C.done && off3 < 0.012 && C.t > 0.2; let y = P.y + (down ? 0 : 0.05); if (!down) for (const O of things) if (O !== T && !O.gone && Math.hypot(O.p.x - cx, O.p.z - cz) < O.r + T.r + 0.035) y = Math.max(y, O.p.y + O.h + 0.012);
      if (!down && !L.on && off3 > 0.05 && Math.hypot(cx - PROPS.stack.x, cz - PROPS.stack.z) < 0.34) y = Math.max(y, room.top + 0.03);
      if (k === 'krpa') {
        // uhvaćena za nabor, visi iz prstiju; kad se spusti, legne drukčije nego prije
        if (C.puff === 0) { C.puff = 1; rag.crumple(other.soak); } const yw = facing(hp.x, hp.z), low3 = Math.abs(cx - PROPS.stack.x) < 0.2 && Math.abs(cz - PROPS.stack.z) < 0.2 ? room.top : seat(cx, cz, 0.03); fingers(0.55, 0.95 * jerk(C.t / 0.16), 0, dt, 30); rag.ease(dt, 7); if (C.take) y = T.p.y + 0.16; else if (!down) y = Math.max(y, P.y + 0.15); goal.set(P.x + Math.sin(yw) * C.edge, y + rag.peak - 0.004, P.z + Math.cos(yw) * C.edge); reach(goal, down ? 9 : 13, dt); box3(0);
        const h4 = Math.max(0, hp.y - rag.peak + 0.004 - low3); T.group.position.set(hp.x - Math.sin(yw) * C.edge, low3, hp.z - Math.cos(yw) * C.edge); rag.pose(h4, low3 === room.top ? { x: T.group.position.x - PROPS.stack.x, z: T.group.position.z - PROPS.stack.z, rot: T.rot } : null); if (other.soak > 0.35 && Math.random() < dt * 8 * other.soak) water.drop(hp.x + (Math.random() - 0.5) * 0.04, hp.y - 0.09, hp.z + (Math.random() - 0.5) * 0.04, 0, 0, 0, 0.0018);
        if (C.take) { if (h4 > 0.12 && C.t > 0.3) { carry = null; rest = null; paused = null; T.gone = true; T.group.visible = false; putThing(T); swapWiper(true); rag.bunch(wrung); wiping = true; ui.showSlider(false); setPos(); } return; }
        if (down && h4 < 0.004) { T.on = P.on; T.x = P.on ? cx - PROPS.stack.x : cx; T.z = P.on ? cz - PROPS.stack.z : cz; putThing(T); restRag(); sound.flop(other.soak); buzz(8); C.beat = 2; C.t = 0; } return;
      }
      if (pinchy(k)) {
        const yw = facing(hp.x, hp.z), rot = yw - C.yaw, lift3 = jerk(C.t / 0.16); if (k === 'slices') fingers(0.5, 0.95 * lift3, 0, dt, 30); else fingers(0.24, 0.9 * lift3, 0, dt, 26); goal.set(P.x + Math.sin(yw) * C.edge, y + 0.0015, P.z + Math.cos(yw) * C.edge); reach(goal, 13, dt); box3(0); T.group.quaternion.setFromAxisAngle(UP, rot); T.group.position.set(hp.x - Math.sin(yw) * C.edge, hp.y - 0.0015, hp.z - Math.cos(yw) * C.edge); T.group.quaternion.multiply(rq.setFromAxisAngle(a1.set(1, 0, 0).applyAxisAngle(UP, C.yaw), -0.05 * (down ? 0 : lift3))); C.puff = rot; if (k === 'slices') { C.sag += ((down || off3 < 0.03 && C.done ? 0 : 0.16 * lift3) - C.sag) * damp(9); bar.slices.sag(C.yaw, C.sag < 0.004 ? 0 : C.sag); }
      } else if (k === 'jug') { const y3 = facing(P.x, P.z); C.yaw += Math.atan2(Math.sin(y3 - C.yaw), Math.cos(y3 - C.yaw)) * damp(3); goal.set(P.x, y, P.z).add(jugGrip(C.yaw, 0, a1)); reach(goal, 12, dt); holdJug(C.yaw, clamp(0.04 * hv.dot(a2.set(Math.cos(C.yaw), 0, -Math.sin(C.yaw))), -0.05, 0.05) * (down ? 0 : 1)); C.puff = C.yaw; }
      else if (k === 'gablec') { const y3 = facing(P.x, P.z) + Math.PI; C.yaw += Math.atan2(Math.sin(y3 - C.yaw), Math.cos(y3 - C.yaw)) * damp(down ? 0 : 3); T.group.quaternion.setFromAxisAngle(UP, C.yaw); T.group.position.set(0, 0, 0); loafGrip(T, holdAt(food.bites), hq, e1); goal.set(P.x, y, P.z).add(e1); reach(goal, 12, dt); T.group.position.copy(hp).sub(e1); grasp.root.position.copy(hp); grasp.root.quaternion.copy(hq); C.puff = C.yaw; }
      else { if (!down && off3 > 0.02) y = Math.max(y, over(T, goal.set(P.x, y, P.z), grip) - grip); if (C.done && off3 < 0.05 && !C.aim) { C.aim = true; twistTo = twistAt(T, P.x, P.y, P.z, grip); } if (!C.done) { C.aim = false; twistTo = 0; } goal.set(P.x, y + grip, P.z); if (!down && hp.y - grip < y - 0.03 && y > P.y + 0.06) { goal.x = hp.x; goal.z = hp.z; } reach(goal, 13, dt); a2.set(clamp(-hv.x * 0.09, -0.12, 0.12), 1, clamp(-hv.z * 0.09, -0.12, 0.12)); if (down) a2.set(0, 1, 0); inHand(T, a2.normalize(), grip); C.puff = T.rot; }
      if (down && Math.abs(T.group.position.y - P.y) < 0.0022) { T.on = P.on; T.x = P.on ? cx - PROPS.stack.x : cx; T.z = P.on ? cz - PROPS.stack.z : cz; T.rot = C.puff; if (k === 'slices') bar.slices.sag(C.yaw, 0); putThing(T); if (k === 'cigs') sound.setDown(); else touch4(0.6); buzz(8); C.beat = 2; C.t = 0; } return;
    }
    C.t += dt; if (k === 'jug') { if (freeJug(C.t, dt)) endCarry(); } else if (pinchy(k)) { fingers(0, 0, 0, dt, 20); hp.y += dt * 0.3 * jerk(C.t / 0.1); box3(0); if (C.t > 0.3) endCarry(); } else if (k === 'gablec' ? letGo(C.t, dt) : unhand(T, C.t, dt, false)) endCarry();
  };

  // ---- gemišt: vino iz vrča, Radenska iz boce, pa gutljaj po gutljaj ----
  type Pour = 'wine' | 'water';
  interface Gem { mode: 'idle' | 'sip' | Pour; beat: number; t: number; puff: number; tilt: number; left: number; yaw: number; over: boolean; stop: boolean; gulps: number; n: number; w: number; want?: Pour }
  const newGem = (): Gem => ({ mode: 'idle', beat: 0, t: 0, puff: 0, tilt: 0, left: 0, yaw: 0, over: false, stop: false, gulps: 0, n: 0, w: 0 });
  let gem: Gem | null = null, promil = 0, hicAt = 0; const FULL_GLASS = 0.3, axis3 = new THREE.Vector3(), lipP = new THREE.Vector3(), side3 = new THREE.Vector3();
  const endGem = () => { if (!gem || !rest) return; const home: View = rest; gem = null; rest = null; jetW.pour(null); jetS.pour(null); sound.fill(0, 0); person.grip.k = 0; goHome({ ...home }); ui.showSlider(true); save(); };
  const gemGo = (mode: Gem['mode'], left = 0) => { if (gem && gem.mode === 'idle') Object.assign(gem, { mode, beat: 0, t: 0, puff: 0, tilt: 0, left, over: false, stop: false, gulps: 0, n: 0, w: bar.w, want: undefined }); if (gem && mode !== 'idle') enter(); };
  /** Što čaši sada treba; null znači da je gemišt gotov ili da se nema iz čega točiti. */
  const canPour = (k: Pour) => bar.total < FULL_GLASS - 0.02 && (k === 'wine' ? !bar.things.jug.gone && bar.wine.litres > 0.02 : !bar.things.btl.gone && bar.soda.litres > 0.02);
  const gemNeed = (): Pour | null => { const want = gem?.want; if (want && canPour(want)) return want; if (bar.w < 0.004 && bar.m < 0.004) return canPour('wine') ? 'wine' : canPour('water') ? 'water' : null; return bar.m < 0.004 && canPour('water') ? 'water' : bar.w < 0.004 && canPour('wine') ? 'wine' : null; };
  /** Naginji dok površina ne dođe tik iznad izljeva; vraća koliko je iznad. */
  const tiltTo = (M: { tilt: number }, head: number, dt: number, most: number) => { M.tilt = clamp(M.tilt + clamp((0.0042 - head) * 60, -1.3, 1.5) * dt, 0, most); };
  const gemStep = (dt: number) => {
    const M = gem!, R = rest!, C = bar.things.glass.p, G = person.grip, damp = (q: number) => 1 - Math.exp(-dt * q), yf = facing(C.x, C.z), up3 = M.mode === 'sip' && M.beat > 0 && M.beat < 3; side3.set(Math.cos(yf), 0, -Math.sin(yf)); prev.copy(hp); M.t += M.beat === 0 && M.mode !== 'idle' ? 0 : dt; near(C.x, C.z, 0.62, dt); let left = 0;
    if (!up3) { peer(C.x, C.z, 0.05, 0.4, 0.5); watch(a1.set(C.x, C.y + 0.055, C.z), R.yaw, 0.95, dt); }
    const floor = bar.total > 0.004 ? bar.mixed.surface(C.x, C.z) : C.y + 0.0115, full3 = clamp(bar.total / FULL_GLASS, 0, 1); let flow = 0;
    const jetTo = (J: Jet, rate: number) => { flow = rate; J.pour(lipP, 0.0014 + 0.0026 * Math.sqrt(rate), a3.copy(side3).negate(), floor, dt); bar.mixed.stir(0.05 + 0.12 * rate); if (Math.random() < dt * 9) { const a = Math.random() * 6.28; water.drop(C.x + Math.cos(a) * 0.02, floor + 0.004, C.z + Math.sin(a) * 0.02, Math.cos(a) * 0.06, 0.35 + 0.3 * Math.random(), Math.sin(a) * 0.06, 0.0006); } };
    if (M.mode === 'wine') {
      const J = bar.things.jug; if (M.beat === 0) { if (grabJug(M, dt)) { M.beat = 1; M.t = 0; M.yaw = J.rot; sound.clink(0.35); } } else if (M.beat === 1) {
        M.yaw += Math.atan2(Math.sin(yf - M.yaw), Math.cos(yf - M.yaw)) * damp(5); if (M.left > 0 && !M.over) M.tilt += (0.2 - M.tilt) * damp(4);
        jugGrip(M.yaw, M.tilt, a1); lipP.copy(LIP.jug).applyQuaternion(aq).sub(a1); goal.copy(C).addScaledVector(side3, 0.015); goal.y += 0.109 + 0.022 + 0.07 * (1 - clamp((M.tilt - 0.15) / 0.35, 0, 1)); goal.sub(lipP); if (!M.over) { rise(goal, C.y + 0.26); if (hp.distanceTo(goal) < 0.035) M.over = true; } reach(goal, 12, dt); holdJug(M.yaw, M.tilt); J.group.updateMatrixWorld(true); lipP.copy(LIP.jug).applyMatrix4(J.group.matrixWorld);
        bar.wine.update(0); const head = bar.wine.litres > 0.002 ? bar.wine.surface(lipP.x, lipP.z) - lipP.y : -1; if (bar.wine.litres <= 0.002) M.left = 0;
        if (M.left > 0) { if (M.over) { tiltTo(M, head, dt, 2.3); if (head > 0 && Math.hypot(lipP.x - C.x, lipP.z - C.z) < 0.034) { const rate = clamp(head / 0.0042, 0.12, 1.2), q = Math.min(M.left, bar.wine.litres, dt * 0.07 * rate); bar.wine.litres -= q; bar.w += q; M.left -= q; if (M.left < 2e-4) M.left = 0; jetTo(jetW, rate); } } } else { M.tilt += -M.tilt * damp(7); if (M.tilt < 0.1) { M.beat = 2; M.t = 0; } }
      } else if (M.beat === 2) { M.tilt *= 1 - damp(9); M.yaw += Math.atan2(Math.sin(J.rot - M.yaw), Math.cos(J.rot - M.yaw)) * damp(6); /* ručka se vrati na svoju stranu */ goal.copy(J.p).add(jugGrip(M.yaw, 0, a1)); const at = goal.clone(); rise(goal, C.y + 0.26); reach(goal, 12, dt); holdJug(M.yaw, M.tilt); if (hp.distanceTo(at) < 0.004 && Math.abs(Math.sin((J.rot - M.yaw) / 2)) < 0.02) { J.rot = M.yaw; putThing(J); sound.clink(0.7); M.beat = 3; M.t = 0; } } else if (freeJug(M.t, dt)) { M.mode = 'idle'; save(); }
    } else if (M.mode === 'water') {
      const T = bar.things.btl, th = M.tilt; axis3.set(0, Math.cos(th), 0).addScaledVector(side3, -Math.sin(th)); const n = a4.copy(side3).multiplyScalar(-Math.cos(th)).setY(-Math.sin(th)).clone(), beside = a2.copy(C).addScaledVector(side3, 0.145).clone(); beside.x += Math.sin(yf) * 0.04; beside.z += Math.cos(yf) * 0.04; beside.y += 0.05;
      // lijeva odvrne čep, pričeka i vrati ga
      const cp = M.beat === 1 ? jerk((M.t - 0.4) / 0.35) * (1 - jerk((M.t - 1.2) / 0.3)) : M.beat === 3 ? jerk((M.t - 0.2) / 0.3) * (1 - jerk((M.t - 0.85) / 0.25)) : 0; left = cp; if (cp > 0) { G.p.copy(T.group.position).addScaledVector(axis3, 0.331 + 0.2 * (1 - cp)).addScaledVector(side3, -0.02 - 0.1 * (1 - cp)); G.yaw = facing(G.p.x, G.p.z) - 0.6 + 0.5 * Math.sin(M.t * 14) * cp; }
      if (M.beat === 0) { seize(M, bHome, GRIP.btl, null, dt); if (M.t >= 0.7) { M.beat = 1; M.t = 0; sound.clink(0.3); } } else if (M.beat === 1 || M.beat === 3) {
        goal.copy(beside); goal.y += GRIP.btl; twistTo = 0; if (M.beat === 1) rise(goal, over(T, goal, GRIP.btl)); reach(goal, 12, dt); inHand(T, axis3, GRIP.btl); M.tilt *= 1 - damp(9); if (M.beat === 1) { if (M.t > 1.0 && room.bottle.cap.visible) { room.bottle.cap.visible = false; sound.fizz(); } if (M.t > 1.45) { M.beat = 2; M.t = 0; M.over = false; } } else { if (M.t > 0.7) room.bottle.cap.visible = true; if (M.t > 1.1) { M.beat = 4; M.t = 0; } }
      } else if (M.beat === 2) {
        if (M.left > 0 && !M.over) M.tilt += (0.75 - M.tilt) * damp(4); goal.copy(C).addScaledVector(side3, 0.013); goal.y += 0.109 + 0.024 + 0.05 * (1 - clamp(th / 0.8, 0, 1)); goal.addScaledVector(n, -LIP.btl[0]).addScaledVector(axis3, GRIP.btl - LIP.btl[1]); if (hp.distanceTo(goal) < 0.03 && th > 0.6) M.over = true; reach(goal, 12, dt); inHand(T, axis3, GRIP.btl); lipP.copy(T.group.position).addScaledVector(axis3, LIP.btl[1]).addScaledVector(n, LIP.btl[0]);
        bar.soda.update(0); const head = bar.soda.litres > 0.002 ? bar.soda.surface(lipP.x, lipP.z) - lipP.y : -1; if (bar.soda.litres <= 0.002) M.left = 0;
        if (M.left > 0) { if (M.over) { tiltTo(M, head, dt, 2.1); if (head > 0 && Math.hypot(lipP.x - C.x, lipP.z - C.z) < 0.034) { const rate = clamp(head / 0.0042, 0.12, 1.2), q = Math.min(M.left, bar.soda.litres, dt * 0.06 * rate); drunk = Math.min(1, drunk + q / SODA); bottleLook(); bar.addSoda(q); M.left -= q; if (M.left < 2e-4) M.left = 0; jetTo(jetS, rate); } } } else { M.tilt += -M.tilt * damp(6); if (M.tilt < 0.12) { M.beat = 3; M.t = 0; } }
      } else if (M.beat === 4) { M.tilt *= 1 - damp(9); goal.copy(bHome); goal.y += GRIP.btl; const at = goal.clone(); if (M.t <= dt) twistTo = twistAt(T, bHome.x, bHome.y, bHome.z, GRIP.btl); rise(goal, over(T, goal, GRIP.btl)); reach(goal, 12, dt); inHand(T, axis3, GRIP.btl); if (hp.distanceTo(at) < 0.004) { putThing(T); sound.clink(0.6); M.beat = 5; M.t = 0; } } else if (unhand(T, M.t, dt)) { M.mode = 'idle'; save(); }
    } else if (M.mode === 'sip') {
      const T = bar.things.glass, th = M.tilt, bk = a4.set(Math.sin(body.yaw), 0, Math.cos(body.yaw)).clone(); axis3.set(0, Math.cos(th), 0).addScaledVector(bk, Math.sin(th)); const n = bk.clone().multiplyScalar(Math.cos(th)).setY(-Math.sin(th));
      if (M.beat === 0) { seize(M, T.p, GRIP.glass, null, dt); if (M.t >= 0.7) { M.beat = 1; M.t = 0; sound.clink(0.3); } } else if (M.beat === 1) {
        // rub čaše na usne, a dalje ide samo onoliko nagiba koliko treba da tekućina dođe do ruba
        camPt(0, -0.064, -0.052, goal); goal.addScaledVector(n, -LIP.glass[0]).addScaledVector(axis3, GRIP.glass - LIP.glass[1]); twistTo = 0; if (!M.over) rise(goal, over(T, goal, GRIP.glass)); reach(goal, 11, dt); if (hp.distanceTo(goal) < 0.03) M.over = true; if (M.over) hp.lerp(goal, damp(14)); inHand(T, axis3, GRIP.glass); lipP.copy(T.group.position).addScaledVector(axis3, LIP.glass[1]).addScaledVector(n, LIP.glass[0]);
        bar.mixed.litres = bar.total; bar.mixed.update(0); const head = bar.total > 0 ? bar.mixed.surface(lipP.x, lipP.z) - lipP.y : -1; if (M.over && !M.stop && bar.total > 0) { tiltTo(M, head, dt, 1.95); if (head > 0 || th > 1.9) { const q = Math.min(bar.total, dt * 0.052 * clamp(head / 0.0042, 0.3, 1.1)), w0 = bar.w; bar.sip(q); promil += w0 - bar.w; M.n += q; if (M.n > 0.026 || bar.total === 0) { M.n = 0; M.gulps++; sound.gulp(); buzz(8); tire = Math.max(0.05, tire - 0.1); } } }
        if (M.over && (M.stop || bar.total === 0 || M.gulps >= 4)) { M.beat = 2; M.t = 0; M.gulps = 0; }
      } else if (M.beat === 2) { M.tilt *= 1 - damp(6); camPt(0.075, -0.17, -0.36, goal); reach(goal, 9, dt); inHand(T, axis3, GRIP.glass); if (M.n >= 0 && M.t > 0.45) { M.n = -1; if (bar.total === 0 && bar.m + M.w > 0 && Math.random() < 0.4) sound.burp(); else sound.sigh(0.9); } if (M.t > 1.7) { M.n = 0; M.over = false; M.t = 0; M.beat = M.stop || bar.total === 0 ? 3 : 1; } } else if (M.beat === 3) {
        M.tilt *= 1 - damp(9); goal.copy(T.p); goal.y += GRIP.glass; const at = goal.clone(); if (M.t <= dt) twistTo = twistAt(T, T.p.x, T.p.y, T.p.z, GRIP.glass); rise(goal, over(T, goal, GRIP.glass)); reach(goal, 12, dt); inHand(T, axis3, GRIP.glass); if (hp.distanceTo(at) < 0.004) { putThing(T); sound.clink(0.7); M.beat = 4; M.t = 0; }
      } else if (unhand(T, M.t, dt)) { M.mode = 'idle'; if (M.w > 0.04 && bar.total === 0) tell('sms.gem'); save(); }
      if (up3) { const look = M.beat === 1 && M.over ? -0.04 + 0.2 * clamp(th / 1.5, 0, 1) : -0.3; body.pitch += (look - body.pitch) * damp(3.2); }
    }
    if (!flow) { jetW.pour(null); jetS.pour(null); } sound.fill(flow, full3); G.k = Math.max(left, G.k - dt * 5);
  };

  // ---- gablec: pola kruha s podrigušom ili parizerom, uz bocu piva KAJ ----
  interface Eat { mode: 'idle' | 'bite' | 'beer' | 'slice'; beat: number; t: number; puff: number; tilt: number; over: boolean; stop: boolean; gulps: number; n: number; hold: number; ate: number; edge0?: number; snack: boolean; /** koliko je šnita odlijepljena, 0 do 1 */ peel: number; /** kamo se odlaže kruh */ put?: { x: number; z: number }; /** do koliko litara se pije */ to: number }
  let eat: Eat | null = null, burps = 0, burpAt = 0; const { food } = bar, noBeer = () => bar.beer.litres < 0.004, flip = makeLighter(0x1c5fb0), FLIP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI), LOAF = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1))), LOAFI = LOAF.clone().invert(), hq = new THREE.Quaternion(), hq2 = new THREE.Quaternion(), loafQ = new THREE.Quaternion(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), e3 = new THREE.Vector3(), em = new THREE.Matrix4();
  flip.root.visible = false; scene.add(flip.root);
  const newEat = (): Eat => ({ mode: 'idle', beat: 0, t: 0, puff: 0, tilt: 0, over: false, stop: false, gulps: 0, n: 0, hold: holdAt(food.bites), ate: 0, snack: false, peel: 0, put: undefined, to: 9 });
  const eatGo = (mode: Eat['mode']) => { if (eat?.mode === 'idle') Object.assign(eat, newEat(), { mode, snack: mode === 'slice', to: bar.beer.litres }); if (eat && mode !== 'idle') enter(); };
  /** Koliko je majstor nacvrcan, od 0 do 1. Trijezni se sam, a brže uz kruh i mineralnu. */
  /** Od pola boce piva naviše pogled se muti, jedna cijela se već jasno vidi, a uz dvije se soba valja. */
  const tipsy = () => { const q = clamp((promil - 0.09) / 0.24, 0, 1); return q * q * (3 - 2 * q); }; let sway3 = 0, sayAt = 0, tight = false; const say = { text: '', till: 0 }, deck: Record<string, string[]> = {};
  /** Izreka iz popisa; nijedna se ne ponovi dok se svi ne izredaju. */
  const quip = (k: 'food.fun' | 'food.funIt' | 'drunk.say', s: number) => { if (!deck[k]?.length) { const a = [...list(k)]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } if (a[a.length - 1] === say.text) a.reverse(); deck[k] = a; } say.text = deck[k].pop()!; say.till = now + s; };
  const drunkStep = (dt: number) => {
    const q = tipsy(); sway3 += (q - sway3) * (1 - Math.exp(-dt * 0.9)); post.drunk = sway3; if (phase === 'title') return;
    if (q > 0.12 && !tight) { tight = true; sayAt = now + 16; tell('sms.drunk'); say.text = t('drunk.much'); say.till = now + 9; } if (tight && q < 0.02) { tight = false; say.text = t('drunk.sober'); say.till = now + 5; }
    if (tight && !rest && now > sayAt) { sayAt = now + 16 + 12 * Math.random(); quip('drunk.say', 4.5); }
  };
  const drinkTo = (v: number) => { if (eat?.mode === 'beer' && !eat.stop) eat.to = Math.max(0, v < 0.01 ? 0 : v); }, thirsty = (M: Eat) => bar.beer.litres > M.to + 1e-4, waits = (M: Eat) => M.mode === 'beer' && M.beat === 3 && !M.stop && !noBeer() && !thirsty(M), mouthP = new THREE.Vector3(), tornP = new THREE.Vector3(), tornQ = new THREE.Quaternion();
  const endEat = () => { if (!eat || !rest) return; food.swallow(); food.jaw.value.z = 0; const home: View = rest; eat = null; rest = null; person.grip.k = 0; flip.root.visible = false; goHome({ ...home }); ui.showSlider(true); save(); };
  /** Šaka odozgo legne na kruh: dlan na kori, palac prema odrezanoj strani. */
  const seizeOn = (S: { t: number; puff: number }, p: THREE.Vector3, q: THREE.Quaternion, dt: number) => {
    const g = S.puff; a4.set(1, 0, 0).applyQuaternion(q); goal.copy(p).addScaledVector(a4, 0.1 * (1 - jerk(g / 0.62))); grasp.open = 1 - 0.92 * jerk((g - 0.62) / 0.38); S.t += dt;
    if (g === 0) { goal.y += 0.05 * (1 - jerk(S.t / 0.5)); reach(goal, 15, dt); if (S.t > 0.35 && hp.distanceTo(goal) < 0.02) S.puff = 0.001; } else { S.puff += dt / 0.42; hp.lerp(goal, 1 - Math.exp(-dt * 30)); hv.set(0, 0, 0); }
    grasp.root.position.copy(hp); grasp.root.quaternion.copy(hq.copy(q)); return S.puff >= 1;
  };
  /** Gdje je šaka kad kruh stoji na papiru. */
  const loafGrip = (T: Thing, hold: number, q: THREE.Quaternion, out: THREE.Vector3) => { q.copy(T.group.quaternion); out.set(hold, food.eaten ? 0.012 : 0.037 * (1 - 0.62 * food.squash) + 0.0014, 0).applyQuaternion(q).add(T.group.position); return q.multiply(LOAF); };
  /** Okret kruha pred licem: `x` je smjer odrezane strane, `u` smjer gornje kore, oba gledano iz kamere. */
  const loafTurn = (x: THREE.Vector3, u: THREE.Vector3, out: THREE.Quaternion) => { x.normalize(); u.addScaledVector(x, -u.dot(x)).normalize(); return out.setFromRotationMatrix(em.makeBasis(x, u, e3.crossVectors(x, u))).premultiply(cam.quaternion).multiply(LOAF); };
  const holdLoaf = (hold: number) => { grasp.root.position.copy(hp); grasp.root.quaternion.copy(hq); loafQ.copy(hq).multiply(LOAFI); food.carry(e3.set(-hold, -0.037, 0).applyQuaternion(loafQ).add(hp), loafQ); };
  /** Šaka se namjesti prema onome što uzima. */
  const fitHand = () => { const k = carry ? carry.T.key : gem ? gem.mode === 'sip' ? 'glass' : 'btl' : eat ? eat.mode === 'beer' ? 'beer' : 'none' : 'btl'; grasp.fit(k === 'btl' || k === 'beer' || k === 'glass' ? k : 'none'); };
  const eatStep = (dt: number) => {
    const M = eat!, R = rest!, beer = M.mode === 'beer', T = beer ? bar.things.beer : M.mode === 'slice' ? bar.things.slices : bar.things.gablec, C = T.p, G = person.grip, damp = (q: number) => 1 - Math.exp(-dt * q), up3 = M.mode !== 'idle' && M.beat > 0 && M.beat < (beer ? 4 : 3) && !(M.mode === 'slice' && M.peel < 1); prev.copy(hp); let left = 0; if (near(C.x, C.z, 0.62, dt) < 0.57 && M.mode === 'idle') backOff(C.x, C.z, 0.58, dt);
    if (!up3) { peer(C.x, C.z, 0.05, 0.38, 0.5); watch(a1.set(C.x, C.y + 0.04, C.z), R.yaw, 0.95, dt); }
    if (M.mode === 'bite') {
      if (M.beat === 0 || M.beat === 2 && M.t > 0.1) food.prepare(); M.hold += (holdAt(food.bites) - M.hold) * damp(M.beat === 2 ? 3 : 0); if (M.beat > 0) M.t += dt;
      if (M.beat === 0) { loafGrip(T, M.hold, hq2, e1); if (seizeOn(M, e1, hq2, dt)) { M.beat = 1; M.t = 0; sound.paper(0.9); buzz(8); } } else if (M.beat === 1) {
        // odrezana strana ide ustima; zubi stisnu, kruh se malo opire, a onda se komad otkine
        const bite = M.over ? M.n : 0, tug = jerk((bite - 0.17) / 0.24), J = food.jaw.value; loafTurn(e1.set(-0.16 - 0.16 * tug, 0.12 - 0.1 * tug, 0.97), e2.set(0.34 + 0.12 * tug, 0.94, 0), hq2); hq.slerp(hq2, damp(6.5 + 8 * tug)); biteAt(food.bites, e1); J.x = e1.x - 0.008; J.y = e1.z; e1.sub(e2.set(M.hold, 0.037, 0)).applyQuaternion(loafQ.copy(hq).multiply(LOAFI)); camPt(0.012 * tug, -0.05 - 0.004 * tug, -0.16 - 0.013 * tug + 0.0009 * tug * Math.sin(now * 70), goal).sub(e1); if (M.t < 0.3) goal.y = Math.min(goal.y, hp.y + 0.1); reach(goal, M.over ? 16 : 10.5, dt); holdLoaf(M.hold);
        if (!M.over && M.t > 0.45 && hp.distanceTo(goal) < 0.012 && hq.angleTo(hq2) < 0.12) { M.over = true; M.n = 0; sound.paper(0.25); } if (M.over) { M.n += dt; J.z = 0.42 * jerk(M.n / 0.16); if (M.n > 0.42) {
          M.over = false; M.ate++; promil = Math.max(0, promil - 0.008); if (food.filling === PARIZER && (M.ate & 1)) quip(job.mode === 'it' && Math.random() < 0.4 ? 'food.funIt' : 'food.fun', 4.6); food.tear(); food.piece.getWorldPosition(tornP); tornQ.copy(loafQ); sound.bite(); buzz(14); tire = Math.max(0.05, tire - 0.07); camPt(0, -0.055, -0.165, e1); food.crumb(e1, 16 + Math.round(8 * Math.random()), 0.07, 0.02); M.beat = 2; M.t = 0; M.n = 0; } }
      } else if (M.beat === 2) {
        // komad ode u usta, a kruh ostane pred očima da se vidi dokle je zagrizao
        const far = jerk((M.t - 0.75) / 0.6); food.jaw.value.z = 0.42 * Math.exp(-M.t * 5); if (food.piece.visible) { const k = jerk(M.t / 0.34); camPt(0, -0.05, -0.16, mouthP); camPt(-0.004, -0.115, -0.07, e1).sub(mouthP).multiplyScalar(k).add(tornP); food.carryPiece(e1, hq2.setFromAxisAngle(right, 0.5 * k).multiply(tornQ)); if (M.t > 0.34) food.swallow(); }
        loafTurn(e1.set(-0.5 - 0.1 * far, 0.24 + 0.02 * far, 0.82 - 0.06 * far), e2.set(0.24, 0.95, 0.2 * far), hq2); hq.slerp(hq2, damp(5)); camPt(0.05 + 0.035 * far, -0.062 - 0.026 * far, -0.27 - 0.08 * far, goal); goal.y += 0.0012 * Math.sin(now * 9); if (food.eaten) camPt(0.17, -0.26, -0.36, goal); reach(goal, 8, dt); if (food.eaten) { grasp.root.position.copy(hp); grasp.root.quaternion.copy(hq); grasp.open += (0.4 - grasp.open) * damp(5); } else holdLoaf(M.hold);
        if (M.t > 0.5 + M.n * 0.36 && M.n < 5) { M.n++; sound.chew(1 - 0.1 * M.n); if (!food.eaten && Math.random() < 0.4) food.crumb(e1.copy(hp).setY(hp.y - 0.02), 3, 0.02, 0.02); } if (M.t > 2.5) { M.t = 0; M.n = 0; if (food.eaten) { M.beat = 4; sound.sigh(0.9); } else M.beat = M.stop ? 3 : 1; }
      } else if (M.beat === 3) {
        if (M.put) { const L = landing(T, M.put.x, M.put.z); M.put = undefined; if (L.ok) { food.leavePaper(); T.on = L.on; T.x = L.on ? L.x - PROPS.stack.x : L.x; T.z = L.on ? L.z - PROPS.stack.z : L.z; T.rot = facing(L.x, L.z) + Math.PI; putThing(T); } }
        loafGrip(T, M.hold, hq2, goal); e2.copy(goal); hq.slerp(hq2, damp(8)); rise(goal, Math.max(C.y + 0.14, overTop(hp.x, hp.z, goal.x, goal.z, hp.y - 0.06, 0.1, posts(T)) + 0.09)); reach(goal, 12, dt); holdLoaf(M.hold); if (hp.distanceTo(e2) < 0.004 && hq.angleTo(hq2) < 0.03) { food.rest(); sound.paper(0.7); M.beat = 4; M.t = 0; }
      } else if (letGo(M.t, dt)) {
        const pod = food.filling === PODRIGUSA; M.mode = 'idle'; if (pod && M.ate > 1) { burps = food.eaten ? 3 : 1; burpAt = now + 2.5; } if (food.eaten) tell(pod ? 'sms.podri' : 'sms.pariz'); save();
      }
    } else if (M.mode === 'slice') {
      // jedna šnita: prsti je podignu za rub, objesi se i ode u usta
      M.t += dt; const yw = facing(M.beat ? hp.x : C.x, M.beat ? hp.z : C.z), S = bar.slices;
      if (M.beat === 0) {
        M.hold = yw + 0.95 - T.rot; /* zdesna, da šaka ne zaklanja šnitu */ S.grip(M.hold, goal); goal.y += 0.0015 + 0.06 * (1 - jerk(M.t / 0.4)); reach(goal, 16, dt); fingers(0, 0, 0, dt, 12); if (M.t > 0.42 && hp.distanceTo(goal) < 0.012) { M.beat = 1; M.t = 0; M.edge0 = M.hold + T.rot; sound.pick('soft'); buzz(6); }
      } else if (M.beat === 1) {
        // šnita visi iz prstiju i spušta se u usta: tri zagriza, a ostatak odjednom
        if (M.peel < 1) {
          // prsti podignu rub, šnita se malo drži one ispod, pa se polako odlijepi
          const q0 = M.peel; M.peel = Math.min(1, M.peel + dt / 1.25); const f = M.peel < 0.3 ? 0.3 * (M.peel / 0.3) ** 1.6 * 0.6 : 0.18 + 0.82 * jerk((M.peel - 0.3) / 0.7), D = 0.092 * f, y4 = M.hold + T.rot; M.t = 0; S.peelAt(M.hold, D, goal); hp.lerp(goal, 1 - Math.exp(-dt * 40)); hv.set(0, 0, 0); fingers(0.88, 0.95, 0, dt, 30);
          S.hold(goal, y4, M.hold, 0, D, 0); S.cling(M.hold, 0.0065 * jerk(D / 0.014) * (1 - jerk((D - 0.021) / 0.007))); hp.copy(goal); if (q0 < 0.42 && M.peel >= 0.42) { sound.unstick(); buzz(6); } if (M.peel >= 1) { S.cling(M.hold, 0); M.edge0 = y4; }
          picker.root.position.copy(hp); picker.root.rotation.set(-0.12 - 0.35 * jerk(D / 0.05), y4, 0, 'YXZ'); return;
        }
        const off4 = M.gulps ? 1 : jerk(M.t / 0.45), y5 = M.edge0! + Math.atan2(Math.sin(yw - M.edge0!), Math.cos(yw - M.edge0!)) * off4; const gulp3 = M.gulps > 2, away = M.over ? 1 - jerk((M.t - 0.55) / 0.5) : 0; fingers(0.88 * jerk(M.t / 0.12 + M.gulps), 0.95 * jerk(M.t / 0.16 + M.gulps), 0, dt, 30); M.tilt += (0.9 - M.tilt) * damp(6); M.puff += (1.2 - M.puff) * damp(M.t > 0.25 || M.gulps ? 6 : 0); S.hold(hp, y5 + M.puff, M.hold, M.tilt, 0.092, off4); S.tip(M.hold, e2);
        const dip3 = gulp3 && !M.over ? jerk((M.t - 1.1) / 0.3) : 0; camPt(0.03 * away, -0.05 + 0.02 * away - 0.09 * dip3, -0.165 - 0.05 * away + 0.06 * dip3, mouthP); goal.copy(hp).add(mouthP).sub(e2); if (M.t < 0.35 && !M.gulps) goal.lerp(e1.copy(hp).setY(C.y + 0.16), 0.75); reach(goal, 9, dt);
        if (!M.over && !gulp3 && M.t > (M.gulps ? 0.12 : 1) && e2.distanceTo(mouthP) < 0.007 && (M.n += dt) > 0.12) { M.gulps++; if (M.gulps === 1) quip('food.fun', 5); S.bite(M.hold, M.gulps); sound.chew(1); buzz(8); M.over = true; M.t = 0; M.n = 0; }
        if (M.over) { if (M.t > 0.3 + M.n * 0.34 && M.n < 2) { M.n++; sound.chew(0.9 - 0.15 * M.n); } if (M.t > 1.05) { M.over = false; M.t = 0; M.n = 0; } }
        if (gulp3 && !M.over && M.t > 1.42) { S.eat(); if (!S.left) { bar.setSlices(0); putThing(T); } sound.chew(1); buzz(8); tire = Math.max(0.05, tire - 0.04); M.beat = 2; M.t = 0; M.n = 0; }
      } else if (M.beat === 2) { fingers(0, 0, 0, dt, 12); camPt(0.17, -0.26, -0.36, goal); reach(goal, 7, dt); if (M.t > 0.34 + M.n * 0.36 && M.n < 4) { M.n++; sound.chew(1 - 0.12 * M.n); } if (M.t > 1.9) { M.mode = 'idle'; save(); } }
      if (M.beat === 2) M.puff *= 1 - damp(4); picker.root.position.copy(hp); picker.root.rotation.set(-0.12, M.beat === 0 ? yw + 0.95 : (M.beat === 1 ? yw + (M.edge0! - yw) * (1 - (M.gulps ? 1 : jerk(M.t / 0.45))) : yw) + M.puff, 0, 'YXZ');
    } else if (beer) {
      const th = M.tilt, bk = a4.set(Math.sin(body.yaw), 0, Math.cos(body.yaw)).clone(), snug = () => { grasp.open = 0; }, { beer: brew } = bar; axis3.set(0, Math.cos(th), 0).addScaledVector(bk, Math.sin(th)); const n = bk.clone().multiplyScalar(Math.cos(th)).setY(-Math.sin(th)); if (M.beat > 0) M.t += dt; flip.root.visible = false;
      if (up3) T.rot += Math.atan2(Math.sin(body.yaw - T.rot), Math.cos(body.yaw - T.rot)) * damp(4); // etiketa gleda prema majstoru
      if (M.beat === 0) { seize(M, C, KAJ_GRIP, null, dt); if (M.t >= 0.7) { M.beat = bar.opened ? 3 : 1; M.t = bar.opened ? 1.3 : 0; M.n = 1; sound.clink(0.35); buzz(8); } } else if (M.beat === 1) {
        // čep skida upaljačem u lijevoj: podvuče ga pod zupce i pritisne
        camPt(0.06, -0.2, -0.4, goal); twistTo = 0; rise(goal, over(T, goal, KAJ_GRIP)); reach(goal, 9, dt); inHand(T, axis3, KAJ_GRIP); snug(); left = jerk((M.t - 0.3) / 0.45) * (1 - jerk((M.t - 1.45) / 0.35)); const pry = jerk((M.t - 0.95) / 0.13);
        if (left > 0) { G.yaw = body.yaw - 0.25; e1.set(Math.cos(G.yaw), 0, -Math.sin(G.yaw)); const slope = 0.12 - 0.5 * pry; e2.copy(e1).multiplyScalar(Math.cos(slope)).setY(-Math.sin(slope)); e3.copy(T.group.position).addScaledVector(axis3, CAP_Y - 0.004).addScaledVector(e1, -0.0165); G.p.copy(e3).addScaledVector(e2, -0.058).addScaledVector(e1, -0.12 * (1 - left)); G.p.y -= 0.03 * (1 - left); flip.root.visible = left > 0.35; flip.root.position.copy(G.p).addScaledVector(e2, 0.012); flip.root.quaternion.setFromUnitVectors(UP, e2).multiply(FLIP); }
        if (M.t > 1.05 && !bar.opened) { bar.popCap(T.group, e1.copy(right).multiplyScalar(0.3 + 0.25 * Math.random()).addScaledVector(fwd, 0.35 + 0.3 * Math.random()).setY(1.5)); sound.psst(); buzz(16); window.setTimeout(() => sound.tinkle(), 520); e1.copy(T.group.position).addScaledVector(axis3, KAJ_H + 0.002); for (let i = 0; i < 9; i++) { const a = Math.random() * 6.28; water.drop(e1.x, e1.y, e1.z, Math.cos(a) * 0.12, 0.3 + 0.35 * Math.random(), Math.sin(a) * 0.12, 0.0006 + 0.0005 * Math.random()); } } if (M.t > 1.85) { M.beat = 3; M.t = 2; M.n = 1; }
      } else if (M.beat === 2) {
        camPt(0, -0.058, -0.075, goal); twistTo = 0; goal.addScaledVector(n, -KAJ_LIP[0]).addScaledVector(axis3, KAJ_GRIP - KAJ_LIP[1]); if (M.t < 0.35 && !M.over) goal.y = Math.min(goal.y, hp.y + 0.1); reach(goal, 11, dt); if (!M.over) M.tilt += (0.75 - M.tilt) * damp(3); if (hp.distanceTo(goal) < 0.03 && th > 0.5) M.over = true; if (M.over) hp.lerp(goal, damp(14)); inHand(T, axis3, KAJ_GRIP); snug(); lipP.copy(T.group.position).addScaledVector(axis3, KAJ_LIP[1]).addScaledVector(n, KAJ_LIP[0]);
        brew.update(0); const head = noBeer() ? -1 : brew.surface(lipP.x, lipP.z) - lipP.y; if (M.over && !M.stop && thirsty(M)) { tiltTo(M, head, dt, 2.1); if (head > 0 || th > 2.05) { const q = Math.min(brew.litres - M.to, dt * 0.06 * clamp(head / 0.0042, 0.35, 1.1)); brew.litres -= q; promil += q * 0.42; M.n += q; if (M.n > 0.028 || M.n > 0.008 && !thirsty(M)) { M.n = 0; M.gulps++; sound.gulp(); buzz(8); tire = Math.max(0.05, tire - 0.07); } } }
        if (noBeer()) brew.litres = 0; if (M.over && (M.stop || !thirsty(M) || M.gulps >= 5)) { M.beat = 3; M.t = 0; M.n = 0; M.gulps = 0; M.over = false; }
      } else if (M.beat === 3) {
        M.tilt *= 1 - damp(6); /* boca je pred očima, da se vidi koliko je ostalo */ camPt(0.045, -0.085, -0.4, goal); twistTo = 0; rise(goal, over(T, goal, KAJ_GRIP)); reach(goal, 8, dt); inHand(T, axis3, KAJ_GRIP); snug(); if (!M.n && M.t > 0.45) { M.n = 1; if (Math.random() < (burps || noBeer() ? 0.75 : 0.4)) { sound.burp(); if (burps) burps--; } else sound.sigh(0.9); } if (M.t > 1.6 && !waits(M)) { M.n = 0; M.t = 0; M.beat = M.stop || noBeer() ? 4 : 2; }
      } else if (M.beat === 4) {
        M.tilt *= 1 - damp(9); goal.copy(C); goal.y += KAJ_GRIP; e2.copy(goal); if (M.t <= dt) twistTo = twistAt(T, C.x, C.y, C.z, KAJ_GRIP); rise(goal, over(T, goal, KAJ_GRIP)); reach(goal, 12, dt); inHand(T, axis3, KAJ_GRIP); snug(); if (hp.distanceTo(e2) < 0.004) { putThing(T); sound.clink(0.6); M.beat = 5; M.t = 0; }
      } else if (unhand(T, M.t, dt)) { M.mode = 'idle'; if (noBeer()) tell('sms.beer'); save(); }
    }
    if (up3) { const look = beer && M.beat === 2 && M.over ? -0.42 + 0.5 * clamp((M.tilt - 0.5) / 1.4, 0, 1) : -0.32; body.pitch += (look - body.pitch) * damp(3.2); } G.k = Math.max(left, G.k - dt * 5);
  };

  const smokeStep = (dt: number) => {
    const R = rest!; R.t += dt; const t3 = R.t, axis = new THREE.Vector3(), LIT = 5.4, CYC = 5.4, PUFFS = 3; prev.copy(hp); let glow = 0.35;
    const mouthP = camPt(0.012, -0.06, -0.078, new THREE.Vector3()), mouthD = new THREE.Vector3(0.12, 0.1, -0.98).normalize().applyQuaternion(cam.quaternion), pocket = new THREE.Vector3(body.x, body.h - 0.44, body.z).addScaledVector(fwd, 0.13).addScaledVector(right, 0.03), P = new THREE.Vector3(), D = new THREE.Vector3();
    // šaka drži cigaretu između palca i kažiprsta
    const hold = (f: THREE.Vector3, d: THREE.Vector3) => { cig.root.position.copy(f); cig.root.quaternion.setFromUnitVectors(a1.set(0, 1, 0), d); axis.set(0, 1, 0).addScaledVector(d, 0.55).normalize(); a2.copy(f).addScaledVector(d, 0.016); wrap(a2, axis); hp.copy(a2).sub(a1.set(-0.021, 0.041, -0.012).applyQuaternion(fist.root.quaternion)); fist.root.position.copy(hp); hv.set(0, 0, 0); };
    const free3 = (to: THREE.Vector3, up2: THREE.Vector3) => { reach(to, 14, dt); wrap(hp, up2); fist.root.position.copy(hp); }; lighter.root.visible = false;
    if (t3 < 0.8) { free3(pocket, a4.set(0, 1, 0)); if (R.beat === 0) { R.beat = 1; sound.pick('soft'); } } else if (t3 < 1.7) { const k = jerk((t3 - 0.8) / 0.8); cig.root.visible = true; hold(P.copy(pocket).lerp(mouthP, k), D.set(0.1, 1, -0.2).normalize().lerp(mouthD, k).normalize()); glow = 0; } else if (t3 < LIT) {
      cig.root.position.copy(mouthP); cig.root.quaternion.setFromUnitVectors(a1.set(0, 1, 0), mouthD); cig.root.updateMatrixWorld(true); cig.tip.getWorldPosition(P); const L = t3 > 2.35 && t3 < 4.75, near1 = L && t3 > 2.6 && t3 < 4.3; lighter.root.visible = L; axis.set(-0.18, 1, 0.1).normalize(); goal.copy(near1 ? a1.copy(P).addScaledVector(axis, -0.092) : t3 > 4.85 ? a1.copy(mouthP).addScaledVector(axis, -0.05) : pocket); free3(goal, axis);
      const at2 = hp.distanceTo(goal) < 0.05; if (t3 > 3.15 && R.beat === 1) { R.beat = 2; sound.flint(false); } if (t3 > 3.45 && R.beat === 2) { R.beat = 3; sound.flint(true); } const fl = t3 > 3.47 && t3 < 4.32 && at2 ? Math.min(1, (t3 - 3.47) * 9) * (t3 > 4.2 ? 0.5 : 1) : 0; lighter.set(fl * (1 + 0.25 * Math.sin(Math.max(0, t3 - 3.7) * 9)), now); if (t3 > 3.75 && R.beat === 3) { R.beat = 4; sound.drag(); } glow = t3 < 3.7 ? 0 : 2.4 * Math.min(1, (t3 - 3.7) * 3) * (t3 > 4.5 ? 0.3 : 1); if (t3 > 4.2 && R.beat === 4) { R.beat = 5; R.left -= 0.08; }
    } else {
      const c = t3 - LIT, n = Math.floor(c / CYC), s = c - n * CYC, last3 = n >= PUFFS || R.stop && R.puff >= 100; if (R.stop && R.puff < 100) { R.puff = 100; R.t = LIT + PUFFS * CYC; return; }
      const rest3 = a4.set(body.x, body.h - 0.3, body.z).addScaledVector(fwd, 0.38).addScaledVector(right, 0.13).clone(), rD = new THREE.Vector3(-0.35, 0.62, 0).addScaledVector(fwd, 0.7).normalize();
      if (!last3) { const k = s < 4 ? jerk(s / 0.85) * (1 - jerk((s - 3.2) / 0.8)) : 0; P.copy(mouthP).lerp(rest3, k); D.copy(mouthD).lerp(rD, k).normalize(); if (s > 2.3 && s < 2.62) P.y -= 0.007 * Math.abs(Math.sin((s - 2.3) * 19)); hold(P, D);
        if (s < 1.75 && s > 0.25) for (let i = 0; i < 2; i++) if (Math.random() < dt * 34) { camPt(0.0, -0.05, -0.1, a1); a2.set((Math.random() - 0.5) * 0.24, 0.03 + (Math.random() - 0.5) * 0.18, -0.75 * (1 - s / 2.6)).applyQuaternion(cam.quaternion); smoke.add(a1, a2, 0.035, 0.3 * (1 - s / 2.2), 3.4 + Math.random() * 2); } if (s > 0.2 && R.puff === n * 3) { R.puff++; sound.sigh(0.8); tire = Math.max(0.05, tire - 0.12); }
        if (s > 2.36 && R.puff === n * 3 + 1) { R.puff++; cig.root.updateMatrixWorld(true); cig.tip.getWorldPosition(a1); for (let i = 0; i < 7; i++) mortar.dust(a1.x, a1.y, a1.z, 1); if (a1.z > 0.85) water.spot(a1.x, groundAt(a1.x, a1.z), a1.z, 0.007, 0.18, 90); R.ash = 0; sound.tick(); }
        if (s > 4) { glow = 0.35 + 2.4 * Math.sin(Math.PI * clamp((s - 4) / 1.35, 0, 1)); const b = dt * 0.17; R.left -= b; R.ash += b * 0.045; if (R.puff === n * 3 + 2) { R.puff++; sound.drag(); } } } else {
        // zgazi je na betonu, nikad po pločicama
        const e = t3 - LIT - PUFFS * CYC, kr = bar.things.krpa, on5 = !!R.lay && !kr.gone; if (on5) near(kr.p.x, kr.p.z, 0.6, dt); const oy = on5 ? kr.p.y + rag.peak - 0.004 : 0, ox = on5 ? kr.p.x : clamp(body.x + right.x * 0.24 + fwd.x * 0.2, 0.3, 2.1), oz = on5 ? kr.p.z : Math.max(TARGET[1] + PIECE.hz + 0.17, body.z + right.z * 0.24 + fwd.z * 0.2), k = jerk(e / 1.0); P.set(ox, 0.012 + oy, oz); const spot = P.clone(); rD.lerp(a1.set(0.25, -0.9, -0.2).normalize(), k).normalize(); a1.copy(P); a1.y += 0.03 + R.left * 0.045; P.copy(R.from ?? rest3).lerp(a1, k); if (on5) P.y += 0.1 * Math.sin(Math.PI * k); if (on5 && e > 1.12) { if (other.soak > 0.15) { sound.sizzle(0.8); note = { text: 'fire.wet', till: now + 5 }; R.from = P.clone(); R.lay = false; R.t = LIT + PUFFS * CYC; hold(P, rD); return; } cig.set(Math.max(0.05, R.left), R.ash); cig.root.position.set(ox - 0.02, oy + 0.004, oz); cig.root.quaternion.setFromUnitVectors(a1.set(0, 1, 0), a2.set(0.93, -0.03, 0.3).normalize()); rag.light(); goHome({ ...(R as View) }); rest = null; sound.setDown(); save(); return; } if (e > 1) { P.y -= 0.022 * jerk((e - 1) / 0.2); P.x += 0.004 * Math.sin(e * 24); } hold(P, rD); watch(spot, R.yaw, 0.6, dt); if (e > 1.1 && R.beat < 9) { R.beat = 9; sound.hissOut(); } glow = e > 1.15 ? 0 : 0.35;
        if (e > 1.55) { cig.root.visible = false; addStub(ox, oz, Math.random() * 6.28); if (stubG.children.length > 12) { stubG.remove(stubG.children[0]); stubs.shift(); } goHome({ ...(R as View) }); rest = null; save(); return; } }
    }
    cig.set(Math.max(0.05, R.left), R.ash); cig.glow(glow); tire = Math.max(0.05, tire - dt * 0.02); if (glow > 0.2) { R.left -= dt * 0.006; R.ash += dt * 0.0007; cig.root.updateMatrixWorld(true); cig.tip.getWorldPosition(a1); const from3 = R.tip ??= a1.clone(), calm = dt * (glow > 1.4 ? 40 : 30), rate = Math.min(12, Math.max(calm, from3.distanceTo(a1) / 0.007)), w0 = R.wisp; R.wisp += rate; /* kad se ruka miče, nit se razvuče i prorijedi, a ne raspadne u kuglice */ for (let i = 1; R.wisp > 1; i++) { R.wisp--; a4.lerpVectors(from3, a1, Math.min(1, (i - w0) / rate)); const thin = calm / rate; smoke.add(a4, a2.set((Math.random() - 0.5) * 0.006, 0.12 + 0.03 * Math.random(), (Math.random() - 0.5) * 0.006), 0.0085 + 0.004 * (1 - thin), 0.8 * Math.max(0.16, Math.sqrt(thin) * thin), 2.6 + Math.random() * 1.4); } from3.copy(a1); }
  };

  const clockText = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let askV = true, askT = 0; const askNow = () => { if (now > askT) { askV = askOk(); askT = now + 0.4; } return askV; };
  /** Koliko će se sekundi pogled još mutiti dok alkohol ne ispari. */
  const blurry = () => { let s = 0; for (let p = promil; p > 0.105 && s < 300; s++) { const q = clamp((p - 0.09) / 0.24, 0, 1); p -= 0.0016 + 0.0042 * q * q * (3 - 2 * q); } return s; };
  const drops = (): [string, string, number] => [tight ? t('g.blur', { s: String(Math.max(1, blurry())) }) : t('g.promil'), `${num(promil * 2.4, 1)} ‰`, Math.min(1, promil / 0.5)];
  // ---- „Završi postavljanje pločice": ista ruka i isti pokreti, od onoga što je već napravljeno ----
  function* wait(ok: () => boolean, max = 40): Generator<void> { const t0 = now; while (!ok() && now - t0 < max) yield; }
  const idle = () => !busy() && !back && !leave && !entering && !veil && (phase !== 'place' || dropT < 0);
  /** Stani tamo odakle se radi, ako je tijelo negdje drugdje. */
  function* post3(): Generator<void> { ptr.down = false; yield* wait(idle); const f = free('work'), dx = f.at[0] - f.x, dz = f.at[1] - f.z, yaw3 = Math.atan2(-dx, -dz), pitch = -Math.atan2(f.h, Math.hypot(dx, dz)); if (Math.hypot(body.x - f.x, body.z - f.z) < 0.17 && Math.abs(body.yaw - yaw3) < 0.12 && Math.abs(body.pitch - pitch) < 0.12 && Math.abs(body.h - f.h) < 0.08) return; drift.set(0, 0, 0); follow.set(0, 0, 0); goHome({ ...view(), x: f.x, z: f.z, h: f.h, yaw: yaw3, pitch, ax: aimP.x, az: aimP.z, px: ptr.x, py: ptr.y }); yield* wait(idle, 3); }
  /** Potez alatom kroz zadane točke, `v` metara u sekundi. */
  function* pass(pts: number[][], v: number): Generator<void> {
    ptr.down = false; const from = aimP.clone(), [x0, z0] = pts[0], far = Math.hypot(x0 - from.x, z0 - from.z), T = 0.12 + far / 1.1; for (let t = now; now - t < T;) { const k = jerk((now - t) / T); aimP.set(from.x + (x0 - from.x) * k, aimP.y, from.z + (z0 - from.z) * k); yield; }
    const tw = now; yield* wait(() => Math.hypot(hp.x - goal.x, hp.z - goal.z) < 0.03 && (tool !== trowel || now - tw > 1.2 || Math.abs(Math.sin(wy - body.yaw - yaw)) < 0.05), 3); ptr.t0 = now; ptr.moved = 0; const t1 = now; do { ptr.down = true; yield; } while (!stroked && tool !== hammer && now - t1 < 1.4);
    for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, d] = pts[i], L = Math.hypot(c - a, d - b), q = L / v * 1.35 + 0.05; for (let t = now; now - t < q;) { const u = (now - t) / q, k = u * u * (3 - 2 * u); ptr.down = true; aimP.x = a + (c - a) * k; aimP.z = b + (d - b) * k; yield; } aimP.x = c; aimP.z = d; }
    for (let t = now; now - t < 0.12;) { ptr.down = true; yield; } ptr.down = false; if (phase === 'spread') coverage(); yield* wait(() => false, 0.1);
  }
  /** Voda, prah i miješanje po receptu. */
  function* mixing(): Generator<void> {
    yield* wait(idle); if (!mix) startMix(); yield* wait(() => !!mix, 3); for (let n = 0; n < 9 && mix; n++) {
      yield* wait(() => !mix || mix.mode === 'idle', 60); if (!mix) return; const S = mixNeed(), { w, p } = mortar; if (S.step === 'water' && mortar.litres < FULL - 0.4) ui.onMix('water', Math.max(0.05, Math.round((p > 0.05 ? p * IDEAL - w : 1.1 - w) * 100) / 100)); else if (S.step === 'powder') ui.onMix('powder', Math.max(0.1, Math.round((w / IDEAL - p) * 10) / 10)); else if (mortar.mixed < 0.98) { mix.mode = 'stir'; mix.t = 0; mix.out = false; mixAt.set(0, 0, 0); } else { endMix(); return; }
      if (mix.mode !== 'stir') continue; const lim = Math.max(0.03, mortar.radius - 0.056); for (let t = now, a = 0, look3 = 0, u = 0, v = 0; mix && now - t < 45 && mortar.mixed < 0.985;) { ptr.down = mix.t > 1.1; a = (now - t) * 5; if (now > look3) { look3 = now + 0.4; [u, v] = mortar.lumps(); } /* kruži, a najviše ondje gdje još ima grudica */ mixAt.lerp(a1.set(u * lim + Math.cos(a) * lim * 0.3, 0, v * lim + Math.sin(a) * lim * 0.3), 0.07); yield; } ptr.down = false; if (mix) mix.out = true;
    }
  }
  /** Što još fali u traci širokoj kao gleter: manje od 1 kad je tanko ili prazno, a više od 1 kad je previše. */
  const strip = (x: number) => { const { h, n: N, cell } = adhesive; let m = 0, s = 0, e = 0; for (let j = 0; j < N; j += 3) for (let i = 0; i < N; i += 3) { const wx = FIELD.x0 + i * cell, wz = FIELD.z0 + j * cell; if (Math.abs(wx - x) > BLADE / 2 || Math.abs(wx - TARGET[0]) > PIECE.hx || Math.abs(wz - TARGET[1]) > PIECE.hz) continue; m++; s += h[j * N + i]; if (h[j * N + i] < 0.0004) e++; } return m ? s / m / 0.0046 - e / m : 1; };
  function* spreading(): Generator<void> {
    angle = Math.max(angle, 74); /* strmiji gleter ostavi punije brazde */
    if (sponge === ragT) { layRag(() => {}); yield* wait(idle); } wiping = false; yield* post3(); const half = Math.max(0, PIECE.hx - BLADE / 2), lanes = half > 0.03 ? [-half, half] : [Math.max(0, BLADE / 2 - PIECE.hx)];
    let was4 = -1; for (let n = 0; n < 18 && phase === 'spread'; n++) {
      for (let q = inBed(); q.length && phase === 'spread'; q = inBed()) { startFish(q[0]); yield* wait(() => !fish || fish.stage === 'look' && fish.t > 0.5, 12); if (fish) { if ((fish.b.mud?.amount ?? 0) > 0.08) { fishWash(); yield* wait(() => !fish || fish.stage === 'look' && fish.t > 0.5, 20); } fishPut(); } yield* wait(idle); }
      coverage(); const S4 = lanes.map(q => strip(TARGET[0] + q)), low4 = Math.min(...S4), sum4 = S4.reduce((a, b) => a + b, 0), stuck4 = sum4 - was4 < 0.02 && !heaped; was4 = sum4; if (covered > 0.93 && !thin && !heaped && (low4 >= 0.9 || (stuck4 && low4 > 0.84) || n > 9)) break; /* potez koji ništa ne mijenja je zadnji */ if (load > 0.76 || (!heaped && (load < 0.03 || (stuck4 && load < 0.15)))) { if (load < 0.03 && (mortar.litres < 0.14 || mortar.mixed < 0.96)) { yield* mixing(); yield* post3(); } scoop(); yield* wait(() => scoopT < 0 && idle(), 14); yield* post3(); }
      const x = lanes.map(q => TARGET[0] + q).sort((a, b) => heaped ? strip(b) - strip(a) : strip(a) - strip(b))[0]; yield* pass([[x, TARGET[1] - PIECE.hz + 0.006], [x, TARGET[1] + PIECE.hz + 0.004]], 0.5);
    }
  }
  function* placing(): Generator<void> {
    park = true; off.set(0, 0, 0); yield* post3(); if (phase !== 'place') return; const step = isSquare() ? QUARTER : Math.PI; let to = Math.round((tile.rot + turnLeft) / step) * step; if (job.ask === 'turn' && isSquare() && ((Math.round((spun + to) / QUARTER) % 2) + 2) % 2 !== job.turnTo) to += QUARTER; turnLeft = to - tile.rot;
    const from = aimP.clone(), T = 0.5 + Math.hypot(TARGET[0] - from.x, TARGET[1] - from.z) / 0.16; for (let t = now; now - t < T;) { const k = jerk((now - t) / T); park = true; aimP.x = from.x + (TARGET[0] - from.x) * k; aimP.z = from.z + (TARGET[1] - from.z) * k; yield; }
    yield* wait(() => homed() && Math.abs(turnLeft) < 0.002 && hv.length() < 0.01, 3); yield* wait(() => false, 0.35); kneadOn = true; drop(); yield* wait(() => phase === 'bed' && laid, 5); yield* wait(() => false, 0.3);
  }
  /** Najviša ili najšuplja točka do koje se može čekićem: ne na libelu, klin ni čašu. */
  let kneadOn = false; const lastTap = new THREE.Vector2(9, 9);
  const highSpot = (): [number, number, number, number] | null => {
    const { hx, hz } = PIECE, c = Math.cos(tile.rot), s = Math.sin(tile.rot); let best: [number, number, number, number] | null = null, top = -9; for (const u of [0, -0.62, 0.62]) for (const v of [0, -0.62, 0.62]) {
      const lx = u * hx, lz = v * hz, x = tile.x + c * lx + s * lz, z = tile.z - s * lx + c * lz; if (clips.near(x, z, 0.036) || onLevel(x, z) || touching(x, z, 0.05) || Math.hypot(x - lastTap.x, z - lastTap.y) < 0.05 || clips.mine.some(q => !q.gone && Math.hypot(q.x - x, q.z - z) < 0.035)) continue;
      const e = tile.y + tile.ax * lx + tile.az * lz - TILE.bed + 0.0011 * (1 - adhesive.near(tile, lx, lz)) + (u || v ? 0 : 0.00004); if (e > top) { top = e; best = [x, z, lx, lz]; }
    } return best;
  };
  function* knock(): Generator<void> {
    const S = highSpot(); if (!S) return; const [x, z, lx, lz] = S, rim = clamp((Math.max(Math.abs(lx) - PIECE.hx, Math.abs(lz) - PIECE.hz) + 0.08) / 0.08, 0, 1), under = 0.35 * info.fill + 0.65 * adhesive.near(tile, lx, lz), m = measure(), rest3 = Math.max(Math.abs(m.lip), m.tilt * PIECE.hx * 2), power = clamp(Math.min((0.5 + 0.28 * under - 0.12 * rim) * 0.56, 0.16 + rest3 * 260), 0.12, 0.45); aimP.x = x; aimP.z = z;
    yield* wait(() => Math.hypot(hp.x - x, hp.z - z) < 0.012, 1.4); ptr.t0 = now; nudged = false; while (now - ptr.t0 < power * 0.9) { ptr.down = true; yield; } ptr.down = false; ui.power(0, 0, 0); strike(power, hp.x, hp.z); lastTap.set(x, z); yield* wait(() => false, 0.2 + 0.15 * Math.random());
  }
  /** Pločicu prvo utisne ruka: pritisne je i prošvrlja poprijeko na brazde dok ljepilo ne sjedne. Čekić poslije samo poravna. */
  function* knead(): Generator<void> {
    const soft = 1 - 0.75 * clamp((age - 240) / 120, 0, 1); if (riding || tileBroken || clips.tight.length || soft < 0.5 || tile.y < TILE.bed + 0.0007) { kneadOn = false; return; }
    kneadOn = true; yield* wait(() => tool === sucker, 1); yield* wait(() => false, 0.25); const { x, z, rot, ax, az } = tile, rx = (Math.random() - 0.5) * 0.0024, rz = (Math.random() - 0.5) * 0.0024, down = TILE.bed + 0.0004 + 0.0003 * Math.random(); let sq = 0, grunted = false;
    for (let t0 = now, was = now; now - t0 < 6 && phase === 'bed' && !tileBroken; was = now) {
      yield; const t3 = now - t0, dt = now - was, k = jerk(t3 / 1.1), ph = t3 * Math.PI * 2 * 0.85, end = clamp((tile.y - down) / 0.0004, 0, 1), swing4 = 0.0021 * jerk(t3 / 0.5) * end; aimP.x = tile.x; aimP.z = tile.z;
      tile.x = x + (TARGET[0] - x) * k + swing4 * Math.sin(ph); tile.z = z + (TARGET[1] - z) * k + swing4 * 0.3 * Math.sin(ph * 0.5); tile.rot = rot * (1 - k); tile.ax = ax + (rx - ax) * jerk(t3 / 2.4); tile.az = az + (rz - az) * jerk(t3 / 2.4);
      tile.y = Math.max(down, 0.0011 + Math.abs(tile.ax) * PIECE.hx + Math.abs(tile.az) * PIECE.hz, tile.y - dt * (0.0004 + 0.0016 * Math.abs(Math.cos(ph))) * soft); tire = Math.min(1, tire + dt * 0.02); sound.scrape(0.22 * Math.abs(Math.cos(ph)) * end, 0.9, 2); if (!grunted && t3 > 0.7) { grunted = true; sound.grunt(0.3); }
      if (now - sq > 0.12) { sq = now; adhesive.squeeze(tile); info = adhesive.info(tile); } if (t3 > 1.6 && tile.y <= down + 0.00002) break;
    }
    sound.scrape(0, 0, 2); adhesive.squeeze(tile); info = adhesive.info(tile); yield* wait(() => false, 0.25); kneadOn = false; yield* wait(() => tool === hammer, 1); yield* wait(() => false, 0.35);
  }
  /** Pločica koja je sjela malo ukrivo gurne se rukom na mjesto, dok je ljepilo mekano. */
  function* nudge(): Generator<void> {
    if (clips.loosen()) sound.plastic(0.35); yield* wait(() => false, 0.2); const { x, z, rot } = tile, X = TARGET[0], Z = TARGET[1], dx = X - x, dz = Z - z, L = Math.hypot(dx, dz) || 1, T = 0.7 + L * 90; aimP.x = x - dx / L * PIECE.hx * 0.55; aimP.z = z - dz / L * PIECE.hz * 0.55; const ax = aimP.x, az = aimP.z; yield* wait(() => Math.hypot(hp.x - ax, hp.z - az) < 0.015, 1.5);
    for (let t = now; now - t < T;) { const k = jerk((now - t) / T); ptr.down = nudged = true; tile.x = x + dx * k; tile.z = z + dz * k; tile.rot = rot * (1 - k); aimP.x = ax + dx * k; aimP.z = az + dz * k; yield; } ptr.down = nudged = false; adhesive.squeeze(tile); info = adhesive.info(tile);
  }
  /** Štef briše dugim potezima, red po red, i spužvu ispere najviše dvaput. */
  function* wipeUp(): Generator<void> {
    wiping = true; if (adhesive.mess() > 1 && [...tubs(), { ...PROPS.stack, r: 0.21 }, { ...PROPS.bag, r: 0.2 }].some(o => adhesive.messAt(o.x, o.z, o.r + 0.13) > 2)) { yield* wait(idle); cut(() => { const f = free('work'); clearSpot((x, z, r) => adhesive.messAt(x, z, r + 0.13) > 2 || Math.hypot(x - f.x, z - f.z) < r + 0.24); }); yield* wait(() => !veil, 2); }
    yield* post3(); const skip4: Box4[] = []; let rinses = 0;
    for (let n = 0; n < 12 && (phase === 'spread' || phase === 'bed'); n++) {
      const was = adhesive.mess(), thick = adhesive.messVolume(); if (was < 1) break; if (grout.dirt > 0.7 && rinses < 2) { rinses++; rinse(); yield* wait(idle); } const S = adhesive.sweeps(5, skip4); if (!S.length) break;
      yield* sweep(S, 1.1, skip4); if (was - adhesive.mess() < was * 0.08 && thick - adhesive.messVolume() < thick * 0.08) /* ni tanje ni manje: ovamo spužva ne dopire */ for (const [a, c, b, e] of S) { const w = a === b ? 0.06 : 0, d = a === b ? 0 : 0.04; skip4.push([a - w, c - d, b + w, e + d]); }
    }
    wiping = false;
  }
  /** Primakni tijelo da ruka dosegne cilj: bočno i naprijed-natrag, brzinom kojom se čovjek pomiče na koljenima. */
  const shuf = new THREE.Vector2(), shuffle = (dt: number) => {
    const ax = aimP.x - body.x - 0.1, az = body.z - aimP.z, mx3 = Math.sign(ax) * Math.max(0, Math.abs(ax) - 0.2), mz3 = az > 0.62 ? 0.62 - az : az < 0.42 ? 0.42 - az : 0, k = 1 - Math.exp(-dt * 6);
    shuf.x += (clamp(mx3 * 5, -0.75, 0.75) - shuf.x) * k; shuf.y += (clamp(mz3 * 5, -0.75, 0.75) - shuf.y) * k; body.x += shuf.x * dt; body.z += shuf.y * dt; bob += shuf.length() * dt; stayOut();
  };
  /** Potezi spužvom naizmjence lijevo i desno. Gdje ruka zapne o radio ili kantu, digne se i ide dalje. */
  type Box4 = [number, number, number, number];
  function* sweep(S: Box4[], v: number, skip4: Box4[]): Generator<void> {
    ptr.down = false; shuf.set(0, 0);
    for (const rest4 = [...S]; rest4.length;) {
      const far4 = ([a, c, b, e]: Box4) => Math.min(Math.hypot(aimP.x - a, aimP.z - c), Math.hypot(aimP.x - b, aimP.z - e)), S4 = rest4.splice(rest4.reduce((m, q, i) => far4(q) < far4(rest4[m]) ? i : m, 0), 1)[0]; /* uvijek najbliži, bez šetnje */
      const up = S4[0] === S4[2], edge = (a: number, b: number, half: number): [number, number] => { const mid = (a + b) / 2; return [Math.min(a + half, mid - 0.04), Math.max(b - half, mid + 0.04)]; }, [x0, x1] = up ? [S4[0], S4[2]] : edge(S4[0], S4[2], 0.05), [z0, z1] = up ? edge(S4[1], S4[3], 0.03) : [S4[1], S4[3]];
      const P = ([[x0, z0], [x1, z1]] as const).map(([x, z]) => [clamp(x, 0.1, 2.3), Math.max(z, 0.06)]); if (Math.hypot(aimP.x - P[0][0], aimP.z - P[0][1]) > Math.hypot(aimP.x - P[1][0], aimP.z - P[1][1])) P.reverse(); const [[from, zz], [to, ze]] = P;
      if (ptr.down && Math.hypot(aimP.x - from, aimP.z - zz) > 0.16) ptr.down = false;
      if (!ptr.down) { aimP.x = from; aimP.z = zz; for (let was = now, t0 = now; now - t0 < 1.6 && Math.hypot(hp.x - from, hp.z - zz) > 0.05;) { yield; shuffle(now - was); was = now; } ptr.t0 = now; ptr.moved = 0; const t1 = now; do { ptr.down = true; yield; } while (!stroked && now - t1 < 0.6); /* prvo sjedne, pa tek onda vuče */ }
      let still = 0; for (const [c, d] of [[from, zz], [to, ze]]) for (let was = now, x9 = hp.x, z9 = hp.z; still < 0.3;) {
        ptr.down = true; yield; const dt = now - was; was = now; shuffle(dt); const dx = c - aimP.x, dz = d - aimP.z, L = Math.hypot(dx, dz), lag = Math.hypot(hp.x - aimP.x, hp.z - aimP.z); if (L < 0.004 && lag < 0.04) break;
        still = Math.hypot(hp.x - x9, hp.z - z9) < dt * 0.05 && lag > 0.04 ? still + dt : 0; x9 = hp.x; z9 = hp.z; if (lag > 0.16 || L < 1e-5) continue; const k = Math.min(1, dt * v / L); aimP.x += dx * k; aimP.z += dz * k;
      }
      if (still >= 0.3) { ptr.down = false; const q = 0.05; skip4.push(up ? ze > hp.z ? [from - 0.06, hp.z + q, from + 0.06, 9] : [from - 0.06, 0, from + 0.06, hp.z - q] : to > hp.x ? [hp.x + q, zz - 0.04, 9, zz + 0.04] : [0, zz - 0.04, hp.x - q, zz + 0.04]); }
    }
    ptr.down = false;
  }
  type Stage = 'cut' | 'glue' | 'clean' | 'lay' | 'press' | 'grout' | 'wash';
  /** Faza koja je već odrađena ne nudi se opet ako se od tada ništa nije promijenilo. */
  const tried = { i: -1, glue: -1, clean: -1, press: -1 };
  /** Na kojoj je fazi pločica: rezanje, ljepilo, čišćenje, polaganje pa poravnavanje. */
  const stageNow = (): Stage | null => {
    if (tried.i !== PIECE.i) Object.assign(tried, { i: PIECE.i, glue: -1, clean: -1, press: -1 }); const mess = messNow(), dirty = mess > (wiping ? 1 : 8) && (tried.clean < 0 || mess > tried.clean + 2);
    if (phase === 'grout') { const s = grout.stats(); return s.mean > 0.94 && s.min > 0.78 && s.film < 0.04 ? null : 'grout'; } if (phase === 'wash') return grout.stats().haze < 0.02 ? null : 'wash';
    if (phase === 'place') return 'lay'; if (phase === 'spread') { if (wiping) return dirty ? 'clean' : null; if (needCut()) return 'cut'; if (inBed().length || !(covered > 0.9 && !thin && !heaped) && !(tried.glue >= 0 && covered > 0.7 && covered > tried.glue - 0.02)) return 'glue'; return dirty ? 'clean' : 'lay'; }
    if (phase !== 'bed' || !laid || tileBroken) return null; if (wiping) return dirty ? 'clean' : null; const G = LIMITS[job.mode], flat3 = !riding && holds(0) && holds(1) && !clips.left.length && info.fill >= G.fill && Math.abs(measure().lip) <= G.lip;
    if (!flat3 && !(tried.press >= 0 && !riding && Math.abs(tile.y - tried.press) < 1e-5)) return 'press'; return dirty ? 'clean' : null;
  };
  /** Redom potezi koji najviše riješe, najdulje `max` sekundi. Vraća je li sve gotovo. */
  function* strokes(kind: 'fill' | 'film' | 'haze', max: number, v: number, tend: () => Generator<void>): Generator<void, boolean> {
    const w = Grout.weights(), till = now + max; while (now < till) {
      yield* tend(); const S = grout.plan(grout.lack(kind), w, hp.x, hp.z, kind === 'haze'); if (!S) return true; const left5 = () => { const D = grout.lack(kind); return S.cells.reduce((a, c) => a + D[c], 0); }, was = left5();
      yield* sweep([S.line], v, []); const k = left5() > was * 0.8 ? 0.25 : 0.9; for (const c of S.cells) w[c] *= k;
    } return false;
  }
  /** Štef utisne masu pa skine višak. Nakon pola minute kadar preskoči na gotovo, da se ne gleda svaka fuga. */
  function* grouting(): Generator<void> {
    const say = (s: string) => { if (help) help.say = s; }, G = gAngle, scoop3 = function* (): Generator<void> { if (pot.l < 0.05) pot.fill(1.4); dip(); yield* wait(idle); };
    say('help.grout'); gAngle = 35; let all = yield* strokes('fill', 17, 0.6, function* () { if (grout.load < 0.02) yield* scoop3(); });
    say('help.skim'); gAngle = 78; all = (yield* strokes('film', 9, 0.7, function* () { if (grout.load > 0.15) yield* scoop3(); })) && all; gAngle = G; const s = grout.stats(true); if (!all || s.mean < 0.95 || s.min < 0.78 || s.film > 0.03) { cut(() => { grout.complete(); grout.load = 0; }); yield* wait(() => !veil, 3); }
  }
  /** Masa povuče za dvadesetak sekundi; kome se ne čeka, kadar preskoči, a sat to zbroji. */
  const skipSet = () => { if (grout.set < 0.37) cut(() => { const d = 0.37 - grout.set; grout.set = 0.37; job.clock += d * 70; }); };
  function* washing(): Generator<void> {
    const say = (s: string) => { if (help) help.say = s; }; if (sponge === ragT) { layRag(() => {}); yield* wait(idle); } say('help.set'); if (grout.set < 0.37) { skipSet(); yield* wait(() => !veil, 3); }
    say('help.wash'); let n = 0; const all = yield* strokes('haze', 15, 0.9, function* () { if (grout.dirt > 0.7 && n < 1) { n++; rinse(); yield* wait(idle); } }); if (!all || grout.stats(true).haze > 0.02) { cut(() => grout.polish()); yield* wait(() => !veil, 3); }
  }
  function* stageRun(one: Stage): Generator<void> {
    const say = (s: string) => { if (help) help.say = s; }; yield* wait(idle); if (one === 'grout') { yield* grouting(); return; } if (one === 'wash') { yield* washing(); return; }
    if (one === 'clean') { say('help.wipe'); yield* wipeUp(); tried.clean = adhesive.mess(); return; } if (wiping) { if (sponge === ragT) { layRag(() => {}); yield* wait(idle); } wiping = false; }
    if (one === 'cut') { say('help.cut'); startSaw(false); yield* wait(() => !!saw, 3); yield* wait(() => !saw && idle(), 45); return; }
    if (one === 'glue') { say('help.spread'); yield* spreading(); coverage(); tried.glue = covered; return; }
    if (one === 'press') { yield* finishing(true); tried.press = tile.y; return; }
    if (phase === 'spread') { say('help.take'); takeTile(); yield* wait(() => (phase as Phase) === 'place' && idle(), 14); } if (phase === 'place') { say('help.place'); yield* placing(); }
  }
  function* finishing(part = false): Generator<void> {
    const say = (s: string) => { if (help) help.say = s; }, G = LIMITS[job.mode]; let lifts = 0;
    for (let turn3 = 0; turn3 < 12; turn3++) {
      yield* wait(idle); if (phase === 'spread' && needCut()) { say('help.cut'); startSaw(false); yield* wait(() => !!saw, 3); yield* wait(() => !saw && idle(), 45); continue; }
      if (phase === 'spread') { say('help.spread'); yield* spreading(); if (phase !== 'spread') continue; say('help.take'); yield* wait(idle); takeTile(); yield* wait(() => (phase as Phase) === 'place' && idle(), 14); continue; }
      if (phase === 'place') { say('help.place'); yield* placing(); continue; } if (phase !== 'bed' || tileBroken) return; if (wiping) { if (sponge === ragT) { layRag(() => {}); yield* wait(idle); } wiping = false; }
      levelAxis = 0; info = adhesive.info(tile); let m = measure(); const again = riding || Math.hypot(tile.x - TARGET[0], tile.z - TARGET[1]) > 0.012 || Math.abs(tile.rot) > 0.05 || (info.fill < G.fill && tile.y < TILE.bed - 0.0003) || m.lip < -0.0012; if (again && lifts < 2) { lifts++; kneadOn = false; say('help.lift'); yield* post3(); startLift(); yield* wait(idle); continue; }
      say('help.press'); yield* post3(); yield* knead(); m = measure(); say('help.tap'); lastTap.set(9, 9); if (m.joint > G.joint * 0.6) { yield* nudge(); m = measure(); }
      for (let n = 0; n < 30 && !tileBroken; n++) { m = measure(); if (n >= 3 && info.fill >= G.fill5 + 0.005 && Math.max(...clips.left.map(c => Math.abs(clips.gap(c, tile))), Math.abs(m.lip) * 0.8) < pullMax() * 0.6 || m.lip < -0.0003) break; yield* knock(); }
      if (tileBroken) return; if (clips.left.length) { startNip(clips.left, true); yield* wait(idle, 20); yield* post3(); }
      for (let n = 0, was = -9; n < 30 && !tileBroken; n++) { m = measure(); if (n >= 3 && info.fill >= G.fill + 0.01 && Math.abs(m.lip) < G.lip * 0.7 && m.tilt < G.tilt * 0.7) break; /* dobro je, ne lupa dalje */ if (n % 4 === 3) { const good = info.fill - (Math.abs(m.lip) + m.tilt) * 200; if (good - was < 0.003) break; was = good; } if (info.fill >= G.fill5 + 0.005 && Math.abs(m.lip) < G.lip5 * 0.8 && m.tilt < G.tilt5 * 0.7 || m.lip < -G.lip5 * 0.8) break; yield* knock(); }
      if (tileBroken) return; if (!part && adhesive.mess() > 1) { say('help.wipe'); yield* wipeUp(); }
      say('help.level'); if (levelBroken || levelGone) newLevel(); for (const a of [1, 2]) { yield* post3(); setLevel(a); yield* wait(() => false, 1.9); } setLevel(0); return;
    }
  }
  const canHelp = () => !job.week && (phase === 'grout' || phase === 'wash' || phase === 'spread' || phase === 'place' || (phase === 'bed' && laid)) && !tileBroken && !busy() && !rag.burning && !veil && (phase !== 'place' || dropT < 0);
  const startHelp = (one?: Stage) => { if (help || !canHelp()) return; const first = !job.helped; sound.click(); keys.clear(); eyeOn = breakMenu = helpMenu = false; spinDir = wrDir = 0; pend = pendT = null; pendF = pendH = null; blow = null; note.till = 0; job.helped = true; mark1('help'); help = { run: one ? stageRun(one) : finishing(), one, say: 'help.tap', wy, handOn, angle, g: gAngle }; ptr.id = -9; ptr.down = nudged = false; if (first || !one) tell('sms.help'); save(); };
  const stopHelp = (done = false) => { if (!help) return; const { one } = help; ({ wy, handOn, angle } = help); gAngle = help.g; help = null; kneadOn = false; ptr.id = -1; ptr.down = nudged = false; ui.power(0, 0, 0); ui.only = null; if (!busy()) { wiping = false; ui.showSlider(!levelAxis); } if (phase === 'place') { park = true; off.set(0, 0, 0); } messAt = 0; coverage(); const more = done && one && !tileBroken ? stageNow() : null; note = { text: more ? `phase.${more}Next` : done ? tileBroken ? 'crack' : one === 'grout' ? 'hint.gdone' : one === 'wash' ? 'help.washDone' : lastOne() ? 'help.doneLast' : 'help.done' : 'help.stop', till: now + (done ? 14 : 6), v: { b: t('btn.investor').split('\n').pop()!, f: t('btn.help1').split('\n')[0] } }; save(); };
  /** Jedan korak pomoći; dok igrač gleda oko sebe ili je otvoren prozor, ruka čeka. */
  const helpStep = () => { if (!help) return; if (!working() || looking || veil) { ptr.down = false; ui.power(0, 0, 0); return; } handOn = phase !== 'grout'; wy = body.yaw; if (help.run.next().done) stopHelp(true); };
  const helpBtn: Btn = { label: '', run: () => stopHelp() };

  // ---- mobitel: drugi klijenti zovu, a majstor se izvlači ----
  let call: { stage: 'ring' | 'talk' | 'end'; till: number; beep: number; from: string; ask: string } | null = null, callAt = Infinity, noes = 0;
  const callIn = (k = 1) => { callAt = noes > 1 ? Infinity : now + k * (Math.min(innerWidth, innerHeight) < 560 ? 330 + 150 * Math.random() : 270 + 130 * Math.random()); };
  /** Novi ili nastavljeni posao: prvi poziv stigne tek nakon nekoliko minuta. */
  const phoneOn = () => { hangUp(); noes = 0; callAt = now + 150 + 60 * Math.random(); };
  const hangUp = () => { if (!call) return; call = null; sound.hush = false; ui.call(null); smsAt = Math.max(smsAt, now + 45); callIn(); };
  const refuse = () => { noes++; sound.click(); hangUp(); if (noes > 1) note = { text: 'call.mute', till: now + 6 }; };
  const answer = () => { if (!call) return; const C = call, it = job.mode === 'it', say = inbox.three('call.say', it ? 'call.sayIt' : undefined); noes = 0; C.stage = 'talk'; C.till = now + 30; sound.hush = true; sound.click(); sound.mumble(C.ask);
    ui.call({ from: C.from, text: C.ask, btns: say.map(q => { const [mine, ...back] = q.split('|'); return { label: mine, run: () => { if (call !== C || C.stage !== 'talk') return; const r = back[Math.floor(Math.random() * back.length)]; C.stage = 'end'; C.till = now + 2.6 + r.length * 0.06; sound.click(); sound.mumble(r); ui.call({ from: C.from, text: r, btns: [] }); } }; }) }); };
  const ringUp = () => { const [who, ask] = inbox.next('call.ask', job.mode === 'it' ? 'call.askIt' : undefined).split('|'); call = { stage: 'ring', till: now + 11, beep: 0, from: t(`call.n.${who as 'lady'}`), ask };
    ui.call({ from: call.from, text: t('call.ring'), ring: true, btns: [{ label: t('call.take'), run: answer, main: true }, { label: t('call.no'), run: refuse }] }); };
  /** Zvoni samo kad majstor ništa ne nosi i nije usred poteza; dok je otvoren prozor, poziv čeka. */
  const callStep = (w: boolean, dt: number) => {
    if (call) { if (!w) { if (isShot(phase)) hangUp(); else { call.till += dt; call.beep += dt; } return; }
      if (call.stage === 'ring' && now > call.beep && now < call.till - 1) { call.beep = now + 2.7; sound.ring(); buzz(300); }
      if (now > call.till) { if (call.stage === 'talk') { call.stage = 'end'; call.till = now + 3; ui.call({ from: call.from, text: t('call.bye'), btns: [] }); } else { if (call.stage === 'ring') noes++; hangUp(); } } return; }
    if (w && now > callAt && !busy() && !help && !ptr.down && !carry && !tileBroken && !rag.burning && phase !== 'place') ringUp();
  };

  /** Ugađanje alata u ruci: zglob i kut gletera, okret pločice. Kod fugiranja je otvoreno, jer se kut ondje stalno mijenja. */
  const tune: Partial<Record<Phase, boolean>> = { spread: !!settings.tune, grout: true }; let helpMenu = false, kit: Kit[] = [], toLevel = false, menuAt: Phase = phase;
  const tuned = () => !!tune[phase], tuneIt = () => { tune[phase] = !tuned(); sound.click(); if (phase === 'spread') { settings.tune = tuned(); void write('settings', settings); } };
  const hud = () => { kit = []; toLevel = false; if (menuAt !== phase) { menuAt = phase; helpMenu = ui.full = false; } ui.shut = !saw && !tuned(); hudRows(); ui.setKit(help ? [] : kit); };
  /** Red alata za korak koji je na redu. Dodir na alat koji je već u ruci otvara njegovo ugađanje. */
  const toolRow = (swap: () => void, mess: number): Kit[] => {
    const rag4 = sponge === ragT, T = bar.things.krpa, washing = phase === 'wash', clean = mess < 1, out: Kit[] = [], pickUp = (f: (closed: boolean) => void) => () => { if (busy()) return; const was = breakMenu || helpMenu; breakMenu = helpMenu = false; f(was); };
    const own = (label: string): Kit => { const on = !wiping; return { label, on: on && !breakMenu, tune: on && !levelAxis ? tuned() : undefined, main: wiping && clean && phase === 'spread', run: pickUp(was => { if (wiping) swap(); else if (!levelAxis && !was /* dodir je samo zatvorio izbornik */) tuneIt(); }) }; };
    if (phase === 'spread' || phase === 'grout') out.push(own(wiping ? t('kit.trowel') : `${t('kit.trowel')} ${Math.round(phase === 'grout' ? gAngle : angle)}°` /* kut se vidi i kad je klizač sklonjen */)); else if (phase === 'bed') out.push(own(t('kit.hammer'))); else if (phase === 'knock') out.push({ label: t('kit.hammer'), on: !breakMenu, run: pickUp(() => {}) });
    if (phase === 'spread' || phase === 'bed' || washing) {
      out.push({ label: t('kit.sponge'), on: (wiping || washing) && !rag4 && !breakMenu, main: !wiping && !washing && mess > 25 && !(phase === 'bed' && first4), run: pickUp(() => { if (rag4) layRag(() => {}); else if (!wiping && !washing) { if (levelAxis) setLevel(0); swap(); } }) });
      if (!T.gone && !rag.burning || rag4) out.push({ label: t('kit.rag'), on: rag4 && !breakMenu, run: pickUp(() => { if (rag4) return; if (levelAxis) setLevel(0); takeRag(); }) });
    }
    if (phase === 'bed') out.push({ label: t(levelBroken ? 'btn.newLevel' : 'kit.level').split('\n').pop()!, on: !!levelAxis, main: toLevel && !wiping, run: pickUp(() => { const put = () => { if (levelBroken) { newLevel(); setLevel(0); } else setLevel(levelAxis ? 0 : 1); }; if (!wiping) put(); else if (rag4) layRag(() => { wiping = false; put(); }); else { wiping = false; put(); } }) });
    out.push({ label: t('kit.break'), on: breakMenu, run: () => { if (busy()) return; helpMenu = false; breakMenu = !breakMenu; sound.click(); } }); return out;
  };
  const hudRows = () => {
    ui.only = help ? [Object.assign(helpBtn, { label: t('btn.helpStop') })] : null;
    ui.wrist(help || phase === 'grout' && !handOn && (touch || ptr.touch) ? null : canWrist() ? { v: Math.round(wrNow() / REST), hand: handOn, knob: touch || ptr.touch } : phase === 'place' && dropT < 0 && working() && (touch || ptr.touch) ? { v: Math.round(shownRot() * 10) / 10, hand: true, knob: true, tile: true } : null); ui.level(null);
    if (!mix && !gem) ui.mixer(null);
    if (saw) { sawHud(); return; }
    if (haul) { ui.hint = t('hint.haul'); ui.setButtons([]); return; }
    if (mix) {
      const m = mix, ok = mortar.mixed >= 0.96, raw = mortar.mixed < 0.96; ui.showSlider(false); ui.setGauges([[t('g.water'), `${num(mortar.w, 2)} l`], [t('g.powder'), `${num(mortar.p, 2)} kg`], [t('g.mixed'), `${num(mortar.mixed * 100, 0)} %`, mortar.mixed]]);
      const S = mixNeed(), pouring = m.mode === 'water' || m.mode === 'powder', full = mortar.litres > FULL - 0.4, step = m.mode === 'idle' ? S.step : null, amt = step ? ui.mixAt : 0;
      const wet = step === 'water', Z = S.zone, by = Z ? wet ? 0.01 : 0.1 : wet ? 0.05 : 0.1, room3 = wet ? clamp(1.6 - mortar.w, 0, 1.6) : clamp(6.2 - mortar.p, 0, 6), top3 = Math.max(by * 2, Math.min(room3, Z ? Math.max(Z[1] * 1.55, by * 6) : wet ? 1.6 : 6)), at3 = pouring ? m.mode : m.mode === 'stir' ? 'stir' : S.step ?? (ok ? 'done' : 'stir');
      ui.mixer({ steps: [t('g.water'), t('g.powder'), t('g.stir')], at: ['water', 'powder', 'stir', 'done'].indexOf(at3), pick: step ? { name: t(wet ? 'g.water' : 'g.powder'), unit: wet ? 'l' : 'kg', d: wet ? 2 : 1, step: by, max: top3, start: Z ? top3 * 0.35 : Math.min(wet ? 0.5 : 1, top3), zone: Z } : null });
      ui.hint = m.mode === 'water' ? t('mix.water') : m.mode === 'powder' ? t('mix.powder') : m.mode === 'stir' ? t(ok ? mortar.runny > 0.05 ? 'mix.runny' : mortar.dry > 0.05 ? 'mix.dry' : 'mix.good' : 'mix.stir')
        : step === 'water' ? S.need ? t('mix.addWater', { v: num(S.need, 2) }) : t(mortar.p > 0.05 && mortar.dry > 0.05 ? 'mix.dry' : 'mix.first') : step === 'powder' ? S.need ? t(mortar.p > 0.05 ? 'mix.addPowder' : 'mix.then', { w: num(mortar.w, 2), p: num(S.need, 1) }) : t(mortar.p > 0.05 && mortar.runny > 0.05 ? 'mix.runny' : 'mix.thenRaw') : raw ? t('mix.ready', { b: t('btn.stir') }) : t('mix.good');
      const more: Btn[] = full ? [] : [...(step !== 'water' ? [{ label: t('btn.moreWater'), run: () => { m.want = 'water' as const; } }] : []), ...(step !== 'powder' && mortar.w > 0.02 ? [{ label: t('btn.morePowder'), run: () => { m.want = 'powder' as const; } }] : [])];
      ui.setButtons(m.mode === 'stir' ? [ok && S.step === null ? { label: t('btn.mixDone'), run: () => { m.out = m.leave = true; }, main: true } : { label: t('btn.stirOut'), run: () => { m.out = true; }, main: ok }] : m.mode !== 'idle' ? [] : step
        ? [{ label: t(step === 'water' ? 'mix.doWater' : 'mix.doPowder', { v: num(amt, step === 'water' ? 2 : 1) }), run: () => ui.onMix(step, ui.mixAt), main: true }, ...more, ...(m.want ? [{ label: t('btn.cancel'), run: () => { m.want = undefined; } }] : [{ label: t('btn.back'), run: endMix }])]
        : raw ? [{ label: t('btn.stir'), run: () => { m.mode = 'stir'; m.t = 0; m.out = false; mixAt.set(0, 0, 0); }, main: true }, ...more, { label: t('btn.back'), run: endMix }] : [{ label: t('btn.mixDone'), run: endMix, main: true }, ...more]); return;
    }
    if (pick) { const P = pick; ui.showSlider(false); ui.hint = t(P.auto ? 'pick.auto' : P.cur ? 'pick.carry' : 'pick.hint', { n: P.parts.length }); ui.setGauges([[t('g.shards'), `${P.total - P.parts.length} / ${P.total}`, 1 - P.parts.length / P.total]]); ui.setButtons([{ label: t(P.auto ? 'btn.pickOne' : 'btn.pickAll'), run: () => { P.auto = !P.auto; if (!P.auto) P.queue.length = 0; }, main: !P.auto }, { label: t('btn.quit'), run: askLeave }]); return; }
    if (gem) {
      const M = gem, idle = M.mode === 'idle', S = idle ? gemNeed() : null, dl = (l: number) => `${num(l * 10, 1)} dl`, room3 = Math.floor((FULL_GLASS - bar.total) * 100 + 1e-6) / 10, wine = S === 'wine', has = bar.total > 0.004, s = bar.share, assist = settings.assist && S && (wine ? bar.m : bar.w) > 0.004, need = (wine ? bar.m - bar.w : bar.w - bar.m) * 10, zone: [number, number] | null = assist && need > 0.15 ? [need * 0.75, need * 1.25] : null, top3 = Math.max(0.2, Math.min(room3, 2, (wine ? bar.wine.litres : bar.soda.litres) * 10));
      ui.showSlider(false); ui.setGauges([[t('g.wine'), dl(bar.w)], [t('g.soda'), dl(bar.m)], ...(has ? [[t('g.share'), `${num(s * 100, 0)} %`, s] as [string, string, number]] : []), ...(promil > 0.02 ? [drops()] : [])]);
      ui.mixer({ steps: [t('g.wine'), t('g.soda'), t('gem.step3')], at: M.mode === 'wine' ? 0 : M.mode === 'water' ? 1 : M.mode === 'sip' ? 2 : wine ? 0 : S ? 1 : 2, pick: S ? { name: t(wine ? 'g.wine' : 'g.soda'), unit: 'dl', d: 1, step: 0.1, max: top3, start: zone ? Math.min(1, top3) * 0.3 : Math.min(1, top3), zone } : null });
      const taste = s > 0.97 ? 'gem.pure' : s > 0.62 ? 'gem.strong' : s > 0.42 ? 'gem.half' : s > 0.03 ? 'gem.light' : 'gem.soda';
      ui.hint = M.mode === 'wine' ? t('gem.pourWine') : M.mode === 'water' ? t('gem.pourSoda') : M.mode === 'sip' ? t('gem.sip') : note.till > now ? t(note.text as 'bar.new') : M.want ? t('gem.more') : S === 'wine' ? t(has ? 'gem.more' : 'gem.first') : S ? t(bar.w > 0.004 ? 'gem.then' : 'gem.noWine') : has ? t(taste, { p: num(s * 100, 0) }) : t('gem.dry');
      const go3: Btn[] = has ? [{ label: t(s > 0.03 && s < 0.97 ? 'gem.drink' : 'gem.drink1'), run: () => gemGo('sip'), main: !S }] : [], more: Btn[] = (['wine', 'water'] as Pour[]).filter(k => k !== S && canPour(k) && has).map(k => ({ label: t(k === 'wine' ? 'gem.addWine' : 'gem.addSoda'), run: () => { M.want = k; } }));
      ui.setButtons(M.mode === 'sip' ? M.beat < 3 && !M.stop ? [{ label: t('gem.enough'), run: () => { M.stop = true; } }] : [] : !idle ? [] : [...(S ? [{ label: t(wine ? 'gem.doWine' : 'gem.doSoda', { v: num(ui.mixAt, 1) }), run: () => gemGo(S, ui.mixAt / 10), main: true }] : []), ...go3, ...more, { label: t('btn.back'), run: endGem, main: !S && !has }]); return;
    }
    if (eat) {
      const M = eat, idle = M.mode === 'idle', pod = food.filling === PODRIGUSA, left3 = BITES - food.bites, name = t(pod ? 'food.podri' : 'food.pariz'); ui.showSlider(false); ui.setGauges([[name, food.eaten ? t('food.gone') : `${left3} / ${BITES}`, left3 / BITES], [t('g.beer'), `${num(bar.beer.litres * 10, 1)} dl`, bar.beer.litres / BEER], ...(promil > 0.02 ? [drops()] : [])]);
      ui.hint = M.mode === 'slice' ? t('food.slice') : M.mode === 'bite' ? t(M.beat === 2 && M.ate % 4 === 2 ? 'food.put' : M.beat === 2 ? pod ? 'food.chewPodri' : 'food.chewPariz' : 'food.bite') : M.mode === 'beer' ? t(waits(M) ? 'food.howMuch' : bar.opened ? 'food.sip' : 'food.open') : t(food.eaten ? 'food.done' : food.squash > 0.2 ? 'food.flat' : food.bites ? 'food.more' : pod ? 'food.askPodri' : 'food.askPariz');
      if (M.mode === 'beer') {
        const L = bar.beer.litres; ui.setButtons(waits(M) ? [{ label: t('food.sipOne'), run: () => drinkTo(L - 0.05), main: true }, ...(L > BEER / 2 + 0.01 ? [{ label: t('food.half'), run: () => drinkTo(BEER / 2) }] : []), { label: t('food.all'), run: () => drinkTo(0) }, { label: t('food.stopBeer'), run: () => { M.stop = true; } }] : M.beat > 1 && M.beat < 4 && thirsty(M) && !M.stop ? [{ label: t('food.enough'), run: () => { M.to = bar.beer.litres; } }] : []); return;
      }
      if (!idle) { ui.setButtons(M.stop || M.mode === 'slice' || M.beat > 2 || left3 < 1 ? [] : [{ label: t('food.stop'), run: () => { M.stop = true; } }]); return; }
      ui.setButtons([...(M.snack && bar.slices.left ? [{ label: t('food.sliceMore'), run: () => eatGo('slice') }] : []), food.eaten ? { label: t('food.again'), run: () => cut(() => food.freshLoaf()), main: false } : { label: t(food.bites ? 'food.biteMore' : pod ? 'food.bitePodri' : 'food.bitePariz'), run: () => eatGo('bite'), main: true }, ...(food.bites || M.snack ? [] : [{ label: t(pod ? 'food.toPariz' : 'food.toPodri'), run: () => cut(() => food.freshLoaf(pod ? PARIZER : PODRIGUSA)) }]),
        noBeer() ? { label: t('food.beerNew'), run: () => cut(() => { bar.freshBeer(); placeThings(); }) } : { label: t(bar.opened ? 'food.beerMore' : 'food.beer'), run: () => eatGo('beer') }, { label: t('btn.back'), run: endEat, main: food.eaten }]); return;
    }
    if (nip) { ui.showSlider(false); ui.hint = t(nip.wedge ? 'clip.wedge' : 'clip.set'); ui.setButtons([]); return; }
    if (dump) { ui.showSlider(false); ui.hint = t('skip.go'); ui.setButtons(dump.stop ? [] : [{ label: t('btn.skipStop'), run: () => { if (dump) dump.stop = true; } }]); return; }
    if (fish) { const F = fish, dirty = (F.b.mud?.amount ?? 0) > 0.08; ui.showSlider(false); ui.hint = t(F.stage === 'go' ? 'fish.go' : F.stage === 'pull' ? F.stuck ? 'fish.pull' : 'fish.go' : F.stage === 'wash' ? 'fish.wash' : F.stage === 'look' && dirty ? 'fish.dirty' : 'fish.put'); ui.setButtons(F.stage === 'look' && dirty ? [{ label: t('btn.fishWash'), run: fishWash, main: true }, { label: t('btn.fishPut'), run: () => fishPut() }] : []); return; }
    if (douse) { ui.hint = t(rag.burning ? 'fire.pour' : 'fire.out'); ui.showSlider(false); ui.setButtons([]); return; }
    if (carry) { ui.showSlider(false); ui.hint = t(!carry.done ? 'hint.carry' : carry.T.key === 'gablec' ? 'hint.carryFood' : carry.T.key === 'krpa' ? 'hint.carryRag' : 'hint.carryDown'); ui.setButtons([]); return; }
    if (rest) { ui.showSlider(false); ui.hint = t(rest.kind === 'drink' ? 'rest.drink' : 'rest.smoke'); ui.setButtons(rest.kind === 'smoke' && rest.t > 5.5 && !rest.stop ? [{ label: t('btn.stub'), run: () => { if (rest) rest.stop = true; } }, ...(bar.things.krpa.gone || rag.burning || rag.char > 0.06 ? [] : [{ label: t('btn.ragBurn'), run: () => { if (rest) { rest.lay = true; rest.stop = true; } } }])] : []); return; }
    if (scoopT >= 0 && bathing) { ui.hint = t(scoopT < 2.8 ? 'bath.wash' : 'bath.drip'); ui.setButtons([]); return; }
    if (scoopT >= 0) { ui.hint = t(phase === 'grout' ? scoopGot < 0 ? 'btn.gunload' : 'hint.gscooping' : load > 0.76 ? 'btn.unload' : 'hint.scooping'); ui.setButtons([]); return; }
    if (dunk) { ui.hint = t(sponge === ragT ? dunk.wring ? 'hint.ragWring' : 'hint.ragRinse' : dunk.t > 2.5 ? 'hint.rinse' : 'btn.rinse'); ui.showSlider(false); ui.setButtons([]); return; }
    if (lift) { const L = lift, b = 0.95 + L.hold; ui.hint = t(L.t < b ? 'hint.pry' : L.t < b + 0.95 ? 'hint.peel' : 'hint.look'); ui.showSlider(false); ui.setButtons([]); return; }
    if (phase === 'report' || phase === 'done') { ui.hint = ''; ui.setButtons(ui.open || veil ? [] : [{ label: t(phase === 'report' ? 'r.title' : 'r.final'), run: reopen, main: true }]); ui.setGauges([]); return; }
    const g: Gauge[] = [], b: Btn[] = [], it = job.mode === 'it';
    if (!after()) g.push([t('g.tile'), `${nth()} / ${wanted}`, undefined, { x: 'gx.tile', top: true }]);
    if (it) { g.push([`KER#${101 + job.ticket}`, list('day')[weekday(job)], undefined, { x: 'gx.ticket' }]); if (job.debt) g.push([t('g.debt'), String(job.debt), undefined, { tone: job.debt > 1 ? 'bad' : 'mind', x: 'gx.debt' }]); if (job.ask && !after()) g.push([t(`ask.${job.ask}`), askNow() ? '✓' : '✗', undefined, { tone: askNow() ? 'good' : 'bad', x: 'gx.ask' }]); } else { const D = due(), left = D - job.clock; g.push([t(left > 0 ? 'g.due' : 'g.late'), clockText(Math.abs(left)), Math.max(0, left / D), { tone: left > D / 3 ? undefined : left > D / 8 ? 'mind' : 'bad', x: 'gx.due', top: !after() || phase === 'grout', bare: left > 0 }]); }
    if (!after()) { const none = phase === 'spread' && covered < 0.01; g.push([t('g.adh'), none ? t('g.noAdh') : age < 240 ? t('g.fresh', { s: clockText((240 - age) / (it ? 1 : DRY)) }) : t(age < 360 ? 'g.skin' : 'g.dead'), none ? undefined : 1 - age / 360, { tone: none ? undefined : age < 180 ? 'good' : age < 360 ? 'mind' : 'bad', x: 'gx.adh' }]); }
    const mess = phase === 'spread' || phase === 'bed' ? messNow() : 0; if (mess > 4 && settings.assist) g.push([t('g.mess'), `${num(mess, 0)} cm²`, undefined, { tone: mess > 25 ? 'bad' : 'mind', x: 'gx.mess' }]);
    const swap = () => { const go5 = () => { wiping = !wiping; ui.showSlider(!wiping); }; if (sponge === ragT) layRag(go5); else go5(); }, inRag = sponge === ragT, wipers = (): Btn[] => inRag ? [{ label: t(soak > 0.5 && grout.dirt < 0.3 ? 'btn.ragWring' : 'btn.ragRinse'), run: () => rinse(), main: soak > 0.5 || grout.dirt > 0.6 }] : [], ragHint = () => soak > 0.5 ? 'hint.ragWet' : grout.dirt > 0.6 ? 'hint.ragDirty' : 'hint.ragWipe';
    if (wiping && (phase === 'spread' || phase === 'bed')) { const call = phase === 'bed' && laid && !riding && !tileBroken, clean = call && mess < 1; ui.hint = t(clean ? 'hint.clean' : inRag ? ragHint() : soak > 0.5 ? 'hint.drip' : grout.dirt > 0.7 ? 'hint.dirty' : age > 300 ? 'hint.dried' : 'hint.wipe'); if (call) b.push({ label: t('btn.investor'), run: report, main: clean }); b.push(...(inRag ? [] : [{ label: t('btn.rinse'), run: () => rinse(), main: !clean && grout.dirt > 0.7 }]), ...wipers()); } else if (phase === 'spread') {
      g.push([t('g.load'), t(load < 0.01 ? 'g.empty' : load < 0.12 ? 'g.low' : load > 1.1 ? 'g.over' : load > 0.76 ? 'g.full' : 'g.some'), load / 1.2, { tone: load < 0.01 ? undefined /* uputa već kaže da zagrabi */ : load > 1.1 ? 'bad' : load < 0.12 || load > 0.76 ? 'mind' : 'good', zone: [0.1, 0.63], x: 'gx.load' }]); ui.hint = load > 1.1 ? t('hint.full') : load < 0.01 && !(covered > 0.85 && !thin && !heaped && mess <= 25) ? t(mortar.litres < 0.14 ? 'hint.noMortar' : covered > 0.05 ? 'hint.empty' : 'hint.scoop') : mess > 25 ? t('hint.mess') : heaped ? t('hint.heap') : thin ? t('hint.thin') : covered > 0.6 ? t('hint.enough', { p: Math.round(covered * 100) }) : t(ptr.touch || touch ? tuned() ? 'hint.spreadTouch' : 'hint.spreadCalm' : 'hint.spread');
      b.push({ label: t(load > 0.76 ? 'btn.unload' : 'btn.scoop'), run: scoop, main: (load < 0.01 && mortar.litres > 0.14 && !(covered > 0.85 && !thin)) || load > 0.76, off: load <= 0.76 && mortar.litres < 0.14 }, { label: t('btn.takeTile'), run: takeTile, main: covered > 0.85 && mess < 25 && !thin, off: covered < 0.25 }, ...(grime > 0.3 && load < 0.05 ? [{ label: t('btn.bathe'), run: bathe, more: true }] : []));
      const stray = inBed(); if (stray.length) { for (const q of b) q.main = false; b.unshift({ label: t(adhesive.at(stray[0].o.position.x, stray[0].o.position.z) > 0.0012 ? 'btn.fish' : 'btn.fishDry'), run: () => startFish(stray[0]), main: true }); if (!ptr.down) ui.hint = t(adhesive.at(stray[0].o.position.x, stray[0].o.position.z) > 0.0012 ? 'fish.in' : 'fish.inDry'); }
    } else if (phase === 'place') { const T = ptr.touch || touch, ok = homed(); if (dropT >= 0) ui.hint = ''; else { ui.hint = t(ok ? T ? 'hint.placeOkTouch' : 'hint.placeOk' : T ? tuned() ? 'hint.placeTouch' : 'hint.placeCalm' : park ? 'hint.parked' : 'hint.place'); b.push({ label: t('btn.drop'), run: drop, main: true }, { label: t(tuned() ? 'btn.turnShut' : 'btn.turn'), run: tuneIt }, ...(tuned() || job.ask === 'turn' && !askNow() ? [{ label: t('btn.quarter'), run: () => quarter(1) }] : [])); } }
    else if (phase === 'bed' && tileBroken) { ui.hint = t(tileBroken.more?.length ? 'crack.more' : 'crack'); ui.showSlider(false); b.push({ label: t('btn.clear'), run: startPick, main: true }); } else if (phase === 'bed' && riding) { ui.hint = t('hint.over'); ui.showSlider(false); b.push({ label: t('btn.lift'), run: startLift, main: true }); } else if (phase === 'bed') {
      const m = measure(); if (it) g.push([t('g.tests'), `${green()} / 2`, green() / 2, { tone: green() > 1 ? 'good' : 'mind', x: 'gx.tests' }]); if (settings.assist && (it || levelAxis)) { const G5 = LIMITS[job.mode], j5 = (v: number): Gauge[3] => ({ tone: Math.abs(v - TILE.joint) <= G5.joint ? 'good' : 'bad', x: 'gx.gap' }); g.push([t('g.left'), `${mm(m.left)} mm`, undefined, j5(m.left)], [t('g.top'), `${mm(m.top)} mm`, undefined, j5(m.top)], [t('g.step'), `${m.lip > 0 ? '+' : ''}${mm(m.lip)} mm`, undefined, { tone: Math.abs(m.lip) <= G5.lip ? 'good' : 'bad', x: 'gx.step' }]); } const L = levelAxis && !levelBroken ? readLevel() : null; if (L) ui.level({ v: L.v, ok: L.ok, wide: L.wide, limit: LIMITS[job.mode].tilt * 0.7 });
      const even = L ? L.both : holds(0) && holds(1), proud = m.lip > LIMITS[job.mode].lip, need = LIMITS[job.mode].fill, held = info.fill >= need, little = !held && (cap4() < need || clips.tight.length > 0), far4 = m.joint > 0.003 && !clips.tight.length, redo = little || m.lip < -0.001 || m.lip > 0.01 || (info.fill > 0.88 && m.lip > 0.0015); toLevel = !L && !even && !redo && held && !far4 && !clips.left.length && mess <= 25;
      const open4 = clips.left, worst = open4.reduce<Clip | null>((a, c) => !a || Math.abs(clips.gap(c, tile)) > Math.abs(clips.gap(a, tile)) ? c : a, null), step4 = worst ? Math.abs(clips.gap(worst, tile)) : 0, can4 = !!worst && step4 <= pullMax(), tight4 = clips.tight.length > 0; if (tight4) ui.showSlider(false);
      const pct4 = Math.floor(info.fill * 100 + 1e-6); g.push([t('g.hold'), `${pct4} %`, info.fill, { tone: held ? 'good' : info.fill > need - 0.2 ? 'mind' : 'bad', zone: [need, 1], x: 'gx.hold', show: true, note: t(held ? 'g.holdOk' : 'g.holdNeed', { n: num(need * 100, 0) }), rev: Math.round((tile.y + tile.ax * 0.1 + tile.az * 0.07) * 2e4) + hits * 1e4, pic: (c, n) => adhesive.drawBed(tile, c, n) }]);
      tapHere = !L && !far4 && !little && !can4 && !tight4 && (!held || step4 > pullMax()) && !(stuckTill > now);
      first4 = !L && (tapHere || far4 || little || can4); ui.hint = !L && far4 && !(stuckTill > now) ? t('bed.far', { v: mm(m.joint, 0) }) : !L && little && !(stuckTill > now) ? t('bed.little') : tapHere && settings.assist && info.fill <= 0.88 ? t('bed.tap', { p: pct4, n: num(need * 100, 0) }) : !L && can4 && !(stuckTill > now) ? t('clip.go') : !L && worst && step4 < 0.01 && clips.gap(worst, tile) > 0 && info.fill <= 0.88 && !(stuckTill > now) ? t('clip.far', { s: t(worst.a ? 'side.f' : 'side.l'), v: mm(step4), m: mm(pullMax()) }) : !L && !worst && tight4 && !even ? t('clip.done') : L && !(stuckTill > now) && !L.both ? L.ok ? t('lvl.turn') : t('lvl.high', { s: L.side }) : even && !(stuckTill > now) && !(info.fill > 0.88 && m.lip > 0.0015) && m.lip <= 0.01 && m.lip >= -0.001 ? proud ? t('lvl.flush', { v: mm(m.lip) }) : t(L ? 'lvl.done' : 'lvl.call') : t(stuckTill > now ? 'hint.stuck' : (info.fill > 0.88 && m.lip > 0.0015) || m.lip > 0.01 ? 'hint.thick' : m.lip < -0.001 ? 'hint.sunk' : it ? 'hint.bed' : 'hint.proBed');
      if (L) b.push({ label: t('btn.levelTurn'), run: () => setLevel(3 - levelAxis), main: L.ok && !L.both }, ...(L.both ? [{ label: t('btn.levelOff'), run: () => setLevel(0), main: !proud }] : []), { label: t('btn.investor'), run: report }); else b.push(...(worst ? [{ label: t('btn.clip'), run: () => startNip(clips.left, true), main: can4 && !far4 && !little }] : []), { label: t('btn.investor'), run: report, main: !worst && even && !proud && !redo && held && !far4 && mess <= 25 /* dok je previsoka, na redu je čekić, a ne gumb */ }, ...(tight4 && !worst ? [{ label: t('btn.clipOff'), run: () => { clips.loosen(); sound.plastic(0.35); ui.showSlider(true); save(); }, more: true }] : []), { label: t('btn.lift'), run: startLift, main: redo && mess <= 25, more: !redo /* inače je uputa spominje */ });
    } else if (phase === 'knock') {
      const n = clips.floor.length; ui.showSlider(false); g.push([t('g.clips'), `${kickAll - n} / ${kickAll}`, kickAll ? 1 - n / kickAll : 1, { tone: n ? undefined : 'good', x: 'gx.clips', top: true }]); ui.hint = t(n ? touch || ptr.touch ? 'clip.offTouch' : 'clip.off' : 'clip.none');
      const grout4 = () => cut(() => { clips.clear(); go('grout'); }); if (n) b.push({ label: t('btn.clipNext'), run: kickNext, main: true }, { label: t('btn.clipSkip'), run: grout4 }); else b.push({ label: t('btn.grout'), run: grout4, main: true });
    } else if (phase === 'grout') {
      if (pot.l < 0.05 && grout.load < 0.006 && !busy() && grout.stats().mean < 0.95) { pot.fill(1.4); note = { text: 'hint.gmore', till: now + 5 }; sound.plastic(0.4); }
      const s = grout.stats(), full = s.mean > 0.95 && s.min > 0.78, low4 = s.mean > 0.95 && !full, st = steepness(gAngle), out = mustEmpty(); if (grout.dragged > 0.7) gMsg = now + 2.5;
      { const q = grout.load / FULL_FLOAT; g.push([t('g.load'), t(q < 0.03 ? 'g.empty' : q < 0.2 ? 'g.low' : q > 1.25 ? 'g.over' : q > 1.08 ? 'g.full' : 'g.some'), q / 1.6, { tone: q > 1.25 ? 'bad' : q < 0.03 ? undefined /* uputa već kaže da zagrabi */ : q < 0.2 || q > 1.08 ? 'mind' : 'good', zone: [0.12, 0.68], x: 'gx.gload' }], [t('g.fill'), `${num(s.mean * 100, 0)} %`, s.mean, { tone: full ? 'good' : undefined, zone: [0.95, 1], x: 'gx.fill', top: true }], [t('g.film'), `${num(s.film * 100, 0)} %`, s.film, { tone: s.film < 0.04 ? 'good' : full ? 'mind' : undefined, x: 'gx.film' }]); }
      ui.hint = t(gMsg > now ? 'hint.galong' : grout.load > FULL_FLOAT * 1.25 ? 'hint.gfull' : low4 && grout.load > 0.006 ? 'hint.gshallow' : full ? s.film > 0.03 ? st > 0.5 ? 'hint.gclean' : 'hint.gsteep' : 'hint.gdone' : grout.load < 0.006 ? 'hint.gscoop' : st > 0.5 ? 'hint.gflat' : 'hint.grout', { r: rowOf(s.worst) + 1, c: colOf(s.worst) + 1 });
      b.push({ label: t(out ? 'btn.gunload' : 'btn.gscoop'), run: dip, main: out ? grout.load > FULL_FLOAT * 1.25 : !full && grout.load < 0.006, off: !out && (pot.l < 0.03 || grout.load > FULL_FLOAT * 0.85) }, { label: t('btn.wait'), run: () => { pot.take(pot.group.position.x, pot.group.position.z, -grout.load); grout.load = 0; grout.set = 0; go('wash'); }, main: full && s.film < 0.04, off: s.mean < 0.3 });
    } else if (phase === 'wash') {
      const s = grout.stats(); g.push([t('g.set'), grout.set < 0.35 ? t('g.setWait', { s: clockText((0.35 - grout.set) * 70 / (job.fast ? 1.6 : 1)) }) : t(grout.set < 0.8 ? 'g.setNow' : 'g.setLate'), grout.set, { tone: grout.set < 0.35 ? 'mind' : grout.set < 0.8 ? 'good' : 'bad', zone: [0.35, 0.8], x: 'gx.set', top: true, bare: true }], [t('g.fill'), `${num(s.mean * 100, 0)} %`, s.mean, { tone: s.mean > LIMITS[job.mode].mean ? 'good' : 'bad', x: 'gx.fillW' }], [t('r.haze'), `${num(s.haze * 100, 0)} %`, s.haze, { tone: s.haze < LIMITS[job.mode].haze ? 'good' : undefined, x: 'gx.haze', top: true }]); ui.hint = t(inRag ? ragHint() : soak > 0.5 ? 'hint.drip' : grout.dirt > 0.7 ? 'hint.dirty' : s.film > 0.06 && grout.set >= 0.35 ? 'hint.gthick' : grout.set < 0.35 ? 'hint.wait' : grout.set < 0.8 ? 'hint.wash' : 'hint.late');
      if (grout.set < 0.35) b.push({ label: t('btn.skipSet'), run: skipSet, main: true }); b.push({ label: t('btn.finish'), run: finish, main: s.haze < 0.05 }, ...(inRag ? [] : [{ label: t('btn.rinse'), run: () => rinse(), main: grout.dirt > 0.7 }]), ...wipers());
    }
    if (phase === 'spread' && !wiping && needCut() && !inBed().length) { const first = covered < 0.25 && load < 0.01; if (first) { for (const q of b) q.main = false; ui.hint = t('hint.cutFirst'); } b.unshift({ label: t('btn.cut'), run: () => startSaw(false), main: first, more: !first }); }
    if (phase === 'spread' && !wiping && mortar.litres < 0.95) b.push({ label: t('btn.mix'), run: startMix, main: (mortar.litres < 0.14 || mortar.mixed < 0.96) && !b.some(q => q.main), more: mortar.litres > 0.45 });
    if (phase !== 'place' && !(phase === 'bed' && (tileBroken || riding)) && !inBed().length) { kit = toolRow(swap, mess); if (breakMenu) { b.length = 0; b.push({ label: t('btn.drink'), run: () => startRest('drink') }, { label: t('btn.food'), run: () => startRest('food') }, { label: t('btn.gem'), run: () => startRest('gem') }, { label: t('btn.smoke'), run: () => startRest('smoke') }, { label: t('btn.back'), run: () => { breakMenu = false; } }); } } else breakMenu = false;
    if (it && phase === 'bed' && commit) b.push({ label: t('btn.undo', { n: job.undos }), run: undo, off: job.undos <= 0, main: !!tileBroken && job.undos > 0 });
    if (rubble.children.length && phase !== 'place' && !wiping && !inBed().length && !(phase === 'bed' && tileBroken)) b.push({ label: t('btn.dump'), run: startDump, more: true });
    if (rag.burning) { for (const q of b) q.main = false; b.unshift({ label: t('btn.fire'), run: startDouse, main: true }); ui.hint = t(rag.flame > 0.05 ? 'fire.on' : 'fire.smoke'); }
    if (help) { ui.showSlider(false); ui.hint = t(help.say as 'help.tap'); } else if (canHelp()) {
      const S = stageNow(), whole = !after() && !wiping && !(phase === 'bed' && holds(0) && holds(1) && !clips.left.length); if (!S && !whole) helpMenu = false;
      if (helpMenu) { b.length = 0; if (S) { const [a, c] = t('btn.phase').split('\n'), n = t(`phase.${S}`); b.push({ label: c ? `${a}\n${c}: ${n}` : `${a}\n${n}`, run: () => startHelp(S), main: true }); } if (whole) b.push({ label: t('btn.helpTile'), run: () => startHelp(), main: !S }); b.push({ label: t('btn.helpBack'), run: () => { helpMenu = false; sound.click(); } }); }
      else if ((S || whole) && !breakMenu) b.push({ label: t('btn.help1'), run: () => { helpMenu = true; breakMenu = false; sound.click(); } });
    } else helpMenu = false;
    if (eyeOn) ui.hint = t('hint.eye');
    if (note.till > now) ui.hint = t(note.text as 'rest.empty', note.v);
    for (const q of b) if (q.main) q.more = false; b.sort((p, q) => +!!q.main - +!!p.main); /* žuti je uvijek prvi */
    if (b.some(q => q.main)) for (const q of kit) q.main = false; /* žut je uvijek samo jedan */
    if (helpMenu) ui.hint = t('help.ask');
    if (tight) g.push([...drops(), { show: true }]); ui.setGauges(g); ui.setButtons(b);
  };

  // ---- veličina i prilagodba brzini uređaja ----
  let scale = Math.min(devicePixelRatio, safe > 1 ? 1 : low ? 1.5 : 1.75, Math.max(0.75, Math.sqrt(2.1e6 / (innerWidth * innerHeight)))); // na velikom ekranu radije glatko nego sitnije
  const resize = () => { renderer.setPixelRatio(1); renderer.setSize(Math.round(innerWidth * scale), Math.round(innerHeight * scale), false); post.setSize(Math.round(innerWidth * scale), Math.round(innerHeight * scale)); cam.aspect = innerWidth / innerHeight; dm.uniforms.uS.value = innerHeight * scale; };
  addEventListener('resize', resize); resize();
  let slow = 0, fast = 0;

  // ---- pokret ruke ----
  let last = 0;
  /** Koliko se rame može pomaknuti naprijed kad se trup nagne i zakrene. */
  /** Dokle se trup nagne i dokle ruka s njim stigne, od ramena do alata. */
  const LEAN = 0.28, ARM = 0.92, right = new THREE.Vector3(), fwd = new THREE.Vector3(), shoulder = new THREE.Vector3(), base = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  /** Odloži alat: ruka ode do tijela i vrati se s novim. */
  const stow = () => { hp.copy(base).addScaledVector(right, 0.12).addScaledVector(fwd, 0.1); hp.y = 0.3; hv.set(0, 0, 0); };
  /** Šaka je masa na opruzi mišića: ubrzava, koči i kasni za pogledom. */
  /** Visina plohe na koju pada kap. */
  const groundAt = (x: number, z: number) => { const c = Math.cos(tile.rot), q = Math.sin(tile.rot), dx = x - tile.x, dz = z - tile.z; return laidAt(x, z) >= 0 ? TOP : tileMesh.visible && laid && Math.abs(c * dx - q * dz) < PIECE.hx && Math.abs(q * dx + c * dz) < PIECE.hz ? tile.y + TILE.thick : 0; };
  bits.ground = radio.debris.ground = old.ground = groundAt; food.crumbs.ground = bar.debris.ground = (x, z) => Math.abs(x - PROPS.stack.x) < 0.2 && Math.abs(z - PROPS.stack.z) < 0.2 ? room.top : groundAt(x, z); placeThings(); bottleLook(); strew();
  /** Visina onoga što leži pod čekićem: libela ili komadi. */
  const onTop = (x: number, z: number) => { let y = Math.max(phase === 'bed' ? clips.top(x, z) : -1, bits.top(x, z), old.top(x, z), radio.debris.top(x, z), bar.debris.top(x, z)); if (levelAxis && !levelGone) { const c = Math.cos(levelPos.rot), s = Math.sin(levelPos.rot), dx = x - levelPos.x, dz = z - levelPos.z, lx = c * dx - s * dz; if (Math.abs(lx) < 0.2 && Math.abs(s * dx + c * dz) < 0.03) { let k = 0; for (const q of dents) k += q.d * Math.exp(-(((lx - q.x) / 0.026) ** 2)); y = Math.max(y, tile.y + TILE.thick + 0.053 * (1 - Math.min(0.78, k))); } } return y; };
  /** Alat u šaci zakreće se onoliko koliko zapešće dopušta i svojom brzinom, nikad u trenu. */
  let twistA = 0, twistV = 0, twistT: Tool | null = null;
  const twist = (to: number, dt: number) => {
    if (arm.flat > 0.35 && twistT === tool) { const o = arm.palm(), e = Math.atan2(Math.sin(arm.yaw - o), Math.cos(arm.yaw - o)); to = clamp(to, twistA + e - 0.34, twistA + e + 0.52); } if (twistT !== tool) { twistT = tool; twistA = tool === grab && lift ? arm.palm() : to; twistV = 0; }
    const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { twistV += clamp((to - twistA) * 196 - twistV * 28, -60, 60) * h; twistA += twistV * h; } return twistA;
  };
  /** Koliko teži ono što je u šaci (kg): pločica je teška, spužva gotovo ništa. */
  const heft = () => carry || gem || eat ? tool === grasp ? 0.8 : tool === hook ? 1.3 : 0.1 : mix ? mix.mode === 'stir' ? 3.4 : 1.4 : tool === sucker ? 3.3 : tool === trowel ? 0.45 + 1.3 * load : tool === hammer ? 0.6 : tool === floatT ? 0.35 + 1.3 * grout.load : tool === sponge ? 0.05 + 0.35 * soak : 0.1;
  /** Dohvat po podu s mjesta na kojem majstor kleči. Klik ga nikad ne pomiče: hoda se tipkama ili kružićem. */
  const span = (y = 0) => Math.sqrt(Math.max(0.04, ARM * ARM - (base.y - y) ** 2));
  const within = (x: number, z: number, more = 0.02) => Math.hypot(x - base.x, z - base.z) <= span(tool === hammer && !radio.broken && radio.under(x, z, 0.03) ? radio.top : 0) + more;
  /** Klik je pao izvan dohvata: ruka se ispruži, ali alat ne dira ništa dok pokazivač ne dođe u dohvat. */
  let miss = false; const tooFar = () => { note = { text: 'hint.far', till: now + 4 }; }, nearNow = () => { if (note.text === 'hint.far') note.till = 0; };
  const reach = (to: THREE.Vector3, w0: number, dt: number) => {
    const kg = heft(), w = w0 / (1 + 0.07 * kg), most = 32 / (1 + 0.26 * kg), fast = 2 / (1 + 0.13 * kg); // teže se sporije pokrene, ali i ranije koči
    const n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n; for (let i = 0; i < n; i++) { v1.copy(to).sub(hp).multiplyScalar(w * w).addScaledVector(hv, -2 * w); if (v1.y > 0) v1.y *= 1 - 0.06 * kg; if (v1.length() > most) v1.setLength(most); hv.addScaledVector(v1, h); if (hv.length() > fast) hv.setLength(fast); hp.addScaledVector(hv, h); }
  };
  const bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3(), bm = new THREE.Matrix4(), rq = new THREE.Quaternion();
  /** Cijeli list gletera s drškom i šakom ostaje izvan svega čvrstog, a ne samo sredina šake. */
  const TALL = ['bucket', 'water', 'pot', 'skip', 'stack', 'bag', 'radio', 'btl', 'glass', 'jug', 'beer'] as const, BLADE4: [number, number, number, number][] = [[-0.14, 0, 0, 0.006], [-0.07, 0, 0, 0.006], [0, 0, 0, 0.006], [0.07, 0, 0, 0.006], [0.14, 0, 0, 0.006], [-0.138, 0.118, 0, 0.006], [-0.07, 0.118, 0, 0.006], [0, 0.118, 0, 0.006], [0.07, 0.118, 0, 0.006], [0.138, 0.118, 0, 0.006], [-0.05, 0.066, 0.055, 0.045], [0, 0.066, 0.06, 0.047], [0.05, 0.066, 0.055, 0.045]];
  const clearBlade = (p: THREE.Vector3, v: THREE.Vector3 | null) => {
    const ux = Math.cos(yaw), uz = Math.sin(yaw), L = tool === floatT ? 0.88 : 1, cs = Math.cos(ang * REST) * lean, sn = Math.sqrt(1 - cs * cs);
    for (let k = 0; k < 5; k++) {
      let deep = 0.0005, gx = 0, gz = 0; for (const key of TALL) { const S = solids[key]; if (S.y1 < p.y + 0.004 || S.y1 < 0.05) continue; for (const [u, h, w, r] of BLADE4) { const o4 = h * cs, x = p.x + ux * u * L - uz * o4, z = p.z + uz * u * L + ux * o4, y = p.y + h * sn - r; if (y > S.y1 || y + 2 * r < S.y0) continue; const d = r - flat(S, x, z); if (d > deep) { deep = d; gx = outward.nx; gz = outward.nz; } } }
      if (!gx && !gz) return; p.x += gx * deep; p.z += gz * deep; if (v) { const q = v.x * gx + v.z * gz; if (q < 0) { v.x -= q * gx; v.z -= q * gz; } }
    }
  };
  /** Ni podlaktica ne ide kroz kantu: dok alat radi, šaka ostane s one strane kante s koje je i došla, a inače prijeđe iznad ruba. */
  const aside = new THREE.Vector3(); /** Kamo se tijelo pomakne da podlaktica prođe uz kantu, a alat ostane pod pokazivačem. */
  const clearArm = (to: THREE.Vector3, hold: boolean, soon = hold) => {
    aside.set(0, 0, 0);
    const W = arm.wrist, E = arm.elbow; for (const key of ['bucket', 'water', 'pot', 'skip'] as const) {
      const S = solids[key]; if (S.y1 < 0.05) continue; const gx = to.x - hp.x, gz = to.z - hp.z, ax = W.x + gx, az = W.z + gz, ay = W.y + to.y - hp.y, ex = E.x + gx * 0.45 - ax, ez = E.z + gz * 0.45 - az, l = Math.hypot(ex, ez) || 1, u = clamp(((S.x - ax) * ex + (S.z - az) * ez) / (l * l), 0, 1), R = S.r + 0.056, far = Math.hypot(ax + ex * u - S.x, az + ez * u - S.z); if (u <= 0) continue;
      const wx = E.x - W.x, wz = E.z - W.z, was = clamp(((S.x - W.x) * wx + (S.z - W.z) * wz) / (wx * wx + wz * wz || 1), 0, 1);
      if (soon && was > 0 && W.y + (E.y - W.y) * was - 0.1 <= S.y1) {
        // uz lakat se odmiče ravno od kante, a duž podlaktice na onu stranu na kojoj je ruka već bila
        const end = u >= 1, nx = end ? (S.x - ax - ex) / far : -ez / l, nz = end ? (S.z - az - ez) / far : ex / l, side = end || (S.x - W.x) * -wz + (S.z - W.z) * wx > 0 ? 1 : -1, d = end ? far : ((S.x - ax) * nx + (S.z - az) * nz) * side, q = Math.max(0, R + (end ? 0.02 : 0) - d), k = -side * Math.min(1, Math.max(0, q - 0.014) / Math.max(0.45, 1 - 0.55 * u)), v = -side * Math.min(q * 9, 0.5); aside.x += nx * v; aside.z += nz * v; if (hold) {
          to.x += nx * k; to.z += nz * k; const gap = (mx: number, mz: number) => { const px = W.x + mx, pz = W.z + mz, qx = E.x + mx * 0.45 - px, qz = E.z + mz * 0.45 - pz, w = clamp(((S.x - px) * qx + (S.z - pz) * qz) / (qx * qx + qz * qz || 1), 0, 1); return Math.hypot(px + qx * w - S.x, pz + qz * w - S.z); };
          const g1 = gap(to.x - hp.x, to.z - hp.z); if (g1 < S.r + 0.045 && g1 < gap(0, 0)) { to.x = hp.x; to.z = hp.z; } /* preko pune kante se ne ide: ruka ondje stane */
        }
      } if (hold) continue;
      if (far > R) continue; const low4 = ay + (E.y - ay) * Math.max(0, u - Math.sqrt(R * R - far * far) / l) - 0.05; if (low4 < S.y1) to.y += Math.min(0.32, S.y1 + 0.01 - low4);
    }
  };
  /** Kad je na putu kanta, ruka se prvo digne, pa prijeđe preko ruba. */
  const hurdle = (to: THREE.Vector3, r: number) => {
    const dx = to.x - hp.x, dz = to.z - hp.z, l = Math.hypot(dx, dz); if (l < 0.03) return; let top = 0; for (const key of TALL) { const S = solids[key]; if (S.y1 < 0.05) continue; for (let i = 0; i <= 8; i++) { const k = i / 8, x = hp.x + dx * k, z = hp.z + dz * k; if (flat(S, x, z) < r * (i === 8 || i === 0 ? 0.4 : 1)) { top = Math.max(top, S.y1 + 0.045); break; } } }
    if (!top || top < to.y) return; to.y = top; if (hp.y < top - 0.05) { const k = clamp((hp.y - top + 0.13) / 0.08, 0, 1); to.x = hp.x + dx * k * 0.5; to.z = hp.z + dz * k * 0.5; }
  };
  const placeTrowel = (yw: number, an: number, ln: number, ld: number, ro: number) => {
    // oštrica duž bx, lim se naginje u smjeru povlačenja
    bx.set(-Math.cos(yw), 0, -Math.sin(yw)); const a = an * REST; by.set(-Math.sin(yw), 0, Math.cos(yw)).multiplyScalar(Math.cos(a) * ln).setY(Math.sqrt(1 - (Math.cos(a) * ln) ** 2)); bz.crossVectors(bx, by); bm.makeBasis(bx, by, bz);
    trowel.root.quaternion.setFromRotationMatrix(bm).premultiply(rq.setFromAxisAngle(v2.set(-Math.sin(yw), 0, Math.cos(yw)), ro)); trowel.root.position.copy(hp); const l = Math.cbrt(clamp(ld / 0.5, 0, 1.6)); trowel.lump.visible = ld > 0.012; trowel.lump.scale.set(Math.min(1.05, 0.55 + 0.5 * l), l, l);
  };

  const demoBase = new THREE.Vector3(), eye = new THREE.Vector3();
  // ---- naslovni kadar: majstor razvlači ljepilo ----
  // Svaki pokret ima svoj početak, trajanje i luk; ruka ubrzava i koči kao ljudska (najmanji trzaj) i nikad ne ponovi isti potez.
  interface Move { kind: 'touch' | 'pull' | 'over' | 'bucket' | 'dip' | 'out'; to: THREE.Vector3; dur: number; bow: number; yaw: number; ang: number }
  const plan: Move[] = [], from = new THREE.Vector3(1.0, 0.09, 0.47), hd = new THREE.Vector3(), rnd = (a: number, b: number) => a + Math.random() * (b - a);
  let demoLoad = 0.76, mv: Move | null = null, mt = 0, lane = 0, dYaw = 0, dAng = 60, dRoll = 0;
  const think = () => {
    const x = [0.955, 1.14, 1.045][lane % 3] + rnd(-0.008, 0.008), z0 = rnd(0.428, 0.445), z1 = rnd(0.775, 0.815), dx = rnd(-0.014, 0.02), yw = rnd(-0.07, 0.09);
    plan.push({ kind: 'over', to: new THREE.Vector3(x, 0.012, z0), dur: rnd(0.85, 1.05), bow: rnd(0.07, 0.11), yaw: yw, ang: 48 }, { kind: 'touch', to: new THREE.Vector3(x, 0, z0 - 0.004), dur: rnd(0.2, 0.42), bow: 0, yaw: yw, ang: 60 },
      { kind: 'pull', to: new THREE.Vector3(x + dx, 0, z1), dur: rnd(1.45, 1.95) * (lane % 3 === 2 ? 0.85 : 1), bow: rnd(-0.014, 0.02), yaw: yw + dx * 2, ang: rnd(64, 70) });
    if (++lane % 3 === 0) { const B = PROPS.bucket; plan.push({ kind: 'bucket', to: new THREE.Vector3(B.x - 0.01, 0.37, B.z + 0.02), dur: 1.25, bow: 0.06, yaw: -0.1, ang: 70 }, { kind: 'dip', to: new THREE.Vector3(B.x + 0.01, 0.17, B.z), dur: 0.5, bow: 0, yaw: -0.15, ang: 80 }, { kind: 'out', to: new THREE.Vector3(B.x - 0.03, 0.4, B.z + 0.03), dur: 0.7, bow: 0.02, yaw: -0.05, ang: 38 }); }
  };
  const demo = (dt: number) => {
    const damp = (r: number) => 1 - Math.exp(-dt * r);
    if (!mv) { if (!plan.length) think(); mv = plan.shift()!; mt = 0; }
    mt += dt; const s = Math.min(1, mt / mv.dur), q = mv.kind === 'pull' ? s ** 0.9 : s, e = q * q * q * (10 - 15 * q + 6 * q * q), hump = Math.sin(Math.PI * e);
    hd.lerpVectors(from, mv.to, e); const pull = mv.kind === 'pull';
    if (pull) hd.x += mv.bow * hump; else { hd.y += mv.bow * hump; if (mv.kind === 'over') { hd.x += 0.035 * hump; } }
    // na kraju poteza zapešće popusti i oštrica se odlijepi prije nego što ruka stane
    const peel = pull ? clamp((e - 0.955) / 0.045, 0, 1) : 0; if (pull) hd.y = 0.014 * peel * peel;
    hd.y += pull || mv.kind === 'touch' ? 0 : 0.0016 * Math.sin(now * 5.3) + 0.0011 * Math.sin(now * 8.9); hd.x += 0.0007 * Math.sin(now * 7.1);
    hv.copy(hd).sub(hp).divideScalar(Math.max(dt, 1e-3)); hp.copy(hd);
    const f = damp(pull ? 7 : 5.5); dYaw += (mv.yaw - clamp(hv.x, -0.6, 0.6) * (pull ? 0.5 : 0.22) - dYaw) * f; dAng += (mv.ang - 26 * peel - dAng) * f; dRoll += (clamp(-hv.x * 0.16, -0.14, 0.14) - dRoll) * f;
    if (pull && peel < 0.5) { dRoll *= 1 - damp(14); demoLoad = adhesive.comb(prev.x, prev.z, hp.x, hp.z, dYaw, dAng * REST, Math.min(demoLoad, 0.9)); }
    prev.copy(hp); placeTrowel(dYaw, dAng, 1, demoLoad, dRoll);
    if (mv.kind === 'dip' && s >= 1) demoLoad = rnd(0.7, 0.8);
    if (s >= 1) { from.copy(mv.to); if (pull) from.y = 0.014; mv = null; }
  };

  // Uvod je kratak film u tri kadra: ljepilo, rezanje, gablec. Kadrovi se mijenjaju kroz crno, kao na filmu.
  const FILM = { spread: { len: 17, p: [1.36, 0.2, 1.2], l: [0.98, 0, 0.6], fov: 38, ap: 0.011, light: 0.78 }, saw: { len: 8.6, p: [1.6, 0.5, 2.08], l: [1.27, 0.17, 2.62], fov: 42, ap: 0.006, light: 1.5 }, food: { len: 7.5, p: [0.7, 0.32, 1.56], l: [0.24, 0.17, 1.14], fov: 38, ap: 0.006, light: 1.2 } } as const;
  const film = { act: 'spread' as keyof typeof FILM, t: 0, fade: 1, stage: 0, snap: false };
  const filmCut = (act: keyof typeof FILM) => {
    film.act = act; film.t = 0; film.stage = 0; film.snap = false; const F = FILM[act], S = shots.title; S.p.fromArray(F.p); S.l.fromArray(F.l); S.fov = F.fov; S.ap = F.ap; cam.position.copy(S.p); bm.lookAt(S.p, S.l, v2.set(0, 1, 0)); camQ.setFromRotationMatrix(bm); cf = F.fov; ca = F.ap; post.exposure = F.light; post.focus = S.p.distanceTo(S.l); person.grip.k = 0; demoBase.set(0, 0, 0);
    if (act === 'saw') { rez.group.rotation.x = 0; rez.group.position.set(1.2, 0, 2.58); rez.load(glaze, TILE.size, TILE.size); rez.size(0.27); rez.mark(); rez.z = rez.near + 0.03; rez.lean = 0.95; rez.down = 0; rez.grip(goal, axSaw); hp.copy(goal); } else { rez.empty(); parkSaw(); }
    if (act === 'spread') { mv = null; plan.length = 0; lane = 0; adhesive.clear(); demoLoad = 0.76; dYaw = dRoll = 0; dAng = 60; from.set(1.1, 0.1, 0.5); hp.copy(from); } prev.copy(hp); hv.set(0, 0, 0); arm.reset();
  };
  /** Kad počne igra, soba je opet kao prije filma. */
  const filmEnd = () => { filmCut('spread'); film.fade = 1; post.fade = 0; };
  const filmStep = (dt: number) => {
    film.t += dt; const F = FILM[film.act], left3 = F.len - film.t; if (left3 <= 0) { filmCut(film.act === 'spread' ? 'saw' : film.act === 'saw' ? 'food' : 'spread'); film.fade = 0; } else film.fade = clamp(Math.min(film.fade + dt / 0.7, left3 / 0.5), 0, 1); post.fade = 1 - film.fade;
    if (film.act === 'spread') { demo(dt); return; } const drift3 = film.t / F.len - 0.5; if (film.act === 'food') { shots.title.p.set(F.p[0] + 0.1 * drift3, F.p[1] - 0.05 * drift3, F.p[2] - 0.12 * drift3); return; }
    // rezanje: jedan miran potez, pa lom preko hrpta
    shots.title.p.set(F.p[0] + 0.07 * drift3, F.p[1] - 0.03 * drift3, F.p[2] + 0.06 * drift3); const k = film.t, damp = (q: number) => 1 - Math.exp(-dt * q), score = k > 1.1 && k < 3.6, to = k < 3.6 ? rez.near + 0.03 - jerk((k - 1.3) / 2.1) * (rez.near + 0.235) : rez.near - 0.075, z0 = rez.z;
    rez.z += clamp((to - rez.z) * damp(20), -dt * 1.2, dt * 0.55); const press3 = jerk((k - 4.75) / 0.75); rez.lean += ((film.snap ? k < 5.8 ? 0.27 : 0.8 : score ? 0.52 : 0.95 - 0.68 * press3) - rez.lean) * damp(film.snap ? 6 : 11); rez.down += ((score ? 1 : 0) - rez.down) * damp(16);
    if (score && rez.down > 0.8) rez.score(z0, rez.z, Math.abs(rez.z - z0) / dt); if (!film.snap && k > 5.5) { film.snap = true; rez.snap(0); }
    rez.grip(goal, axSaw); hp.lerp(goal, damp(45)); holdSaw(); fist.root.position.copy(hp); hv.set(0, 0, 0);
  };

  let saveAt = 15, bob = 0, hSlow = 0.72, gruntAt = 0; last = performance.now();
  const frame = (ms: number, manual = false) => {
    const raw = (ms - last) / 1000; last = ms; const dt = clamp(raw, 0.001, 0.05); now += dt;
    if (!manual) {
      if (raw > 0.03 && raw < 0.5) { slow++; fast = 0; } else { fast++; if (fast > 40) slow = 0; }
      if (slow > 45 && scale > 0.6) { scale = Math.max(0.6, scale * 0.85); slow = 0; resize(); }
    }
    if (veil) veilStep(dt); helpStep(); const w = working(), damp = (r: number) => 1 - Math.exp(-dt * r);

    // ---- tijelo: kretanje, pogled, naginjanje ----
    if (eyeHeld && working()) { const l = Math.hypot(look.x, look.y), k = l > 0.12 ? Math.pow((l - 0.12) / 0.88, 1.4) / l * dt : 0; turn(-look.x * k * 2.1, -look.y * k * 1.4); }
    if (help) { keys.clear(); pad.x = pad.y = 0; } const kx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + pad.x, kz = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) + pad.y;
    fwd.set(-Math.sin(body.yaw), 0, -Math.cos(body.yaw)); right.set(-fwd.z, 0, fwd.x);
    if (w) {
      v1.copy(right).multiplyScalar(kx).addScaledVector(fwd, -kz); if (v1.length() > 1) v1.normalize(); vb.lerp(v1.multiplyScalar(0.75), damp(7)); body.x += vb.x * dt; body.z += vb.z * dt; bob += vb.length() * dt;
      body.h = clamp(body.h + ((keys.has('KeyR') || keys.has('Space') ? 1 : 0) - (keys.has('KeyF') || keys.has('KeyC') ? 1 : 0)) * dt * 0.6, 0.3, 1.5);
    }
    if (back && !isShot(phase)) { if (looking || keys.size || pad.x || pad.y) back = null; else homeStep(dt); }
    // kroz kantu, složene pločice i vreću se ne hoda
    stayOut();
    const portrait = clamp(1.25 - innerWidth / innerHeight, 0, 0.8);
    blend = Math.min(1, blend + dt / 1.6); const ease = 2.4 + 16 * blend * blend;
    if (isShot(phase)) {
      post.exposure += ((phase === 'report' ? dusk() : phase === 'done' ? 0.78 + 0.5 * clamp((laidCount() - 12) / 24, 0, 1) : phase === 'title' ? FILM[film.act].light : 0.78) - post.exposure) * damp(3);
      const S = shots[phase]; v1.copy(S.p); if (portrait) v1.sub(S.l).multiplyScalar(1 + portrait * (phase === 'title' ? 0.15 : 0.35)).add(S.l); if (phase === 'title') { v1.x += 0.07 * Math.sin(now * 0.12); v1.y += 0.025 * Math.sin(now * 0.17); }
      cam.position.lerp(v1, damp(1.8)); bm.lookAt(v1, S.l, v2.set(0, 1, 0)); camQ.slerp(rq.setFromRotationMatrix(bm), damp(1.8)); cf += (S.fov + portrait * 12 - cf) * damp(2); ca += (S.ap - ca) * damp(2); torso.multiplyScalar(1 - damp(3));
    } else {
      if (leaning > 0) leaning--; else leanTo.set(0, 0, 0); lean3.lerp(leanTo, damp(4.2)); v1.set(body.x, body.h + 0.0004 * Math.sin(bob * 6) + 0.0007 * Math.sin(now * 1.5), body.z).add(lean3); cam.position.lerp(v1, damp(ease));
      camQ.slerp(rq.setFromEuler(new THREE.Euler(body.pitch, body.yaw, 0, 'YXZ')), damp(ease)); post.exposure += ((leaning ? 1.1 : dusk()) - post.exposure) * damp(leaning ? 1.8 : 2.6); cf += (56 - (leaning ? 8 : 0) + portrait * 12 - cf) * damp(3); ca += ((rest ? 0.0004 : 0.0035) - ca) * damp(rest ? 8 : 3);
    }
    cam.quaternion.copy(camQ); if (!rest) cam.quaternion.multiply(rq.setFromEuler(sway.set(0.00055 * Math.sin(now * 0.83) + 0.0003 * Math.sin(now * 1.9 + 1), 0.0006 * Math.sin(now * 0.61 + 2), 0.0009 * Math.sin(now * 0.47)))); /* kamera diše jedva vidljivo */ if (sway3 > 0.002) cam.quaternion.multiply(rq.setFromEuler(sway.set(0.011 * sway3 * Math.sin(now * 0.62), 0.014 * sway3 * Math.sin(now * 0.41 + 1), 0.034 * sway3 * Math.sin(now * 0.5 + 2)))); /* soba se ljulja */ cam.fov = cf; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    // rame visi s trupa, ne s kamere
    base.set(body.x, body.h - 0.255, body.z).addScaledVector(right, 0.184).addScaledVector(fwd, -0.005); if (phase === 'title') {
      // rame i trup idu za rukom, kasne za njom i dišu
      v1.set(1.27 + 0.28 * (hp.x - 1.05), 0.625 - 0.07 * clamp(0.75 - hp.z, 0, 0.4) + 0.05 * hp.y + 0.005 * Math.sin(now * 1.7), 1.13 + 0.34 * (hp.z - 0.62)); if (film.act === 'saw') v1.set(hp.x + 0.14, 0.4 + 0.12 * hp.y, hp.z + 0.5); if (demoBase.y === 0) demoBase.copy(v1); demoBase.lerp(v1, damp(3.6)); base.copy(demoBase); right.set(1, 0, 0); }

    // vrijeme radi protiv tebe
    if (phase === 'spread' || phase === 'place' || phase === 'bed') { if (covered > 0 && !ui.open) age += dt * (job.mode === 'pro' ? DRY : 1); adhesive.skinning = clamp((age - 200) / 160, 0, 1); } else if (phase === 'wash') { if (!ui.open) grout.set = Math.min(1, grout.set + dt * (job.fast ? 1.6 : 1) / (grout.set < 0.35 ? 70 : 270 * clamp(laidCount() / 9, 1, 4))); grout.wetness = 1 - 0.9 * grout.set; adhesive.skinning = 1; } else { grout.wetness = phase === 'done' ? 0.1 : 1; adhesive.skinning = phase === 'title' ? 0 : phase === 'grout' || phase === 'knock' || phase === 'done' ? 1 : clamp((age - 200) / 160, 0, 1); }

    // umor raste radom, a pada odmorom; sagibanje i ustajanje se čuju
    jobStep(dt); if (tire > tireWas) tire += (tire - tireWas) * 0.45 * clumsy(job); /* nenaviknuto tijelo brže se umori */
    tire = clamp(tire + (w ? torso.length() * 0.05 + vb.length() * 0.05 : 0) * dt - (0.018 + tire * 0.03) * dt, 0.05, 1); tireWas = tire; hSlow += (body.h - hSlow) * damp(1.3);
    if (w && now > gruntAt && Math.abs(body.h - hSlow) > 0.17) { sound.grunt(0.35 + 0.5 * tire + (body.h > hSlow ? 0.2 : 0)); if (body.h > hSlow) sound.kneePop(); gruntAt = now + 2.6; tire += 0.06; }
    [PROPS.bucket, PROPS.water, PROPS.pot].forEach((B, i) => bucketAO.value[i].set(B.x, B.z, B.r * 0.8, i < 2 || pot.group.visible ? B.h : 0)); bucketAO.value[5].set(PROPS.skip.x, PROPS.skip.z, PROPS.skip.r * 0.8, PROPS.skip.h); skip.update(dt); refresh(room.radio.group, radio.broken > 0, pot.group.visible); water.update(dt, groundAt); room.yard.update(now, cam); mortar.update(dt, cam, room.bucket.position.y); smoke.scale.value = innerHeight * scale; smoke.update(dt, now);
    // na prerijetkoj masi pločica sama tone
    if (phase === 'bed' && laid && !tileBroken && !lift && !riding && w && adhesive.runny > 0.15 && tile.y > 0.0022 && (sinkAt += dt) > 0.5) { sinkAt = 0; tile.y -= 0.00014 * adhesive.runny; clips.hold(tile); adhesive.squeeze(tile); info = adhesive.info(tile); } eggStep(dt); if (hops.length) hopStep(dt); radio.update(dt); bits.update(dt); old.update(dt); bar.update(dt); ragStep(dt); promil = clamp(promil - dt * (0.0016 + 0.0042 * tipsy()), 0, 0.5) /* ispari za minutu do dvije */; drunkStep(dt); if (promil > 0.2 && w && !rest && now > hicAt) { if (hicAt) sound.hic(); hicAt = now + 14 + 34 * Math.random(); } if (burps && w && !rest && now > burpAt) { burps--; sound.burp(); burpAt = now + 9 + 15 * Math.random(); if (!burps) tell('sms.burp'); } radio.lit = settings.radio && !radio.broken; v1.copy(room.radio.group.position).sub(cam.position); sound.placeRadio(v1.length(), v1.normalize().dot(v2.set(1, 0, 0).applyQuaternion(cam.quaternion)) * 0.8, v1.dot(cam.getWorldDirection(v2)));
    if (phase !== 'title') { sound.breathe(tire); sound.motion(tool ? hv.length() : 0, w ? vb.length() : 0); }

    // ---- koji je alat u ruci ----
    const want = saw ? fist : douse ? jug : mix ? (mix.mode === 'water' ? jug : mix.mode === 'powder' ? ladle : mix.mode === 'stir' ? mixer : null) : rest ? rest.kind === 'food' ? eat && eat.mode !== 'idle' ? eat.mode === 'slice' ? picker : grasp : null : rest.kind === 'drink' ? grasp : rest.kind === 'smoke' ? fist : carry ? pinchy(carry.T.key) ? picker : carry.T.key === 'jug' ? hook : grasp : gem?.mode === 'wine' ? hook : gem && gem.mode !== 'idle' ? grasp : null : pick || nip || fish || dump ? picker : haul ? grab : lift ? (lift.t < 1.9 + lift.hold ? trowel : grab) : phase === 'title' ? film.act === 'spread' ? trowel : film.act === 'saw' ? fist : null : !w ? null : wiping || phase === 'wash' ? sponge : phase === 'spread' ? trowel : phase === 'place' ? sucker : phase === 'bed' && kneadOn ? sucker : phase === 'bed' || phase === 'knock' ? hammer : phase === 'grout' ? floatT : null;
    if (sponge === ragT && !dunk && !lay && want !== ragT && (want || !(wiping || phase === 'wash'))) dropRag(false); if (want !== tool) { if (tool === sucker && phase === 'bed') sound.suction(false); tool = want; arm.reset(); if (tool && phase !== 'title') { stow(); if (tool === sucker) sound.suction(true); else sound.pick(tool === trowel ? 'metal' : tool === sponge || tool === fist || tool === grab || tool === picker ? 'soft' : tool === mixer || tool === ladle ? 'metal' : 'rubber'); } prev.copy(hp); }
    // dok glava ne stigne na svoje mjesto, ruke nema u kadru; onda uđe odozdo zdesna
    if (entering && (isShot(phase) || blend >= 1 || Math.hypot(cam.position.x - body.x - lean3.x, cam.position.y - body.h - lean3.y, cam.position.z - body.z - lean3.z) < 0.09)) { entering = false; if (!isShot(phase)) { hp.set(clamp(body.x + right.x * 0.3 + fwd.x * 0.12, 0.1, 2.25), 0.3, clamp(body.z + right.z * 0.3 + fwd.z * 0.12, 0.15, HALL.end - 0.2)); prev.copy(hp); hv.set(0, 0, 0); } }
    for (const q of tools) q.root.visible = q === tool && !entering; arm.mesh.visible = !!tool && !entering;
    tileMesh.visible = phase === 'place' || phase === 'bed' || phase === 'report'; if (lift) { const rest = lift.t > 1.9 + lift.hold; trowel.glove.visible = !rest; if (rest) trowel.root.visible = true; if (lift.t > lift.hold + 4.65) { tileMesh.visible = false; } } else { trowel.glove.visible = true; if (phase !== 'spread') backTile.visible = false; } bits.group.visible = phase === 'bed' || phase === 'knock'; clips.draw((phase === 'place' || phase === 'bed' || phase === 'report' || !!nip) && !riding && !lift); level.root.visible = levelAxis > 0 && (phase === 'bed' || phase === 'report');

    if (!saw && !lift && !dunk && !haul && !rest && mix?.mode !== 'stir' && person.grip.k > 0) person.grip.k = Math.max(0, person.grip.k - dt * 4);
    rez.update(dt); if (phase === 'title') filmStep(dt); else if (saw) sawStep(dt); else if (lift) liftStep(dt); else if (haul) haulStep(dt); else if (nip) nipStep(dt); else if (fish) fishStep(dt); else if (dump) dumpStep(dt); else if (douse) douseStep(dt); else if (mix) mixStep(dt); else if (rest) { fitHand(); if (rest.kind === 'drink') drinkStep(dt); else if (rest.kind === 'gem') gemStep(dt); else if (rest.kind === 'food') eatStep(dt); else if (rest.kind === 'move') carryStep(dt); else smokeStep(dt); } else if (pick && (pick.cur || pick.queue.length || pick.auto && pick.parts.length)) { if (!pick.cur) nextShard(); pickStep(dt); }
    else if (tool) {
      const walking = Math.abs(kx) + Math.abs(kz) > 0.05; if (!looking) {
        if (phase === 'place') { if (walking) { if (park && ptr.over) keepTile(); park = false; } else if (!ptr.down) park = true; } if (park) { /* pločica čeka na mjestu */ } else if (ptr.over || ptr.down) { if (walking || keys.size || creep.lengthSq() > 1e-5 || follow.lengthSq() > 1e-5) setPos(); }
        // kružić vuče druga ruka: alat ostaje opušten ispred tijela
        else if (walking) { v2.set(body.x, 0, body.z).addScaledVector(fwd, 0.5).addScaledVector(right, 0.1); aimP.lerp(v2, damp(6)); aimP.x = clamp(aimP.x, 0.03, 2.3); aimP.z = clamp(aimP.z, 0.03, HALL.end - 0.2); }
      } if (blow) { aimP.x = blow.T.p.x; aimP.z = blow.T.p.z; if (now > blow.at) { const B = blow; blow = null; if (tool === hammer && !B.T.gone && Math.hypot(hp.x - B.T.p.x, hp.z - B.T.p.z) < 0.3) strike(B.power, B.T.p.x, B.T.p.z); } }
      if (miss && (help || !ptr.down || within(aimP.x, aimP.z))) { miss = false; ptr.t0 = now; if (ptr.down) nearNow(); } /* pokazivač je stigao u dohvat: potez kreće odavde */ else if (!miss && !help && ptr.down && !looking && scoopT < 0 && !dunk && (tool === trowel || tool === floatT || tool === sponge) && !within(aimP.x, aimP.z, 0.06)) { miss = true; tooFar(); } /* izašao je iz dohvata: alat ondje stane i digne se */
      kickStep(dt); const held3 = ptr.down && !miss, led = (tool === trowel || tool === floatT) && !help && scoopT < 0 && !dunk && !lay && !leave && !looking && (held3 || path.live), had = path.live;
      if (led && held3) { v1.set(aimP.x - base.x, 0, aimP.z - base.z).clampLength(0, span()); const px = base.x + v1.x, pz = base.z + v1.z; if (!path.live || path.id !== ptr.t0) { path.begin(ptr.t0, px, pz); stroked = false; } else path.add(px, pz, tool === trowel && settings.assist); }
      if (!led || !ptr.down && (path.left < 0.004 || now - ptr.t0 > 12)) path.live = false; if (had && !path.live && phase === 'spread' && !ptr.down) { coverage(); save(); }
      const press = (held3 && !looking) || kicks.length > 0 || path.live; goal.copy(aimP); if (path.live) { if (path.seated) path.step(dt); goal.x = path.x; goal.z = path.z; } if (tool === trowel && !help && scoopT < 0 && settings.assist) edgeGuide(goal); const cl = clumsy(job); if (cl && tool !== sucker) { goal.x += 0.0032 * cl * (Math.sin(now * 2.1) + 0.6 * Math.sin(now * 3.7 + 1)); goal.z += 0.0032 * cl * (Math.sin(now * 1.8 + 2) + 0.6 * Math.sin(now * 4.1)); }
      // dokle čovjek može dohvatiti s nagnutim trupom
      v1.set(goal.x - base.x, 0, goal.z - base.z); const onRadio = tool === hammer && !radio.broken && radio.under(aimP.x, aimP.z, 0.03) /* čekić cilja radio: ruka ide na njega odozgo, a do vrha dosegne dalje nego do poda */, far = span(onRadio ? radio.top : 0);
      // igrač se sam pomiče samo tipkama i kružićem; za rukom prilazi jedino majstor kad radi umjesto njega
      const lack = v1.length() - far * 0.9; let over = 0; push.set(0, 0, 0); pull.copy(drift);
      if (!help || walking || looking || keys.size) { drift.set(0, 0, 0); pull.set(0, 0, 0); follow.set(0, 0, 0); } else if (scoopT < 0 && !dunk && !back) {
        // dok radi, tijelo ide za rukom u oba smjera
        // uz zid cilj više ne bježi s kamerom, pa tijelo priđe do kraja, dok ruka stvarno ne dohvati
        const ex = clamp((0.16 - Math.min(aimP.x, 2.33 - aimP.x)) / 0.06, 0, 1), ez = clamp((0.16 - aimP.z) / 0.06, 0, 1), wx = Math.max(ex, ez * 0.75), wz = Math.max(ez, ex * 0.75);
        if (press) { pull.copy(v1).setLength(Math.max(0, lack)); if (lack > -0.02) { pull.x += drift.x * wx; pull.z += drift.z * wz; } }
      }
      pull.sub(drift); if (pull.length() < 0.003) pull.set(0, 0, 0); else pull.multiplyScalar(3.4).clampLength(0, 0.55);
      if (v1.length() > far) { const out = v1.length() - far; v1.setLength(press || help || onRadio ? far : far * (1 - 0.14 * Math.min(1, out / 0.15))) /* izvan dohvata ruka samo opušteno pokazuje smjer */; goal.x = base.x + v1.x; goal.z = base.z + v1.z; }
      if (scoopT < 0 && !radio.broken && tool !== sucker && !onRadio) radio.keepOut(goal, tool === trowel || tool === floatT ? 0.15 : 0.085, 0.07); if (scoopT < 0 && tool === trowel && clips.keepOut(goal, Math.cos(yaw), Math.sin(yaw), 0.14, 0.03)) over = Math.max(over, TOP + 0.024); if (scoopT < 0 && !dunk && tool === sponge) { const a = sponge.root.rotation.y; if (clips.keepOut(goal, Math.cos(a), -Math.sin(a), 0.075, 0.05, old.spots(), false)) over = Math.max(over, TOP + 0.024); }
      // koliko alat zauzima po x i z, pa toliko staje prije zida
      const [ax, az, ay] = tool === trowel ? [0.14, 0.035, yaw] : tool === floatT ? [0.122, 0.048, yaw] : tool === sponge ? [0.08, 0.055, sponge.root.rotation.y] : tool === hammer ? [0.035, 0.06, 0] : [0.05, 0.05, 0], cy = Math.abs(Math.cos(ay)), sy = Math.abs(Math.sin(ay)), wx = Math.max(0.045, cy * ax + sy * az), wz = Math.max(0.045, sy * ax + cy * az), foot = tool === sponge ? 0.095 : Math.min(0.075, ax);
      const walls = (p: THREE.Vector3) => { p.x = clamp(p.x, wx, 2.4 - wx); p.z = clamp(p.z, wz, HALL.end - wz); };
      let shelf = 0; if (scoopT < 0 && !dunk) {
        walls(goal); const sx = base.x + torso.x, sz = base.z + torso.z;
        for (const S of Object.values(solids)) {
          // predmet je čvrst: na nisku hrpu ruka se popne, a visoki obiđe
          if (onRadio && S === solids.radio) { over = Math.max(over, radio.top + 0.008); continue; }
          const round = S === solids.bucket || S === solids.water || S === solids.pot || S === solids.skip; if (S === solids.pipe || S.y1 < 0.03 || S === solids.radio) { if (S !== solids.radio) continue; } else { const d = flat(S, goal.x, goal.z) - foot; if (d < 0) { if (S.y1 < 0.12 && S !== solids.stack && S !== solids.glass) shelf = Math.max(shelf, S.y1 + 0.006); else { goal.x -= outward.nx * d; goal.z -= outward.nz * d; } } }
          // podlaktica prelazi iznad, a dok radiš tijelo se pomakne u stranu
          const dx = goal.x - sx, dz = goal.z - sz; let worst = 0, u = 0; for (let k = 2; k <= 9; k++) { const q = k / 10, d = 0.055 - flat(S, sx + dx * q, sz + dz * q); if (d > worst) { worst = d; u = q; } } if (worst <= 0) continue;
          const need = (S.y1 + 0.07 - base.y * (1 - u)) / Math.max(0.3, u); if (need <= goal.y) continue; if (press && !help && round) continue; /* uz kantu ruku u stranu odmakne clearArm */ if (press && help && S.y1 > 0.12) { flat(S, sx + dx * u, sz + dz * u); const k = Math.min(worst * 6, 0.6); push.x += outward.nx * k; push.z += outward.nz * k; } else if (need < 0.44) over = Math.max(over, need); else { const k = Math.max(0.2, u - 0.18); goal.x = sx + dx * k; goal.z = sz + dz * k; }
        }
      }
      if (scoopT < 0 && !dunk && (tool === trowel || tool === floatT)) { if (press && jam > now) over = Math.max(over, jamY); clearBlade(goal, null); if (!press) hurdle(goal, 0.15); }
      // tijelo klizi za rukom bez trzaja: brzina se postupno mijenja
      follow.lerp(pull, damp(5)); if (follow.lengthSq() > 1e-6) { const x0 = body.x, z0 = body.z; body.x += follow.x * dt; body.z += follow.z * dt; stayOut(); drift.x += body.x - x0; drift.z += body.z - z0; bob += Math.hypot(body.x - x0, body.z - z0); }
      if (press && help) push.add(aside); creep.lerp(push, damp(5)); if (creep.lengthSq() > 1e-6) { body.x = clamp(body.x + creep.x * dt, 0.25, 2.15); body.z = clamp(body.z + creep.z * dt, 0.72, HALL.knees); bob += creep.length() * dt; }
      const coming = press && !kicks.length && !stroked && (tool === trowel || tool === floatT || tool === sponge) && now - ptr.t0 < (path.live ? 1.3 : ptr.moved < 12 ? 2.2 : 0.4) && (Math.hypot(hp.x - (path.live ? goal : aimP).x, hp.z - (path.live ? goal : aimP).z) > (path.live ? 0.025 : 0.045) || help && aside.length() > 0.13 && now - ptr.t0 < 0.9); /* na početak poteza alat dođe zrakom, pa tek onda sjedne */ const low3 = tool === trowel ? 0 : TOP + 0.001; goal.y = Math.max(over, shelf, low3 + (press && !coming ? 0 : tool === trowel ? 0.032 : 0.028)); let stiffW = path.live ? 24 : press ? 17 : 13; if (scoopT < 0 && !dunk && !lay && !leave) { clearArm(goal, press && !coming, press); if (press && (tool === trowel || tool === floatT)) clearBlade(goal, null); }
      if (scoopT >= 0) {
        if (phase === 'grout') dipStep(dt); else if (bathing) bathStep(dt); else scoopStep(dt); stiffW = 16;
      }
      if (tool === hammer) goal.y = over > 0 || shelf > 0 ? Math.max(over, shelf) : radio.under(goal.x, goal.z, 0.03) ? radio.top : laid && !tileBroken ? Math.max(tileTop(goal.x, goal.z), laidAt(goal.x, goal.z) >= 0 ? TOP : 0.004) : TOP; if (tool === hammer) goal.y = Math.max(goal.y, onTop(goal.x, goal.z)); if (tool === sucker) goal.y = Math.max(over, 0.05);
      if (dunk) { dunkStep(dt); stiffW = 12; } else if (lay) { layStep(dt); stiffW = 13; } else if (leave) { if (tool === sponge && overRim()) stiffW = 12; else leave = false; }
      reach(goal, stiffW, dt); if (scoopT < 0 && !dunk && tool !== sponge) { const T = touching(hp.x, hp.z, foot * 0.8 + 0.014), ok3 = T && !T.on && !pinchy(T.key) && hp.y < T.p.y + T.h, dx3 = ok3 ? T.p.x - hp.x : 0, dz3 = ok3 ? T.p.z - hp.z : 0, in3 = (hv.x * dx3 + hv.z * dz3) / (Math.hypot(dx3, dz3) || 1) /* i kad ga alat samo okrzne, u punoj brzini ga sruši */, v = in3 > 0.12 ? Math.max(in3, Math.hypot(hv.x, hv.z) * 0.8) : 0; if (T && v > 0.35) { if (v > 0.75) hitThing(T, clamp(v * 0.5, 0.3, 0.9), hp.x, hp.z); else if (now > clinkAt) { clinkAt = now + 0.5; if (T.key === 'gablec') sound.paper(v); else sound.clink(v); } } }
      const open = dunk ? solids.water : scoopT >= 0 ? phase === 'grout' ? solids.pot : bathing ? solids.water : solids.bucket : null; eject(hp, hv, foot * 0.8, open && (scoopT >= 0 || flat(open, hp.x, hp.z) < -open.r * 0.4) ? open : undefined); if (!open) { const qx = hp.x, qz = hp.z; walls(hp); if (hp.x !== qx) hv.x = 0; if (hp.z !== qz) hv.z = 0; }
      if (scoopT < 0 && !dunk && (tool === trowel || tool === floatT)) clearBlade(hp, hv); if (scoopT < 0 && !dunk) hp.y = Math.max(low3 * (tool === trowel ? 1 : 0.5), hp.y);
      hp.x += 0.00012 * Math.sin(now * 31) + 0.0001 * Math.sin(now * 47); // sitno podrhtavanje ruke
      const mx = hp.x - prev.x, mz = hp.z - prev.z, dist = Math.hypot(mx, mz), sp = dist / dt, touchY = hp.y < low3 + 0.004, across = dist > 1e-5 ? (Math.cos(yaw) * mz - Math.sin(yaw) * mx) / dist : 0, dirS = Math.abs(across) < 0.2 ? (lean < 0 ? -1 : 1) : Math.sign(across); // list se naginje u smjeru poteza
      // zapešće ne može u svaki smjer: zakret alata je ograničen prema podlaktici
      const armYaw = Math.atan2(base.x - hp.x, base.z - hp.z), wristYaw = (v: number, lim: number) => { const c = clamp(v, -armYaw * 0.55 - lim, -armYaw * 0.55 + lim); return arm.flat > 0.35 ? clamp(c, -arm.yaw - 0.8, -arm.yaw + 0.6) : c; }; // alat se zakrene samo koliko dopušta zapešće
      if (!press) stroked = false; else if (!stroked && touchY && scoopT < 0) { stroked = true; course.c = Math.cos(2 * yaw); course.s = Math.sin(2 * yaw); } // potez kreće iz zatečenog okreta
      if (path.live && stroked && !path.seated) { path.seat += dt; path.seated = path.seat > 0.4 || Math.hypot(hp.x - goal.x, hp.z - goal.z) < 0.012; }
      { const q = phase === 'grout' && settings.assist && !help && working() && !busy() ? grout.stats() : null; const S4 = tapHere && phase === 'bed' && laid && !wiping && !levelAxis && !riding && !tileBroken && settings.assist && !help && working() && !busy() ? highSpot() : null; ring.visible = !!S4 || !!q && q.mean > 0.55 && q.min < 0.78; if (S4) { ring.position.set(S4[0], TOP + Math.max(0, tile.y - TILE.bed) + 0.004, S4[1]); ring.scale.setScalar(1 + 0.12 * Math.sin(now * 4)); } if (q && ring.visible) { ring.position.set(q.at[0], TOP + 0.004, q.at[1]); ring.scale.setScalar(1 + 0.12 * Math.sin(now * 4)); } }
      showFrames(); const finger = touch || ptr.touch; /* prst ne lebdi, pa se crta vidi stalno: gdje je gleter sada i dok vuče */ mark.visible = tool === trowel && settings.assist && (finger || !press && ptr.over) && !help && scoopT < 0 && !dunk && !leave && (finger || within(aimP.x, aimP.z)) && working() && !busy(); if (mark.visible) { mark.position.set(hp.x, climbed ? TOP + 0.002 : 0.006, hp.z); mark.rotation.y = -yaw; markMat.color.set(climbed ? 0xff7a1a : 0xffffff); }
      const byHand = handOn && scoopT < 0 && (tool === trowel || tool === floatT);
      if (scoopT < 0 && (tool === trowel || tool === floatT)) {
        wristStep(dt); // namješten okret lakat prati sam, pa granica zapešća ovdje ne treba
        // šaka je prirodna oko smjera podlaktice; za ostale okrete rame se nagne, a gleter se u zraku primi s druge strane
        armYaw3 = armYaw * 0.6; const mid = -armYaw * 0.6 - 0.38, to = wy - body.yaw;
        const aim3 = clamp(to, mid - 2.1, mid + 2.1), past = byHand ? aim3 - mid - 0.26 : 0; dip3 += (-clamp(Math.sign(past) * Math.max(0, Math.abs(past) - 0.8) * 0.45, -0.2, 0.2) - dip3) * damp(6);
        if (byHand) { const vm = Math.abs(aim3 - yaw) > 1.3 ? 8 : 4.5, v0 = clamp((aim3 - yaw) * 13, -vm, vm); yawV += clamp(v0 - yawV, -45 * dt, 45 * dt); yaw += yawV * dt; }
      }
      if (tool === trowel) {
        const contact = press && touchY && scoopT < 0; if (press && scoopT < 0 && hp.y < low3 + 0.013 && dist > 1e-5) plough(dt, sp); if (contact && load > 0.004) grime = Math.min(0.85, Math.max(grime, 0.3) + dist * 0.5); gunk.wet = Math.max(0, gunk.wet - dt * 0.05); gunk.amount = grime; gunk.update();
        if (contact && dist > 0.0003) {
          const kk = 1 - Math.exp(-dist * 24); if (!byHand) { const ty = along(mx, mz, dist, v => wristYaw(v, 1.0)); yawV += clamp((ty - yaw) * kk / dt - yawV, -45 * dt, 45 * dt); yawV = clamp(yawV, -4.5, 4.5); yaw += yawV * dt; } leanV += clamp(clamp((dirS - lean) * kk / dt, -11, 11) - leanV, -130 * dt, 130 * dt); lean = clamp(lean + leanV * dt, -1, 1); /* zapešće se okreće svojom brzinom, bez trzaja */
          still = 0; if (load > 0) covered = Math.max(covered, 0.01); { const l0 = load; load = adhesive.comb(prev.x, prev.z, hp.x, hp.z, yaw, angle * REST, load); const used = l0 - load; if (used > 0) { bedL += used; bedRatio += (loadRatio - bedRatio) * Math.min(1, used / bedL); } }
        } else if (contact && load > 0.02) {
          // zastaneš li s punim gleterom, ispod njega ostaje gruda
          still += dt; if (still > 0.35) { load = adhesive.pile(hp.x, hp.z, yaw, 0.32 * dt, load); covered = Math.max(covered, 0.01); }
        } else if (!press) { still = 0; adhesive.ride.a = adhesive.ride.b = 0; if (!byHand) yaw += (wristYaw(yaw, 0.7) - yaw) * damp(3); }
        // rijetko ljepilo curi s gletera i kad ga samo nosiš
        if (adhesive.runny > 0.1 && load > 0.05 && scoopT < 0) load = adhesive.pile(hp.x, hp.z, yaw, 0.03 * adhesive.runny * dt, load); adhesive.slump(dt);
        const inB = scoopT >= 0, ang0 = ang; ang += ((inB ? (scoopT > 1.45 && scoopGot >= 0 ? 106 : 80) : press ? angle : angle * 0.8) - ang) * damp(9); ang = clamp(ang, ang0 - 170 * dt, ang0 + 170 * dt); if (inB) { lean += (1 - lean) * damp(8); }
        if (!contact && scoopT < 0) { lean += (1 - lean) * damp(5); if (!byHand) { const ty = wristYaw(yaw, 1); yaw += (ty - yaw) * damp(8); yawV = 0; } leanV = 0; }
        const { a, b } = adhesive.ride; roll += ((inB ? -scoopRoll : Math.asin((a - b) / 0.28)) - roll) * damp(inB ? 14 : 20); const keep = hp.y; hp.y += contact ? (a + b) / 2 : 0; placeTrowel(yaw, ang, lean, load, roll); hp.y = keep; sound.scrape(contact ? still > 0.35 && load > 0.02 ? 0.12 : sp : 0, clamp(load / 0.16, 0, 1), 0, a && b ? 1 : a || b ? 0.45 : 0); if (contact) tire += dt * (0.012 + 0.035 * Math.min(1, sp));
      } else if (tool === sucker) {
        spinStep(dt);
        if (phase === 'bed') { /* pločicu vodi ruka koja je pritišće */ } else if (dropT < 0) { const kf = 1 - Math.exp(-Math.hypot(aimP.x - aimWas.x, aimP.z - aimWas.z) / 0.02); fit.x += (extX(tile.rot) - fit.x) * kf; fit.z += (extZ(tile.rot) - fit.z) * kf; aimWas.copy(aimP); tile.x = hp.x; tile.z = hp.z; clampTile(true); tile.y = hp.y; tile.ax += (clamp(-hv.x * 0.09, -0.07, 0.07) - tile.ax) * damp(10); tile.az += (clamp(-hv.z * 0.09, -0.07, 0.07) - tile.az) * damp(10); } else {
          const land = (rest: TilePose, over: boolean) => { Object.assign(tile, rest); adhesive.squeeze(tile); info = adhesive.info(tile); sound.setDown(); buzz(20); go('bed'); laid = true; riding = over; hits = 0; save(); };
          if (dropT === 0) commit = job.mode === 'it' ? { a: adhesive.save(), x: tile.x, z: tile.z, rot: tile.rot, ruined, loud: job.loud } : null;
          if (tip) {
            // prvo zvekne o rub susjedne, pa se prevali na ljepilo
            tip.t = Math.min(1, tip.t + dt / 0.17); const k = tip.t * tip.t, { from: a, to: b } = tip; tile.y = a.y + (b.y - a.y) * k; tile.ax = a.ax + (b.ax - a.ax) * k; tile.az = a.az + (b.az - a.az) * k; if (tip.t >= 1) { tip = null; land(b, true); }
          } else {
            dropT += dt; tile.y -= dt * 0.12; tile.x += (slide.x - tile.x) * damp(18); tile.z += (slide.z - tile.z) * damp(18); tile.rot += (slide.rot - tile.rot) * damp(18); tile.ax *= 0.85; tile.az *= 0.85; const rest = { ...tile }, over = bridge(rest, adhesive.corners(rest)); if (!over) adhesive.settle(rest);
            if (over) { if (tile.y <= TOP + Math.abs(tile.ax) * PIECE.hx + Math.abs(tile.az) * PIECE.hz) { sound.tap(0.3, 0.9); buzz(15); tip = { t: 0, from: { ...tile }, to: rest }; } } else if (tile.y <= rest.y) land(rest, false);
          }
        }
        sucker.root.position.set(tile.x, tile.y + TILE.thick, tile.z); sucker.root.rotation.set(-tile.az, tile.rot + gripS, tile.ax, 'YXZ');
      } else if (tool === hammer) {
        spinStep(dt);
        const hold = press && !nudged && phase === 'bed' ? clamp((now - ptr.t0) / 0.9, 0, 1) : 0; ui.power(ptr.x, ptr.y, hold);
        if (swingV > 0) { swing += (-0.03 - swing) * damp(60); swingV -= dt * 8; } else swing += (0.3 + hold * 0.75 - swing) * damp(hold ? 9 : 13);
        const raise = Math.max(0, swing) * 0.07; hammer.root.position.set(hp.x, hp.y + 0.0008 + raise, hp.z); hammer.root.rotation.y = twist(clamp(armYaw * 0.85, -0.7, 1.1), dt); hammer.swing.rotation.x = swing;
      } else if (tool === picker) { fingers(0.45, 0.4, 0, dt, 6); picker.root.position.copy(hp); picker.root.position.y += 0.03; picker.root.rotation.set(-0.12, twist(facing(hp.x, hp.z), dt), 0, 'YXZ'); sound.scrape(0, 0); } else if (tool === grab) { grab.root.position.copy(hp); grab.root.position.y += 0.03; grab.root.rotation.set(-0.12, twist(facing(hp.x, hp.z), dt), 0, 'YXZ'); sound.scrape(0, 0); } else if (tool === floatT) {
        const inP = scoopT >= 0, on = press && touchY && !inP, ty = sp > 0.04 ? along(mx, mz, dist, v => wristYaw(v, 0.8)) * clamp((Math.min(aimP.z, aimP.x - 0.07, 2.33 - aimP.x) - 0.07) / 0.13, 0, 1) : yaw; /* uz zid se gleter poravna s njim, pa rub dođe do kraja fuge */ if (!inP && !byHand) { yaw += (ty - yaw) * damp(7); yawV = 0; }
        // guma se nagne tako da masa ostane ispred ruba; u zraku je okrenuta prema igraču da se vidi koliko je još ima
        const side = on && sp > 0.03 ? Math.sign(-Math.sin(yaw) * hv.x + Math.cos(yaw) * hv.z) || 1 : on ? -Math.sign(gTilt) || 1 : 1, nx3 = side * Math.sin(yaw), nz3 = -side * Math.cos(yaw), room3 = Math.min(nz3 < -0.01 ? (hp.z - 0.036) / -nz3 : 9, nx3 < -0.01 ? (hp.x - 0.05) / -nx3 : nx3 > 0.01 ? (2.35 - hp.x) / nx3 : 9), most = Math.asin(clamp(room3 / 0.058, 0.1, 1)); /* uza zid se gleter mora položiti, inače bi šaka ušla u zid */ const want3 = -side * Math.min(most, (on ? Math.min(gAngle, 62) : 30 + 38 * clamp(grout.load / 0.04, 0, 1)) * REST * (inP ? 0.7 : 1)); gTiltV += clamp(clamp((want3 - gTilt) * (on ? 1 - Math.exp(-dist * 45 - dt * 3) : damp(7)) / dt, -6, 6) - gTiltV, -70 * dt, 70 * dt); gTilt += gTiltV * dt; roll += ((inP ? -scoopRoll : 0) - roll) * damp(14);
        if (on && dist > 0.0003) { const n = Math.ceil(dist / 0.005); for (let i = 1; i <= n; i++) grout.float(prev.x + mx * i / n, prev.z + mz * i / n, yaw, mx / n, mz / n, gAngle, side, Math.abs(gTilt)); gTurn += dist * 1.6; gBias *= Math.exp(-dist * 9); tire += dt * 0.012 * Math.min(1, sp); }
        floatT.mass(grout.load, gTilt, gTurn, gBias); floatT.root.position.copy(hp); floatT.root.position.y += 0.0475 * Math.abs(Math.sin(gTilt)) + (inP ? 0 : 0.0012); floatT.root.rotation.set(gTilt, -yaw, roll, 'YXZ');
        sound.scrape(on ? sp : 0, clamp(grout.load / 0.08, 0, 1), 1, steepness(gAngle));
      } else if (tool === sponge) {
        if (press && touchY && dist > 0.0003) {
          const n = Math.ceil(dist / 0.015); for (let i = 1; i <= n; i++) { const x = prev.x + mx * i / n, z = prev.z + mz * i / n; const was = grout.dirt; if (phase === 'wash') grout.sponge(x, z, dist / n, skin.touch); else grout.dirt = Math.min(1, grout.dirt + adhesive.wipe(x, z, dist / n, clamp((age - 200) / 160, 0, 1) * (help ? 0.25 : 1), grout.dirt * (help ? 0.4 : 1), skin.touch) * (help ? 2.5 : 7)); /* Štef pritisne jače i okreće čistu stranu */ grout.dirt = Math.min(1, grout.dirt + 0.16 * wipeFat(dist / n)); skin.soakUp(grout.dirt - was); }
          // vlažan trag koji se brzo osuši
          trail += dist; if (trail > 0.035) { trail = 0; const gy = groundAt(hp.x, hp.z); if (gy >= TOP - 0.001) water.spot(hp.x, gy + 0.0012, hp.z, 0.052 + 0.02 * Math.random(), 0.05 + 0.13 * soak, 5 + 9 * soak); soak = Math.max(sponge === ragT ? Math.min(soak, 0.1) : 0.24, soak - 0.004); }
        }
        // mokra spužva kaplje čim nije iznad kante
        if (!dunk && soak > 0.3 && !press) { dripT += dt * (soak - 0.27) * 11; if (dripT > 1) { dripT = Math.random() * 0.5; soak -= 0.011; water.drop(hp.x + (Math.random() - 0.5) * 0.12, hp.y - 0.001, hp.z + (Math.random() - 0.5) * 0.07, hv.x * 0.6, 0, hv.z * 0.6, 0.0017 + 0.001 * Math.random()); } }
        armYawS = armYaw * 0.6; skin.wet = soak; skin.tint = phase === 'wash' ? 1 : 0;
        if (!dunk && skin.wring > 0) { skin.wring = Math.max(0, skin.wring - dt * 2.4); skin.twist *= Math.exp(-dt * 14); } /* pusti je i polako se raširi */
        const rollS = 0.62 * skin.twist; sponge.root.position.set(hp.x, hp.y + 0.068 * (1 - Math.cos(rollS)), hp.z); sponge.root.rotation.order = 'YXZ'; sponge.root.rotation.set(rollS, twist(dunk ? body.yaw + armYaw * 0.12 * (1 - skin.wring) + 0.3 * skin.wring : armYaw * 0.6 * clamp((Math.min(hp.x, 2.4 - hp.x, hp.z) - 0.085) / 0.09, 0, 1), dt), 0.03 * Math.sin(now * 3)); sound.scrape(press ? sp : 0, 0, 2);
      }
      prev.copy(hp);
    } else sound.scrape(0, 0);

    tilePulse *= Math.exp(-dt * 30); if (!lift) tileMesh.position.set(tile.x, tile.y + TILE.thick / 2 - tilePulse * 0.0006, tile.z); if (!lift) tileMesh.rotation.set(-tile.az, tile.rot, tile.ax, 'YXZ');
    tileShade.value.set(tile.x, tile.z, tile.rot, tileMesh.visible && (!lift || !lift.peeled) && !pick ? tile.y : -1);
    if (levelAxis) { const c = Math.cos(levelPos.rot - tile.rot), s = Math.sin(levelPos.rot - tile.rot), along = tile.ax * c - tile.az * s; level.root.position.set(levelPos.x, tileTop(levelPos.x, levelPos.z) > 0 ? tileTop(levelPos.x, levelPos.z) : tile.y + TILE.thick, levelPos.z); level.root.rotation.set(0, levelPos.rot, along, 'YXZ'); level.setTilt(along); }
    if (tool) {
      tool.root.updateMatrixWorld(true); tool.glove.getWorldPosition(v2);
      // trup se naginje onoliko koliko ruci nedostaje
      v1.copy(v2).sub(base); const need = clamp(v1.length() - (phase === 'title' ? 0.62 : 0.6), 0, phase === 'title' ? 0.42 : LEAN); v1.setLength(need); if (phase !== 'title') { trowel.range[0] = scoopT < 0 && !lift && tool === trowel ? (yaw + armYaw3 > 0.5 ? 0.42 : -0.3) : -1.1; if (tool === trowel || tool === floatT) v1.addScaledVector(right, scoopT < 0 && !lift ? dip3 : 0); torso.lerp(v1, damp(9)); v1.copy(v2).sub(base).sub(torso); const lack = v1.length() - 0.622; if (lack > 0) torso.add(v1.setLength(lack)).clampLength(0, LEAN); } else torso.copy(v1); arm.solve(tool, shoulder.copy(base).add(torso), right, dt);
    } else torso.multiplyScalar(1 - damp(4));
    person.root.visible = w && !entering; if (tool && (!w || entering)) arm.skin(null); if (w) person.update(eye.copy(cam.position).sub(lean3), tool && !entering ? arm : null, fwd, right, dt, cam.quaternion, torso); person.head.position.add(lean3);

    if (phase !== 'title') {
      if (goldSay && w) { goldSay = false; eggs.say('egg.gold'); } hud(); if (say.till > now && w && note.till < now) ui.hint = say.text; ui.eye((touch || ptr.touch) && working(), eyeOn, t('btn.eye')); radioMenu(); if (!busy() && w && ptr.over && !ptr.down) { const Z = phase === 'place' ? null : overThing(ptr.x, ptr.y), B = phase === 'place' || Z ? null : bucketAt(ptr.x, ptr.y), F = !Z && !B && !!overLoose(ptr.x, ptr.y); if (F) ui.hint = t('hint.fish'); else if (!Z && !B && overHeap(ptr.x, ptr.y)) ui.hint = t('hint.shards'); canvas.style.cursor = Z || F ? 'grab' : B ? 'grab' : ''; if (Z) ui.hint = t(Z === 'btl' ? 'hint.drink' : Z === 'cigs' ? 'hint.smoke' : Z === 'gablec' ? 'hint.food' : Z === 'beer' ? 'hint.beer' : Z === 'slices' ? 'hint.slices' : Z === 'krpa' ? rag.burning ? 'fire.on' : 'hint.rag' : 'hint.gem'); if (B) ui.hint = t(B === PROPS.skip ? skip.count ? 'hint.skipFull' : 'hint.skip' : B === PROPS.pot ? phase === 'grout' ? 'hint.pot' : 'hint.bucket' : B === PROPS.water ? wiping || phase === 'wash' ? 'hint.bucketRinse' : phase === 'spread' ? 'hint.bucketWash' : 'hint.bucket' : phase === 'spread' && !wiping ? 'hint.bucketScoop' : 'hint.bucket'); } else canvas.style.cursor = haul || carry ? 'grabbing' : '';
      callStep(w, dt); if (call) smsAt = Math.max(smsAt, now + 12);
      if (w && now > smsAt && hello) { hello = welcome = false; tell('sms.old'); } else if (w && now > smsAt && welcome) { welcome = false; tell('sms.back'); } else if (w && now > smsAt) { if (phase === 'spread' || phase === 'place' || phase === 'bed' || phase === 'grout' || phase === 'wash') { ui.sms(Math.random() < 0.55 ? inbox.next(job.mode === 'it' ? 'sms.it' : 'sms.pro', `sms.${phase}`) : inbox.next(`sms.${phase}`, 'sms.any')); sound.ding(); } smsAt = now + lull(); }
      if (now > saveAt && !ptr.down) { save(); saveAt = now + 15; }
    }
    // autofokus prati ruku
    const fp = phase === 'title' ? film.act === 'spread' ? hit.set(1.0, 0, Math.max(0.6, hp.z - 0.06)) : film.act === 'saw' ? hit.set(1.16, 0.05, clamp(hp.z - 0.02, 2.4, 2.7)) : hit.set(0.36, 0.13, 1.2) : isShot(phase) ? hit.copy(shots[phase].l) : tool ? hit.copy(hp) : null;
    if (fp) { cam.getWorldDirection(v2); let fd = v1.copy(fp).sub(cam.position).dot(v2); const seen = fd > 0.12 && v1.lengthSq() < fd * fd * 2.2; if (!seen) fd = v2.y < -0.05 ? Math.min(2.4, cam.position.y / -v2.y) : 1.6; /* ruka izvan kadra: izoštri ono što se gleda */ /* kad se gleda kroz prozor, oštro je dvorište, a okvir je mekan */ const wq = (WINDOW.frameX - cam.position.x) / Math.min(-1e-3, v2.x), wy4 = cam.position.y + v2.y * wq, wz4 = cam.position.z + v2.z * wq; outside += ((!seen && !rest && v2.x < -0.3 && wy4 > WINDOW.y0 - 0.12 && wy4 < WINDOW.y1 + 0.2 && wz4 > WINDOW.z0 - 0.15 && wz4 < WINDOW.z1 + 0.15 ? 1 : 0) - outside) * damp(3); fd += (5.2 - fd) * outside; fd = Math.max(0.15, fd); post.focus += (fd - post.focus) * damp(5); } post.aperture = ca + (0.011 - ca) * outside; dm.uniforms.uT.value = now;
    post.render(scene, cam, now); if (people.cast.on) { people.cast.setScene({ n: Math.min(wanted, nth()), of: wanted, mode: job.mode, say: phase, radio: heard(), vol: settings.volume }); if (phase !== 'title') people.cast.frame(performance.now()); }
  };
  resting = () => !!document.querySelector('#boot') || phase === 'title' && !ui.open && !people.cast.on;
  adhesive.clear(); prev.copy(from); hp.copy(from); canSave = await write('settings', settings);
  ui.showTitle(!!saved, title); sound.allow = !!settings.consent; if (settings.consent === 'all') void countVisit(() => ui.setCount(visits()));
  const chosen = settings.consent ? Promise.resolve() : ui.ask(l => { settings.lang = l; setLang(l); settingsChanged(); });
  // teksture su se dotad prevele u pozadini
  ui.progress(0.24, 'load.tex'); await compiled(renderer, k => ui.progress(0.24 + 0.24 * k)); await forge.finish(k => { ui.progress(0.48 + 0.07 * k); return paint(); });
  // odrazi: prostorija snimljena sa svojim vlastitim svjetlom, bez alata i igrača. Prazna snimka na početku daje materijalima konačan oblik, pa se prevode samo jednom.
  ui.progress(0.55, 'load.light');
  const cubeRT = new THREE.WebGLCubeRenderTarget(low ? 256 : 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cube = new THREE.CubeCamera(0.05, 90, cubeRT); cube.position.copy(ENV_POS); cube.updateMatrixWorld(true);
  const pm = new THREE.PMREMGenerator(renderer); cube.update(renderer, new THREE.Scene()); scene.environment = pm.fromCubemap(cubeRT.texture).texture; await paint();
  renderer.setRenderTarget(cubeRT, 0); renderer.compile(scene, cam); renderer.setRenderTarget(null); post.compile(); await paint();
  await compiled(renderer, k => ui.progress(0.56 + 0.34 * k));
  const unlit = scene.children.filter(o => o.visible && !shell.has(o)); for (const o of unlit) o.visible = false; const tileWas = tileMesh.visible; tileMesh.visible = false;
  for (let i = 0; i < 2; i++) { cube.update(renderer, scene); scene.environment = pm.fromCubemap(cubeRT.texture).texture; ui.progress(0.92 + 0.03 * i); await paint(); }
  for (const o of unlit) o.visible = true; tileMesh.visible = tileWas; pm.dispose(); cubeRT.dispose();
  frame(performance.now(), true); ui.progress(1); await paint(); ui.loaded(); void Promise.all([net.start(), chosen]).then(() => people.arrive());
  let auto = true; rescue = () => { auto = false; if (phase !== 'title') save(); }; const loop = (ms: number) => { if (auto && !dead && !ui.covered) frame(ms); requestAnimationFrame(loop); }; requestAnimationFrame(loop);

  if (import.meta.env.DEV) Object.assign(window, { K: { get call() { return call; }, ringNow: () => { callAt = 0; }, get callAt() { return callAt - now; }, net, people, path, mark, goal, aside, get climbed() { return climbed; }, get stroked() { return stroked; }, get isBusy() { return busy(); }, smashOwn: (x: number, z: number, p: number) => { if (shards) smash(shards, x, z, p, 0.12); }, film, FILM, filmCut, tryWipe: () => { startHelp(); if (help) help.run = wipeUp(); }, rez, startSaw, get saw() { return saw; }, get sawn() { return sawn; }, get hits() { return hits; }, set laid(v: boolean) { laid = v; }, get kneadOn() { return kneadOn; }, needCut, startHelp, stopHelp, get help() { return help; }, get info() { return info; }, skip, breakTile, tileNow: tile, startDump, pickAll: () => { for (const q of pick?.parts ?? []) if (pick!.cur?.m !== q.m && !pick!.queue.includes(q.m)) pick!.queue.push(q.m); }, get pickOn() { return !!pick; }, get dump() { return dump; }, heapAt, tipped, hv, get wanted() { return wanted; }, set wanted(v: number) { wanted = v; }, PIECE, TARGET, LAID, poses, room, shots, nextPiece, toGrout, arrange, setFloor, floorSync, freshPiece, openSpot, bits, get hurt() { return { levelHurt, levelGone, dents }; }, levelPos, readLevel, setLevel, homed, get park() { return park; }, get dropT() { return dropT; }, picker, get pickT() { return pick?.cur?.t ?? -1; }, turnHand, holdHand, get wrist() { return { on: handOn, wy, now: wrNow() / REST, yaw }; }, set wy(v: number) { handOn = true; wy = v * REST; }, set lean(v: number) { lean = v; }, undo, runTest, green, tests, setJob, get job() { return job; }, get ruined() { return ruined; }, report, finish, grasp, eggs, mortar, pot, dip, get gAngle() { return gAngle; }, set gAngle(v: number) { gAngle = v; }, get gTilt() { return gTilt; }, get yaw() { return yaw; }, get scoopT() { return scoopT; }, get roll() { return roll; }, drift, trowel, mixer, jug, ladle, fist, cig, lighter, btl, startMix, endMix, startPick, startRest, bar, things, startCarry, hitThing, landing, placeThings, gemGo, get gem() { return gem; }, food, rag, ragT, takeRag, layRag, startDouse, other, get fish() { return fish; }, startFish, fishWash, fishPut, inBed, overLoose, loose, bathe, get grime() { return grime; }, set grime(v: number) { grime = v; }, solids, flat, get lay() { return lay; }, get douse() { return douse; }, get wiper() { return sponge === ragT ? 'krpa' : 'spužva'; }, skinNow: () => skin, eatGo, endEat, get eat() { return eat; }, get burps() { return burps; }, get carry() { return carry; }, clips, old, takeTile, startNip, kickNext, kicks, get nip() { return nip; }, get promil() { return promil; }, set promil(v: number) { promil = v; }, hook, smoke, rubble, get mix() { return mix; }, get rest() { return rest; }, get pick() { return pick; }, get gone() { return gone; }, get hold() { return { park, two, off, fit, dropT }; }, set tire(v: number) { tire = v; }, set loadRatio(v: number) { loadRatio = v; consistency(); }, adhesive, grout, tile, post, sun, scene, cam, go, title, strike, scoop, drop, measure, aimP, hp, ptr, body, torso, arm, person, backTile, radio, sound, settings, useRadio, inbox, water, skin, rinse, startHaul, get haul() { return haul; }, PROPS, get dunk() { return dunk; }, get soak() { return soak; }, startLift, get lift() { return lift; }, get stress() { return stress; }, ui, tools: { trowel, hammer, sucker, floatT, sponge, level }, get s() { return { phase, load, angle, age, covered, thin, info, hits, scale, scoopT, loadRatio, bedRatio, now, low, ruined, tire, levelBroken, broken: !!tileBroken, mess: adhesive.mess(), dirt: grout.dirt }; }, set levelAxis(v: number) { levelAxis = v; Object.assign(levelPos, { x: tile.x, z: tile.z, rot: tile.rot }); }, set age(v: number) { age = v; }, set load(v: number) { load = v; }, set angle(v: number) { angle = v; }, set wiping(v: boolean) { wiping = v; },
    /** Za testiranje: ručno odvrti n kadrova. */ run(n: number, dt = 16.7) { auto = false; for (let i = 0; i < n; i++) frame(last + dt, true); }, set auto(v: boolean) { auto = v; last = performance.now(); } } });
}
/** Preglednik zna danima držati staru stranicu. Dok se igra učitava, i kad se igrač vrati na otvorenu početnu, pita server za najnoviju i, ako je izašla nova verzija, jednom se osvježi. Usred posla nikad. */
let resting = () => !!document.querySelector('#boot'), checked = Date.now();
const newest = async () => {
  const mine = import.meta.url.split('/').pop()!.split('?')[0], now = (await (await fetch(location.href.split('#')[0], { cache: 'reload' })).text()).match(/assets\/(index-[\w-]+\.js)/)?.[1];
  if (now && now !== mine && resting() && sessionStorage.getItem('nova') !== now) { sessionStorage.setItem('nova', now); location.reload(); }
};
if (import.meta.env.PROD) { void newest().catch(() => {}); document.addEventListener('visibilitychange', () => { if (document.hidden || Date.now() - checked < 6e5) return; checked = Date.now(); void newest().catch(() => {}); }); }
main().catch(e => { console.error(e); if (!failed) bootFail(t('load.err')); });
