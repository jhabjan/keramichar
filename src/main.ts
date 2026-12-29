import * as THREE from 'three';
import './style.css';
import { Adhesive, BACK, FIELD } from './adhesive.ts';
import type { TilePose } from './adhesive.ts';
import { Arm } from './arm.ts';
import { Body } from './body.ts';
import { Sound } from './audio.ts';
import { countVisit, visits } from './counter.ts';
import { FULL_FLOAT, Grout, steepness } from './grout.ts';
import { Pot } from './pot.ts';
import { current, list, num, onLang, setJargon, setLang, t } from './i18n/index.ts';
import { CELLS, EDGE_GAP, HALL, LAID, PIECE, PROPS, START, TARGET, TILE, TO_LAY, cellD, cellW, colOf, laidAt, laidCount, rowOf, setFloor, tileCenter } from './layout.ts';
import { BEAM_GLSL, bucketAO, ENV_POS, loadLightmaps, makeSun, patchChunks, tileHalf, tileShade } from './lighting.ts';
import { Post } from './post.ts';
import { Eggs } from './eggs.ts';
import { Radio } from './radio.ts';
import { Water } from './water.ts';
import { FULL, IDEAL, Mortar } from './mortar.ts';
import { Smoke, makeCig, makeLighter } from './smoke.ts';
import { eject, flat, outward, refresh, solids } from './solid.ts';
import { buildRoom, tileGeometry } from './room.ts';
import type { Tex } from './room.ts';
import { persist, read, remove, write } from './save.ts';
import type { SaveGame, Settings } from './save.ts';
import { TextureForge, compiled, redrawLabels } from './textures.ts';
import type { SurfName } from './textures.ts';
import { SMALLEST, inPoly, pieceAt, pieces, shatter, split } from './shards.ts';
import type { Broken } from './shards.ts';
import { Hand, makeBottleHand, makeGrasp, makeFloat, makeGrab, makePinch, makeJug, jugTilt, makeMixer, makeScoop, makeHammer, makeLevel, makeSponge, makeSucker, makeTrowel } from './tools.ts';
import type { Dent } from './tools.ts';
import { Debris } from './debris.ts';
import type { Tool } from './tools.ts';
import { bridge, ledge } from './bridge.ts';
import { UI, bootFail } from './ui.ts';
import { Inbox } from './inbox.ts';
import { DEADLINE, DRY, LIMITS, byStore, career, clumsy, friday, groutDue, interest, nextJob, nextTile, pickAsk, rank, weekday } from './modes.ts';
import type { Career, Mode } from './modes.ts';
import { ORDER, STATIONS } from './stations.ts';
import type { Btn } from './ui.ts';

type Phase = 'title' | 'spread' | 'place' | 'bed' | 'report' | 'grout' | 'wash' | 'done';
const TOP = TILE.bed + TILE.thick, REST = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const buzz = (ms: number) => { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(ms); };
const mm = (v: number, d = 1) => num(v * 1000, d);

/** Pusti preglednik da iscrta napredak; ne čeka ako je kartica u pozadini. */
const paint = () => new Promise<void>(r => { const t = setTimeout(r, 80); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); r(); })); });

async function main() {
  const inbox = new Inbox();
  const settings: Settings = { lang: null, sound: true, radio: true, assist: true, pad: true, grab: true, station: 'max', ...(await read<Settings>('settings')) };
  if (settings.lang) setLang(settings.lang); else document.documentElement.lang = current();
  const ui = new UI(), sound = new Sound(); sound.on = settings.sound; sound.radio = settings.radio; sound.station = settings.station; ui.padOn = settings.pad;
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); } catch { ui.fail(t('load.gl')); return; }
  ui.progress(0.02); await paint();

  // ---- kvaliteta prema uređaju ----
  const touch = matchMedia('(pointer: coarse)').matches, low = touch || Math.min(screen.width, screen.height) < 700;
  const texSize = low ? 1024 : 2048;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.BasicShadowMap; renderer.toneMapping = THREE.NoToneMapping;
  patchChunks(low);
  const light = loadLightmaps(k => ui.progress(0.02 + 0.1 * k)), forge = new TextureForge(renderer);
  const world: Record<SurfName, [number, number]> = { concrete: [1.5, 1], plaster: [1.7, 1], tile: [0.9, 1], mortar: [0.31, 0.5], steel: [0.25, 0.5], wood: [0.2, 0.5], knit: [0.11, 0.5], jersey: [0.11, 0.5], rubber: [0.14, 0.5], card: [0.4, 0.5] };
  const tex = {} as Tex;
  for (const k of Object.keys(world) as SurfName[]) { tex[k] = forge.make(k, texSize * world[k][1], world[k][0]); }
  forge.compile(); const lm = await light; ui.progress(0.12, 'load.room'); await paint();

  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1, 0.03, 12);
  const room = buildRoom(tex, lm, low); scene.add(room.group);
  const sun = makeSun(low ? 1536 : 3072); scene.add(sun, sun.target);
  const adhesive = new Adhesive(low ? 400 : 640, low ? 200 : 400, lm.floor, tex.mortar); scene.add(adhesive.mesh);
  const grout = new Grout(lm.floor, tex.mortar, low); scene.add(grout.group);
  let glaze = room.tileMats[PIECE.i]; const hidden = new THREE.MeshBasicMaterial({ visible: false });
  const tileMesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(tileGeometry(), glaze); tileMesh.castShadow = tileMesh.receiveShadow = true; scene.add(tileMesh);

  tileMesh.visible = false; const shell = new Set(scene.children); ui.progress(0.15); await paint();

  // ---- alati ----
  const hand = new Hand(tex, low), trowel = makeTrowel(tex, hand, room.mortarMat, low), hammer = makeHammer(tex, hand), sucker = makeSucker(hand), level = makeLevel(tex), grab = makeGrab(hand), picker = makePinch(hand, low), jug = makeJug(hand), ladle = makeScoop(tex, hand), mixer = makeMixer(tex, hand), fist = makeBottleHand(hand), grasp = makeGrasp(hand);
  const floatT = makeFloat(tex, hand, grout.paste), sponge = makeSponge(hand, tex, low);
  const tools: Tool[] = [trowel, hammer, sucker, floatT, sponge, grab, picker, jug, ladle, mixer, fist, grasp];
  for (const q of tools) { scene.add(q.root); q.root.visible = false; }
  const pot = new Pot(tex, grout.paste, low); scene.add(pot.group); const mortar = new Mortar(room.mortarMat); room.bucket.add(mortar.mesh); scene.add(mortar.grains, mortar.puffs, mortar.stream, mortar.powder); const smoke = new Smoke(); scene.add(smoke.points); const cig = makeCig(), lighter = makeLighter(); cig.root.visible = lighter.root.visible = false; scene.add(cig.root); lighter.root.position.y = 0.022; fist.root.add(lighter.root);
  const arm = new Arm(hand.sleeve); scene.add(arm.mesh); const person = new Body(tex, hand, low); scene.add(person.root); const radio = new Radio(room.radio), water = new Water(low); water.addTo(scene); water.onDrip = (w, r) => { sound.drip(w, r); if (w === 'floor' && water.fallen > 24) { water.fallen = -200; ui.sms(inbox.next('sms.drip')); smsAt = now + 20; } };
  scene.add(level.root); level.root.visible = false;

  // prašina vidljiva samo u snopu
  const dn = low ? 350 : 1100, dp = new Float32Array(dn * 3); for (let i = 0; i < dn; i++) { dp[i * 3] = Math.random() * 1.7; dp[i * 3 + 1] = Math.random() * 1.6; dp[i * 3 + 2] = 0.1 + Math.random() * 1.4; }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uS: { value: 1 } },
    vertexShader: `uniform float uT,uS; varying float vA; ${BEAM_GLSL} void main(){ vec3 p=position; float k=fract(sin(dot(position,vec3(12.9,78.2,37.7)))*43758.5); p+=vec3(sin(uT*.11+k*40.),sin(uT*.07+k*70.)*.7-.2*fract(uT*.01+k),cos(uT*.09+k*55.))*.09; vec4 m=viewMatrix*vec4(p,1.); vA=inBeam(p)*(.25+.75*k)*smoothstep(.12,.35,-m.z); gl_Position=projectionMatrix*m; gl_PointSize=min(uS*(.0007+.0011*k)/-m.z,7.); }`,
    fragmentShader: 'varying float vA; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(1.,.88,.68)*3.4*vA*smoothstep(.5,.1,d),1.); }' });
  const dust = new THREE.Points(dg, dm); dust.frustumCulled = false; scene.add(dust);

  const post = new Post(renderer, low); post.lift = low ? 1.7 : 1.15; post.vignette = low ? 0.22 : 0.36; /* mali ekran, često i vani na suncu: tamno se teže vidi */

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
  const bits = new Debris(); scene.add(bits.group); let levelHurt = 0, levelGone = false; const dents: Dent[] = [], laidHurt = new Map<number, number>();
  const newLevel = () => { levelBroken = levelGone = false; levelHurt = 0; dents.length = 0; level.bend(dents, 2); level.setBroken(false); bits.clear(); };
  // tko kleči: majstor ili IT-jevac
  let job: Career = career('pro'), tireWas = 0.1; const setJob = (c: Career) => { job = c; setJargon(c.mode === 'it'); };
  /** Stanje prije spuštanja pločice, za Ctrl+Z. */
  let commit: { a: ReturnType<typeof adhesive.save>; x: number; z: number; rot: number; ruined: number; loud: number } | null = null;
  // unit testovi vrijede samo dok pločica leži točno kako je izmjerena
  const seen: { sig: string; v: number }[] = [{ sig: '', v: 9 }, { sig: '', v: 9 }];
  const tests: ({ sig: string; ok: boolean } | null)[] = [null, null], sig = () => `${tile.ax.toFixed(6)} ${tile.az.toFixed(6)} ${tile.x.toFixed(5)} ${tile.z.toFixed(5)}`, green = () => tests.filter(q => q?.ok && q.sig === sig()).length;
  const tell = (pool: Parameters<typeof inbox.next>[0]) => { ui.sms(inbox.next(pool)); sound.ding(); smsAt = now + 20; };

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
  /** Oko se privikne na dio sobe u koji sunce ne dopire. */
  const dusk = () => { const all = phase === 'grout' || phase === 'wash', k = clamp((Math.hypot((all ? hp.x : TARGET[0]) - 0.95, ((all ? hp.z : TARGET[1]) - 0.6) * 0.8) - 0.25) / 0.75, 0, 1); return 0.78 + 0.7 * k * k * (3 - 2 * k); };
  /** Gdje majstor kleči: uvijek na još praznom betonu, pa se s redovima povlači unatrag prema hodniku. */
  const free = (k: 'work' | 'grout') => { const [x, z] = TARGET; return k === 'work' ? { x: clamp(x + 0.086, 0.3, 2.02), z: z + 0.589, h: 0.72, at: [x + 0.016, z - 0.031] } : { x: 0.98, z: z + 0.509, h: 0.86, at: [0.95, z - 0.191] }; };
  const stayOut = () => {
    for (const [o, r] of [[PROPS.bucket, 0.36], [PROPS.water, 0.32], [PROPS.pot, pot.group.visible ? 0.33 : 0], [PROPS.stack, 0.4], [PROPS.bag, 0.4]] as const) { const dx = body.x - o.x, dz = body.z - o.z, d = Math.hypot(dx, dz); if (d < r && d > 1e-4) { body.x = o.x + dx / d * r; body.z = o.z + dz / d * r; } }
    body.x = clamp(body.x, 0.25, 2.15); body.z = clamp(body.z, 0.72, HALL.knees);
  };
  /** Koliko se tijelo primaknulo za ispruženom rukom, i kojom brzinom to upravo čini. Kad se ruka vrati, vrati se i tijelo. */
  const sway = new THREE.Euler(), drift = new THREE.Vector3(), follow = new THREE.Vector3(), pull = new THREE.Vector3();
  const stand = (k: 'work' | 'grout') => { drift.set(0, 0, 0); follow.set(0, 0, 0); const f = free(k), dx = f.at[0] - f.x, dz = f.at[1] - f.z; Object.assign(body, { x: f.x, z: f.z, h: f.h, yaw: Math.atan2(-dx, -dz), pitch: -Math.atan2(f.h, Math.hypot(dx, dz)) }); };
  const isShot = (p: Phase): p is keyof typeof shots => p in shots;
  const camQ = new THREE.Quaternion(); let blend = 1, entering = false; cam.position.copy(shots.title.p); cam.lookAt(shots.title.l); camQ.copy(cam.quaternion); let cf = 38, ca = 0.011;

  const save = () => {
    if (phase === 'title') return;
    const g: SaveGame = { v: 2, at: Date.now(), phase: phase === 'report' ? 'bed' : phase, adhesive: adhesive.save(), career: { ...job }, levelBroken, radioBroken: radio.broken, buckets: spots(), mortar: { p: mortar.p, w: mortar.w, mixed: mortar.mixed }, bedRatio, loadRatio, gone: [...gone], rubble: { ...heapAt, list: rubbleList }, drunk, stubs: stubs.flat(), tileBroken, laidBroken: [...laidBroken.keys()], laidHits: [...laidBroken].map(([i, q]) => ({ i, ...(q.userData.b as Broken) })), turn: spun, ruined, load, angle, age, tile: { ...tile }, laid, hits, cracked, grout: { ...grout.save(), pot: pot.l }, best, jobs, floor: { n: laidCount(), want: wanted, poses: [...poses].map(([i, p]) => [i, p.x, p.z, p.rot, p.y, p.ax, p.az, p.turn]), props: [PROPS.stack.x, PROPS.stack.z, PROPS.bag.x, PROPS.bag.z] } };
    void write('game', g).then(ok => { canSave = ok; });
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
  const moveProps = (a: number[]) => { room.moveStack(a[0], a[1]); room.moveBag(a[2], a[3]); bHome.copy(btl.position); };
  /**
   * Što stoji na mjestu gdje se radi, makne se na najbliže slobodno mjesto; ostalo se ne dira.
   * Vreća i hrpa uvijek stoje na betonu, a dok se fugira sve je izvan pločica.
   */
  const arrange = (grouting = false) => {
    const K = free(grouting ? 'grout' : 'work'), side = K.x > 1.35 ? -1 : 1, box = (x: number, z: number, cx: number, cz: number, hx: number, hz: number) => Math.hypot(Math.max(0, Math.abs(x - cx) - hx), Math.max(0, Math.abs(z - cz) - hz)), R = radio.broken ? null : room.radio.group.position;
    const things = [{ p: PROPS.stack, r: 0.29, body: 0.42, want: grouting ? [0.75, 0.8] : [-0.8 * side, -0.08], dry: true, far: 1.7 }, { p: PROPS.bag, r: 0.2, body: 0.62, want: grouting ? [-0.7, 0.8] : [0.95 * side, 0.1], dry: true, far: 1.7 }, { p: PROPS.bucket, r: 0.155, body: 0.38, want: grouting ? [-0.1, 0.85] : [0.52 * side, -0.54], dry: grouting, far: 1 }, { p: PROPS.water, r: 0.15, body: 0.34, want: [0.64 * side, 0.1], dry: false, far: 1 }], done: typeof things = [];
    for (const T of things) {
      const cost = (x: number, z: number) => {
        if (x < T.r || x > 2.4 - T.r || z < T.r || z > HALL.end - 0.3) return 99; if (!grouting && box(x, z, TARGET[0], TARGET[1], PIECE.hx, PIECE.hz) < T.r + 0.015) return 99; if (Math.hypot(x - K.x, z - K.z) < T.body || (R && box(x, z, R.x, R.z, 0.14, 0.09) < T.r)) return 99;
        for (const O of done) if (Math.hypot(x - O.p.x, z - O.p.z) < T.r + O.r + 0.01) return 99; if (T.dry) for (let a = 0; a < 8; a++) if (laidAt(x + Math.cos(a * 0.785) * T.r, z + Math.sin(a * 0.785) * T.r) >= 0) return 99;
        // ne smije stajati između koljena i pločice
        const ux = TARGET[0] - K.x, uz = TARGET[1] - K.z, l = Math.hypot(ux, uz), along = ((x - K.x) * ux + (z - K.z) * uz) / l, across = Math.abs((x - K.x) * uz - (z - K.z) * ux) / l; if (!grouting && along > 0 && along < l && across < T.r + 0.16) return 99;
        return Math.hypot(x - K.x - T.want[0], z - K.z - T.want[1]) + (!grouting && Math.abs(z - TARGET[1]) < PIECE.hz + T.r && x > TARGET[0] ? 0.35 : 0);
      };
      if (grouting || cost(T.p.x, T.p.z) > 9 || Math.hypot(T.p.x - K.x, T.p.z - K.z) > T.far) { let best = 98, at = [T.p.x, T.p.z]; for (let x = 0.15; x < 2.3; x += 0.05) for (let z = Math.max(0.2, K.z - 1.2); z < Math.min(HALL.end, K.z + 1.5); z += 0.05) { const c = cost(x, z); if (c < best) { best = c; at = [x, z]; } } [T.p.x, T.p.z] = at; }
      done.push(T);
    }
    moveProps([PROPS.stack.x, PROPS.stack.z, PROPS.bag.x, PROPS.bag.z]); placeBuckets(spots());
    if (rubble.children.length && (box(heapAt.x, heapAt.z, TARGET[0], TARGET[1], PIECE.hx, PIECE.hz) < 0.2 || Math.hypot(heapAt.x - K.x, heapAt.z - K.z) < 0.35 || grouting)) clearRubble();
    for (let i = stubs.length - 1; i >= 0; i--) if (grouting || box(stubs[i][0], stubs[i][1], TARGET[0], TARGET[1], PIECE.hx, PIECE.hz) < 0.06) { stubG.remove(stubG.children[i]); stubs.splice(i, 1); }
  };
  /** Investitor je prihvatio pločicu. */
  const accept = () => { const i = PIECE.i; job.wrecked += ruined; ruined = 0; levelAxis = 0; if (levelGone) newLevel(); poses.set(i, { ...tile, turn: spun }); putTile(i, poses.get(i)!); setFloor(i + 1); floorSync(true); setJob(nextTile(job)); freshPiece(); };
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
  const nextPiece = () => { accept(); arrange(); coverage(); go('spread'); note = { text: PIECE.c === 0 ? 'hint.nextRow' : PIECE.hx < 0.2 || PIECE.hz < 0.2 ? 'hint.nextCut' : 'hint.next', till: now + 6, v: { n: String(PIECE.i - START + 1), m: String(wanted) } }; };
  const toGrout = () => { const { fast } = job; wanted = nth(); accept(); job.fast = fast; job.deployed = true; pot.fill(1.4); arrange(true); go('grout'); };
  const fresh = (next = false) => {
    if (next) setJob(nextJob(job)); commit = null; tests[0] = tests[1] = null; if (pick) for (const q of pick.parts) { q.m.removeFromParent(); q.m.geometry.dispose(); } mix = rest = pick = null; gone.clear(); clearRubble(); if (!next) { mortar.reset(); drunk = 0; clearStubs(); bottleLook(); } loadRatio = bedRatio = 1; bedL = 0; consistency(); mortar.pour(null, 0); mortar.fall(null); cig.root.visible = false;
    handOn = true; wy = 0; adhesive.clear(); grout.clear(); pot.fill(1.4); pot.group.visible = false; gBias = 0; water.clear(); placeBuckets(HOME); skin.clear(); soak = 0.3; breakTile(null); for (const [i, g] of laidBroken) { scene.remove(g); room.tiles[i].visible = true; } laidBroken.clear(); if (radio.broken) { radio.repair(); sound.radioNew(); settings.radio = sound.radio = true; void write('settings', settings); } newLevel(); laidHurt.clear(); ruined = 0; load = 0; groutDone = false;
    for (const i of poses.keys()) putTile(i, null); poses.clear(); setFloor(START); moveProps([0.3, 1.12, 2.2, 0.98]); floorSync(false); freshPiece(); grout.hazeMesh.visible = false; room.crosses.visible = true;
  };
  // dignuta pločica leži naopako na podu kraj kante, da se vidi što je držalo
  const backTile = new THREE.Group(), backGeo = new THREE.PlaneGeometry(TILE.size - 0.004, TILE.size - 0.004, BACK - 1, BACK - 1); backGeo.rotateX(-Math.PI / 2);
  const biscuit = new THREE.Mesh(new THREE.BoxGeometry(TILE.size, TILE.thick, TILE.size), new THREE.MeshStandardMaterial({ color: 0x9d8a74, roughness: 0.95 })), print = new THREE.Mesh(backGeo, room.mortarMat);
  for (const m of [biscuit, print]) m.castShadow = m.receiveShadow = true; print.position.y = TILE.thick / 2 - 0.0002; backTile.add(biscuit, print); backTile.position.set(0.715, TILE.thick / 2 + 0.0005, 1.1); backTile.rotation.y = -0.12 + Math.PI; backTile.visible = false; scene.add(backTile);
  const showBack = (h: Float32Array) => { const p = backGeo.attributes.position as THREE.BufferAttribute; for (let j = 0; j < BACK; j++) for (let i = 0; i < BACK; i++) { const v = h[j * BACK + BACK - 1 - i]; p.setY(j * BACK + i, v > 0.0002 ? v : -0.001); } p.needsUpdate = true; backGeo.computeVertexNormals(); };
  const heldPrint = new THREE.Mesh(backGeo, room.mortarMat); heldPrint.rotation.z = Math.PI; heldPrint.position.y = -TILE.thick / 2 + 0.0002; heldPrint.castShadow = heldPrint.receiveShadow = true; heldPrint.visible = false; tileMesh.add(heldPrint);
  const coverage = () => { let n = 0, m = 0, sum = 0; const { h, n: N, cell } = adhesive; for (let j = 0; j < N; j += 4) for (let i = 0; i < N; i += 4) { const x = FIELD.x0 + i * cell - TARGET[0], z = FIELD.z0 + j * cell - TARGET[1]; if (Math.abs(x) < PIECE.hx && Math.abs(z) < PIECE.hz) { m++; sum += h[j * N + i]; if (h[j * N + i] > 0.0004) n++; } } covered = n / m; thin = covered > 0.6 && sum / m < 0.0037; const p = adhesive.heap({ x: TARGET[0], z: TARGET[1], rot: 0, y: 0, ax: 0, az: 0 }); heaped = p.top > 0.013 || (covered > 0.6 && p.uneven > 0.004); };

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
  const beat = (power: number, x: number, z: number) => { for (const [d, metal] of [[bits, true], [radio.debris, false]] as const) { const r = d.hit(power, x, z); if (!r.on) continue; if (metal) sound.clatter(power * (r.broke ? 1 : 0.5)); else sound.plastic(power); if (r.broke) { sound.shard(0.4 + 0.5 * power); if (power > 0.6) sound.crack(); } return true; } return false; };
  const smash = (g: THREE.Group, x: number, z: number, power: number, firm: number) => {
    landAll(); const r4 = (v: number) => Math.round(v * 1e4) / 1e4, m = pieceAt(g, x, z), b = g.userData.b as Broken; if (!m) return; const area = m.userData.area as number, need = 0.24 + firm + 0.14 * (1 - Math.min(1, Math.sqrt(area / 0.02))), dust = area < SMALLEST;
    const rec = [m.userData.id as number, r4(x), r4(z), r4(Math.random()), r4(power)], fresh2 = power < need ? [] : split(g, m, rec[1], rec[2], rec[3], rec[4]);
    if (!fresh2.length && !(dust && power >= need)) { sound.shard(0.25 + 0.4 * power); hop(m, 0.1 + 0.22 * power * Math.random()); return; }
    (b.more ??= []).push(...rec); const now2 = pieces(g).length; if (now2 >= 35 && fresh2.length && now2 - fresh2.length + 1 < 35) window.setTimeout(() => eggs.say('egg.mosaic'), 700); if (power > 0.55) sound.crack(); else sound.shard(1); buzz(18 + Math.round(20 * power));
    for (const q of pieces(g)) { const isNew = fresh2.includes(q), [cx, cz] = q.userData.c as number[], d = Math.hypot(cx - x, cz - z); if (isNew || d < 0.05 + 0.1 * power) hop(q, power * (isNew ? 0.2 + 0.34 * Math.random() : 0.12 * Math.random()) * Math.min(1.5, 0.5 + 0.006 / Math.max(0.004, q.userData.area as number)) + 0.04); }
  };
  const go = (p: Phase) => {
    const was = phase; phase = p; eyeOn = false; if (p === 'grout') wy = 0; note.till = 0; ui.close(); if (p !== 'bed' && p !== 'report') bits.clear(); wiping = false; scoopT = -1; haul = pend = null; breakMenu = false; if (dunk) { const { x, z, h, yaw, pitch } = dunk; Object.assign(body, { x, z, h, yaw, pitch }); endDunk(); } back = null; ui.showSlider(true);
    if (!isShot(p) && isShot(was)) { if (was === 'title') { sound.kneePop(); sound.grunt(0.55); } stand(p === 'grout' || p === 'wash' ? 'grout' : 'work'); blend = 0; entering = true; } else if (isShot(p) !== isShot(was)) blend = 0;
    if (p === 'grout' && was === 'report') stand('grout'); ptr.down = false; smsAt = now + 9; sound.scrape(0, 0);
    if (p === 'spread') { ui.setSlider({ name: t('g.angle'), min: 30, max: 85, step: 1, value: angle, fmt: v => `${v}°` }); ui.onSlide = v => { angle = v; }; } else if (p === 'place') {
      laid = riding = false; tip = null; dropT = -1; levelAxis = 0; turnLeft = spinT = 0; park = true; tapT = 0; off.set(0, 0, 0); /* čeka blizu svog mjesta dok je igrač ne primi */ if (was === 'bed') aimP.set(tile.x, TOP, tile.z); else aimP.set(Math.min(TARGET[0] + 0.05, WALL - PIECE.hx), TOP, TARGET[1] + 0.07); rests.length = 0; fit.x = extX(tile.rot); fit.z = extZ(tile.rot); rotSlider(); ui.onSlide = v => { tile.rot = (v - shownRot()) * REST + tile.rot; };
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
  const scoop = () => { if (busy()) return; if (load <= 0.76 && (mortar.mixed < 0.96 || mortar.litres < 0.14)) { startMix(); return; } scoopLook = view(); scoopH = scoopLook.h; back = null; scoopT = 0; dipped = false; scoopGot = 0; wiping = false; ui.showSlider(true); };
  /** Pločica se u ruci okreće bez ograničenja, a prikazuje se odmak od najbližeg ravnog položaja. */
  let spinDir = 0, spinT = 0, turnLeft = 0, gripA = 0, gripS = 0, stuckTill = 0; const QUARTER = Math.PI / 2;
  const shownRot = () => { const v = tile.rot / REST; return v - Math.round(v / 90) * 90; };
  const rotSlider = () => ui.setSlider({ name: t('g.rot'), min: -45, max: 45, step: 0.1, value: shownRot(), fmt: v => `${num(v, 1)}°`, turn: d => { spinDir = d; spinT = 0; if (d) spin(d * 0.1); } });
  const canSpin = () => working() && !busy() && !wiping && !tileBroken && ((phase === 'place' && dropT < 0) || (phase === 'bed' && laid && !riding));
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
    if (beat(power, x, z)) { save(); return; }
    // radio je platio glavom
    if (radio.under(x, z, 0.03)) {
      const what = radio.hit(power, x, z); if (what === 'smash') { ruined++; sound.radioDie(); settings.radio = false; void write('settings', settings); ui.sms(inbox.next('sms.radio')); smsAt = now + 20; } else sound.plastic(power); save(); return;
    }
    // libela je na putu
    if (levelAxis && !levelGone) {
      const c = Math.cos(levelPos.rot), s = Math.sin(levelPos.rot), dx = x - levelPos.x, dz = z - levelPos.z, lx = c * dx - s * dz, lz = s * dx + c * dz;
      if (Math.abs(lx) < 0.2 && Math.abs(lz) < 0.038) {
        sound.clatter(power); levelPos.rot += (lx > 0 ? -1 : 1) * power * 0.05 * (0.2 + Math.abs(lx) * 4); levelPos.x += (Math.random() - 0.5) * 0.004 * power; levelPos.z += 0.003 * power; /* guma je pritisne o pločicu, pa se jedva pomakne */
        levelHurt += power > 0.3 ? power : power * 0.3; if (power > 0.3) { dents.push({ x: clamp(lx, -0.18, 0.18), d: 0.1 + 0.34 * power * power }); if (dents.length > 9) dents.shift(); }
        if ((power > 0.45 || levelHurt > 0.8) && !levelBroken) { levelBroken = true; ruined++; level.setBroken(true); sound.glass(); ui.sms(inbox.next('sms.level')); smsAt = now + 20; }
        level.bend(dents, levelHurt > 2.3 ? 0 : levelHurt > 1.6 ? 1 : 2); if (levelHurt > 1.6) sound.crack(); if (levelHurt > 3) { levelGone = true; level.shatter(bits, x, z, power); sound.clatter(1); }
        save(); return;
      }
    }
    // udarac po već gotovoj pločici: čvrsto leži, ali ne prašta sve
    const old = laidAt(x, z);
    if (old >= 0 && !(riding && !tileBroken && tileTop(x, z) > 0)) { sound.tap(power, 0.97); const [ox, oz] = tileCenter(colOf(old), rowOf(old)), g = laidBroken.get(old); if (g) smash(g, x - ox, z - oz, power, 0.12); else if (laidHurt.set(old, (laidHurt.get(old) ?? 0) + Math.max(0, power - 0.4) * 0.8), power > 0.88 || laidHurt.get(old)! > 1) { laidHurt.delete(old); breakLaid(old, { x: x - ox, z: z - oz, seed: (old + 1) * 0.137 }); ruined++; sound.crack(); ui.sms(inbox.next('sms.crack')); smsAt = now + 20; } save(); return; }
    const c = Math.cos(tile.rot), s = Math.sin(tile.rot), dx = x - tile.x, dz = z - tile.z; const { hx, hz } = PIECE; if (Math.abs(c * dx - s * dz) > hx || Math.abs(s * dx + c * dz) > hz) { sound.tap(power, 1); return; }
    const lx = clamp(c * dx - s * dz, -hx, hx), lz = clamp(s * dx + c * dz, -hz, hz); hits++; info = adhesive.info(tile); sound.tap(power, info.fill); tilePulse = power;
    if (tileBroken) { if (shards) smash(shards, lx, lz, power, 0); save(); return; }
    // što je ispod šuplje i što si bliže rubu, to prije puca
    const rim = clamp((Math.max(Math.abs(lx) - hx, Math.abs(lz) - hz) + 0.08) / 0.08, 0, 1), under = 0.35 * info.fill + 0.65 * adhesive.near(tile, lx, lz), limit = 0.5 + 0.28 * under - 0.12 * rim - (riding ? 0.08 : 0);
    stress = Math.max(0, stress + Math.max(0, power - limit * 0.62) * 1.5);
    if (power > limit || stress > 1) { ruined++; sound.crack(); breakTile({ x: lx, z: lz, seed: Math.random(), turn: spun, hx, hz }); if (!riding) tile.y -= 0.0006; adhesive.squeeze(tile); ui.sms(inbox.next('sms.crack')); smsAt = now + 20; save(); return; }
    if (stress > 0.4 && !hairline.visible) { hairline.visible = true; const m1 = 0.11 * hairline.scale.x, qx = Math.max(0, hx - m1), qz = Math.max(0, hz - m1); hairline.position.set(clamp(lx, -qx, qx), TILE.thick / 2 + 0.0004, clamp(lz, -qz, qz)); sound.tick(); ui.sms(inbox.next('sms.hairline')); smsAt = now + 20; }
    const stiff = (1 - 0.75 * clamp((age - 240) / 120, 0, 1)) * (1 - 0.5 * adhesive.dry), du = (0.0021 * Math.pow(Math.max(0, 1 - under), 1.15) + 0.0001 + 0.0004 * power * power) * (0.25 + 0.9 * power) * stiff;
    tile.y -= du * 0.5; tile.ax -= du * 0.62 * lx / (hx * hx); tile.az -= du * 0.62 * lz / (hz * hz);
    // rub susjedne ne popušta: preko njega se pločica čekićem ne može poravnati
    if (riding) bridge(tile, [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]].map(([x, z]) => Math.max(0.0011, tile.y + tile.ax * x + tile.az * z)));
    const lowest = riding ? 1 : tile.y - Math.abs(tile.ax) * hx - Math.abs(tile.az) * hz; if (lowest < 0.0011) tile.y += 0.0011 - lowest;
    adhesive.squeeze(tile); info = adhesive.info(tile);
  };

  const report = () => {
    frameShots(); go('report'); const m = measure(); info = adhesive.info(tile);
    const it = job.mode === 'it', G = LIMITS[job.mode], okA = askOk(), tested = green(); if (it && tested < 2 && !job.paid) { job.paid = true; job.debt++; }
    const okF = info.fill >= G.fill, okT = m.tilt <= G.tilt, okL = Math.abs(m.lip) <= G.lip, okJ = m.joint <= G.joint, mess = adhesive.mess(), okM = mess < G.mess, okX = bedRatio > G.mix[0] && bedRatio < G.mix[1], n = Math.max(1, [okF, okT, okL, okJ].filter(Boolean).length - (okM ? 0 : 1) - (okX ? 0 : 1) - (okA ? 0 : 1) - Math.min(2, ruined)), pass = okF && okT && okL && okJ && okM && okX && okA;
    const great = pass && !ruined && info.fill >= G.fill5 && m.tilt < G.tilt5 && Math.abs(m.lip) < G.lip5; job.tidy = great; const stars = great ? 5 : n; if (pass) sound.good();
    ui.report(() => ({ title: t('r.titleOf', { n: nth(), m: wanted }), stars, quote: t(ruined && laidBroken.size ? 'v.broken' : !okM ? 'v.mess' : !okX ? bedRatio > 1 ? 'v.runny' : 'v.dry' : !okF ? 'v.hollow' : !okL && m.lip > 0 && info.fill > 0.88 ? 'v.thick' : !okL ? m.lip < 0 ? 'v.sunk' : 'v.lip' : !okT ? 'v.tilt' : !okJ ? 'v.joint' : great ? 'v.great' : 'v.ok'),
      rows: [{ label: t('r.fill'), value: `${num(info.fill * 100, 0)} %`, ok: okF }, { label: t('r.tilt'), value: `${mm(m.tilt)} mm/m`, ok: okT }, { label: t('r.lip'), value: `${mm(m.lip)} mm`, ok: okL }, { label: t('r.joint'), value: `${mm(m.joint)} mm`, ok: okJ }, { label: t('r.mess'), value: `${num(mess, 0)} cm²`, ok: okM }, { label: t('r.mix'), value: `${num(bedRatio * IDEAL * 25, 1)} l / 25 kg`, ok: okX }, ...(it ? [{ label: t('r.tests'), value: `${tested} / 2`, ok: tested === 2 }, ...(job.ask ? [{ label: `${t('r.ask')}: ${t(`ask.${job.ask}`)}`, value: okA ? '✓' : '✗', ok: okA }] : []), { label: t('r.debt'), value: String(job.debt), ok: job.debt < 2 }] : []), ...(ruined ? [{ label: t('r.ruined'), value: String(ruined), ok: false }] : []), { label: t('r.hits'), value: String(hits) }],
      bed: (g, s) => adhesive.drawBed(tile, g, s), btns: [...(!lastOne() ? [...(pass || it ? [{ label: t(pass ? 'btn.nextTile' : 'btn.yoloNext'), run: () => deploy(pass, false, nextPiece), main: pass }] : []), ...(pass ? [{ label: t('btn.groutNow'), run: () => deploy(pass, false) }] : [])] : it ? friday(job) && !job.deployed ? [{ label: t('btn.friday'), run: () => deploy(pass, true), main: pass }, { label: t('btn.monday'), run: () => deploy(pass, false) }] : [{ label: t(pass ? 'btn.grout' : 'btn.yolo'), run: () => deploy(pass, false), main: pass }] : pass ? [{ label: t('btn.grout'), run: () => deploy(pass, false), main: true }] : []), ...(pass && lastOne() && nth() < TO_LAY && !(it && friday(job)) ? [{ label: t('btn.oneMore'), run: () => { wanted = nth() + 1; deploy(pass, false, nextPiece); } }] : []), { label: t('btn.fix'), run: () => go('bed'), main: !pass }] }));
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
    const c = commit; commit = null; job.undos--; job.debt++; adhesive.load(c.a); ruined = c.ruined; job.loud = c.loud; breakTile(null); Object.assign(tile, { x: c.x, z: c.z, rot: c.rot, y: 0.06, ax: 0, az: 0 }); hits = 0; sound.click(); buzz(20); go('place'); coverage(); note = { text: 'undo.done', till: now + 4 }; save();
  };
  /** Libela kao unit test: rezultat stigne kad se mjehurić smiri. */
  /** Stavi libelu u smjeru 1 ili 2, ili je makni (0). */
  const setLevel = (n: number) => { levelAxis = n; /* leži uz daljnji ili lijevi rub, da je sredina svake strane slobodna za čekić */ const ox = n === 2 ? -0.55 * PIECE.hx : 0, oz = n === 1 ? -0.55 * PIECE.hz : 0, c = Math.cos(tile.rot), s = Math.sin(tile.rot); Object.assign(levelPos, { x: tile.x + c * ox + s * oz, z: tile.z - s * ox + c * oz, rot: tile.rot + (n === 2 ? -Math.PI / 2 : 0) }); sound.setDown(); buzz(10); if (n) { if (job.mode === 'it') { testAt = now + 1.3; rerun = false; } } else testAt = 0; ui.showSlider(!n); };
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
  const due = () => phase === 'grout' || phase === 'wash' ? groutDue(laidCount()) : DEADLINE;
  const jobStep = (dt: number) => {
    if (ui.open || isShot(phase)) return; job.clock += dt; if (job.mode === 'pro') { if (!job.late && job.clock > due()) { job.late = true; tell('sms.late'); } return; }
    if (testAt && now > testAt) { testAt = 0; runTest(); }
    if (!job.ask && job.clock > job.askAt && !busy() && dropT < 0 && (phase === 'spread' || phase === 'place' || (phase === 'bed' && laid && !tileBroken))) { job.ask = pickAsk(job, phase === 'bed'); if (job.ask === 'turn' && !isSquare()) job.ask = 'clean'; /* odrezani komad stane samo u jednom smjeru */ job.loud = 0; job.turnTo = 1 - quarterNow(); tell(job.ask === 'turn' ? 'sms.askTurn' : job.ask === 'quiet' ? 'sms.askQuiet' : 'sms.askClean'); }
  };
  const finish = () => {
    go('done'); pot.group.visible = false; const it = job.mode === 'it', G = LIMITS[job.mode], s = grout.stats(), okM = s.mean > G.mean, okI = s.min > G.min, okH = s.haze < G.haze, n = [okM, okI, okH].filter(Boolean).length, great = n === 3 && s.mean > G.mean5 && s.haze < G.haze5;
    const okO = !job.order || job.order.ok || byStore(job.order), okC = !job.late && !job.lates, wrecks = ruined + job.wrecked, stars = Math.max(1, it ? (great ? 5 : n + 1) - interest(job) : 5 - (3 - n) - (n === 3 && !great ? 1 : 0) - (okO ? 0 : 1) - (okC ? 0 : 1) - (wrecks > job.placed / 10 ? 1 : 0) - (job.rough > job.placed / 4 ? 1 : 0));
    if (!groutDone) { groutDone = true; jobs++; best = Math.max(best, stars); if (it) { const r = rank(job); job.xp += stars; if (rank(job) !== r) window.setTimeout(() => tell('sms.promo'), 900); } save(); } if (n === 3) sound.good();
    const extra = it ? [{ label: t('r.debt'), value: `${job.debt}${interest(job) ? ` (−${interest(job)} ★)` : ''}`, ok: job.debt < 2 }, { label: t('r.rank'), value: t(`rank.${rank(job)}`) }] : [...(job.order ? [{ label: t('r.order'), value: t(byStore(job.order) ? 'r.orderStore' : okO ? 'r.orderOk' : 'r.orderBad'), ok: okO }] : []), { label: t('r.time'), value: clockText(job.total + job.clock), ok: okC }, ...(job.rough ? [{ label: t('r.rough'), value: `${job.rough} / ${job.placed}`, ok: job.rough <= job.placed / 4 }] : []), ...(wrecks ? [{ label: t('r.ruined'), value: String(wrecks), ok: false }] : [])];
    ui.report(() => ({ title: t('r.final'), stars, quote: t(!okM || !okI ? 'v.gshallow' : !okH ? 'v.ghaze' : great ? 'v.ggreat' : 'v.gok'), rows: [{ label: t('r.placed'), value: String(job.placed) }, { label: t('r.gmean'), value: `${num(s.mean * 100, 0)} %`, ok: okM }, { label: t('r.gmin'), value: `${num(s.min * 100, 0)} %`, ok: okI }, { label: t('r.haze'), value: `${num(s.haze * 100, 0)} %`, ok: okH }, ...extra],
      btns: [{ label: t('btn.new'), run: () => ui.howMany(TO_LAY, wanted, n => { fresh(true); wanted = n; go('spread'); }, reopen), main: true }] }));
  };

  // ---- unos ----
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3(), nd = new THREE.Vector2();
  const aim = (x: number, y: number, h: number) => { nd.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(nd, cam); plane.constant = -h; return ray.ray.intersectPlane(plane, hit) ? hit : null; };
  const offs = () => ptr.touch && phase !== 'place' && phase !== 'bed' ? 46 : 0;
/** Kanta pod pokazivačem: provjerava se presjek zrake s kružnicama po visini. */
  type Bucket = typeof PROPS.bucket; const spots = () => [PROPS.bucket.x, PROPS.bucket.z, PROPS.water.x, PROPS.water.z, PROPS.pot.x, PROPS.pot.z], HOME = spots(); const tubs = (): Bucket[] => pot.group.visible ? [PROPS.bucket, PROPS.water, PROPS.pot] : [PROPS.bucket, PROPS.water];
  const bucketAt = (x: number, y: number): Bucket | null => { let best: Bucket | null = null, near = 9; for (const B of tubs()) for (let k = 0; k < 7; k++) { const h = aim(x, y, B.h * k / 6); if (h && Math.hypot(h.x - B.x, h.z - B.z) < B.r * (0.8 + 0.2 * k / 6)) { const d = h.distanceTo(cam.position); if (d < near) { near = d; best = B; } } } return best; };
  const placeBuckets = (a: number[]) => { [PROPS.bucket.x, PROPS.bucket.z, PROPS.water.x, PROPS.water.z, PROPS.pot.x = HOME[4], PROPS.pot.z = HOME[5]] = a; for (const [o, B] of [[room.bucket, PROPS.bucket], [water.bucket, PROPS.water]] as const) o.position.set(B.x, footing(B), B.z); };
  /** Kanta stoji na pločici čim joj dno dodiruje pločicu. */
  const footing = (B: Bucket) => { for (let k = 0; k < 9; k++) { const a = k * Math.PI / 4, q = k < 8 ? B.r * 0.76 : 0; if (laidAt(B.x + Math.cos(a) * q, B.z + Math.sin(a) * q) >= 0) return TOP; } return 0; };
  const overRadio = (x: number, y: number) => { if (radio.broken) return null; nd.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(nd, cam); return ray.intersectObject(room.radio.group, true)[0] ?? null; };
  /** Prst je širi od radija na malom ekranu, pa vrijedi i dodir tik do njega, ali ne kroz kantu koja stoji ispred. */
  const nearRadio = (x: number, y: number) => !bucketAt(x, y) && [[0, 0], [16, 0], [-16, 0], [0, 16], [0, -16]].some(([a, b]) => overRadio(x + a, y + b));
  /** Dodir na radiju: kratak mijenja postaju, a dulji ostaje ono što je i bio (povlačenje pogleda, udarac čekićem). */
  let tapR: { id: number; x: number; y: number; t: number } | null = null;
  const active = new Map<number, { x: number; y: number }>(); let looking = false, pinch = 0;
  /** Pločica u ruci: `park` je čeka dok je miš na izborniku, `off` je razmak od miša ili prsta do sredine. */
  let park = false, two: { a: number; a0: number; x: number; y: number; d: number; kind: '' | 'twist' | 'look' } | null = null, movedAt = 0;
  const off = new THREE.Vector3(), held = new THREE.Vector3(), rests: { x: number; y: number; pause: boolean; p: THREE.Vector3 }[] = [];
  /** Uhvati pločicu tamo gdje je pokazivač, bez skoka. Vraća false ako pokazivač nije na njoj. */
  /** Pločica ostaje gdje jest, a miš ili prst je dalje vodi od mjesta na kojem je sada. */
  const keepTile = () => { const h = aim(ptr.x, ptr.y, TOP); if (h) off.set(aimP.x - h.x, 0, aimP.z - h.z); park = false; };
  let tapT = 0, onTile = false;
  const grabTile = () => { const h = aim(ptr.x, ptr.y, TOP); if (!h || Math.hypot(h.x - tile.x, h.z - tile.z) > Math.max(PIECE.hx, PIECE.hz) * 1.1) return false; off.set(aimP.x - h.x, 0, aimP.z - h.z); park = false; return true; };
  const setPos = () => { const onR = phase === 'bed' && !wiping ? overRadio(ptr.x, ptr.y) : null; if (onR) { const g = room.radio.group.position; aimP.set(clamp(onR.point.x, g.x - 0.1, g.x + 0.1), 0, clamp(onR.point.z - 0.02, g.z - 0.02, g.z + 0.02)); return; } const h = aim(ptr.x, ptr.y - offs(), phase === 'spread' && !wiping ? 0 : TOP); if (h) { aimP.copy(h); if (phase === 'place') aimP.add(off); aimP.x = clamp(aimP.x, 0.03, 2.3); aimP.z = clamp(aimP.z, 0.03, HALL.end - 0.2); } };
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
    if (!working()) return; if (tapR && (phase !== 'bed' || wiping) && mix?.mode !== 'stir') return;
    if (dunk) { if (dunk.t > 2.6) endDunk(); return; } if (rest) { if (rest.kind === 'smoke') rest.stop = true; return; }
    if (mix) { Object.assign(ptr, { x: e.clientX, y: e.clientY, down: true, id: e.pointerId, moved: 0, t0: now, touch: e.pointerType === 'touch', over: true }); return; }
    if (pick) { Object.assign(ptr, { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', over: true }); setPos(); pickAt(); return; }
    if (!busy() && phase !== 'place' && !lift && !haul && egg(e.clientX, e.clientY)) return;
    const pz = busy() || phase === 'place' ? null : overPause(e.clientX, e.clientY); if (pz) { startRest(pz); return; }
    const kb = phase === 'place' || lift || haul ? null : bucketAt(e.clientX, e.clientY); if (kb) { Object.assign(ptr, { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', over: true }); pend = { B: kb, x: e.clientX, y: e.clientY, id: e.pointerId }; return; }
    const onR = phase !== 'bed' || wiping ? overRadio(e.clientX, e.clientY) : null; if (onR) { useRadio(room.radio.group.worldToLocal(onR.point.clone()).x > 0.012 ? 'next' : 'power'); return; }
    Object.assign(ptr, { x: e.clientX, y: e.clientY, down: true, id: e.pointerId, moved: 0, t0: now, touch: e.pointerType === 'touch', over: true });
    if (phase === 'place' && dropT < 0) {
      if (ptr.touch) { aimP.x = tile.x; aimP.z = tile.z; } held.copy(aimP); if (ptr.touch) { onTile = grabTile(); keepTile(); /* prst vuče od bilo kuda, pa ne mora zaklanjati pločicu */ } else if (park && !grabTile()) { park = false; off.set(0, 0, 0); ptr.down = false; setPos(); return; } else onTile = true;
    }
    setPos(); if (ptr.touch) { hp.x = aimP.x; hp.z = aimP.z; if (phase === 'bed' && !wiping && radio.under(hp.x, hp.z, 0.03)) hp.y = Math.max(hp.y, radio.top + 0.03); /* čekić dođe odozgo, a ne kroz kućište */ prev.copy(hp); }
  });
  canvas.addEventListener('pointermove', e => {
    const a = active.get(e.pointerId), dx = a ? e.clientX - a.x : 0, dy = a ? e.clientY - a.y : 0; if (a) { a.x = e.clientX; a.y = e.clientY; }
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
    if (pend && e.pointerId === pend.id) { ptr.x = e.clientX; ptr.y = e.clientY; if (!haul && Math.hypot(ptr.x - pend.x, ptr.y - pend.y) > 9) startHaul(pend.B, pend.x, pend.y); if (haul) { const h = aim(ptr.x, ptr.y, haul.B.h); if (h) haul.to.copy(h).add(haul.off); } return; }
    if (ptr.down && e.pointerId !== ptr.id) return;
    if (phase === 'place' && e.pointerType !== 'touch' && working() && dropT < 0) {
      const mx = e.clientX - ptr.x, my = e.clientY - ptr.y, far = Math.hypot(mx, my), gap = (e.timeStamp - movedAt) / 1000; movedAt = e.timeStamp;
      if (ptr.down) { /* držanje i povlačenje okreće pločicu na mjestu; puštanje je ne spušta */ ptr.moved += far; ptr.x = e.clientX; ptr.y = e.clientY; if (ptr.moved > 5) spin(-mx * (e.shiftKey ? 0.02 : 0.12)); keepTile(); return; }
      if (park) { ptr.x = e.clientX; ptr.y = e.clientY; ptr.over = true; if ((gap < 0.15 && far / Math.max(0.004, gap) > 250) || !grabTile()) return; } /* u prolazu je ne povuče za sobom, nego tek kad miš zastane iznad nje */
      else if (ptr.over && (gap > 0.12 || far / Math.max(0.004, gap) < 120)) { const l = rests[rests.length - 1], pause = gap > 0.25; if (l && Math.hypot(l.x - ptr.x, l.y - ptr.y) < 10) { l.p.copy(aimP); l.pause ||= pause; } else { rests.push({ x: ptr.x, y: ptr.y, pause, p: aimP.clone() }); if (rests.length > 16) rests.shift(); } }
      off.multiplyScalar(Math.exp(-far / 1500));
    }
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.over = true; ptr.touch = e.pointerType === 'touch'; ptr.moved += Math.hypot(dx, dy); setPos();
    if (phase === 'bed' && ptr.down && !wiping && ptr.moved > 10 && laid && !tileBroken) {
      // sitno guranje: pločica prati ruku u omjeru 1:6
      const k = 0.16 * cam.position.y * 2.2 * Math.tan(cam.fov * REST / 2) / innerHeight, c = Math.cos(body.yaw), s = Math.sin(body.yaw), ex = dx * k, ez = dy * k * 1.3; if (!riding) { tile.x += c * ex + s * ez; tile.z += -s * ex + c * ez; clampTile(); } nudged = true;
    }
  });
  let nudged = false;
  const up = (e: PointerEvent) => {
    active.delete(e.pointerId); const seen = looking; if (looking && !active.size && !eyeHeld) { looking = false; two = null; }
    if (tapR && e.pointerId === tapR.id) { const r = tapR; tapR = null; if (e.type === 'pointerup' && e.timeStamp - r.t < (phase === 'bed' && !wiping ? 260 : 450) && Math.hypot(e.clientX - r.x, e.clientY - r.y) < 14) { if (ptr.down && ptr.id === r.id) { ptr.down = nudged = false; ui.power(0, 0, 0); } useRadio('next'); return; } }
    if (pend && e.pointerId === pend.id) { const { B } = pend; pend = null; if (haul) { haul.done = true; return; } if (seen || !working() || e.type === 'pointercancel') return; if (B === PROPS.water) { if (wiping || phase === 'wash') rinse(); } else if (B === PROPS.pot) dip(); else if (phase === 'spread' && !wiping) scoop(); return; }
    if (seen || !ptr.down || e.pointerId !== ptr.id) return; ptr.down = false; ui.power(0, 0, 0);
    if (!working() || e.type === 'pointercancel') { nudged = false; return; }
    if (mix || pick || rest) return; if (phase === 'place') {
      // puštanje nikad ne spušta pločicu; za to su gumb, Enter i dvoklik na nju
      const tap = onTile && ptr.moved < 9 && now - ptr.t0 < 0.35; if (ptr.touch) park = true; else rests.push({ x: ptr.x, y: ptr.y, pause: true, p: aimP.clone() }); if (tap && tapT && now - tapT < 0.55) { tapT = 0; drop(); } else tapT = tap ? now : 0;
    } else if (phase === 'bed' && laid && !wiping) { if (!nudged && now - ptr.t0 < 0.22 && onLevel(hp.x, hp.z)) setLevel(0); /* kratak klik je pokupi, a duži je udarac */ else if (nudged) { adhesive.squeeze(tile); info = adhesive.info(tile); nudged = false; } else { strike(clamp((now - ptr.t0) / 0.9, 0.1, 1), hp.x, hp.z); if (levelAxis && job.mode === 'it') { testAt = now + 0.9; rerun = true; } } } else if (phase === 'spread') coverage();
    save();
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', e => {
    if (ptr.down) return; ptr.over = false;
    // miš je otišao na izbornik: pločica se vrati tamo gdje je zadnji put mirovala i ondje čeka
    if (phase === 'place' && e.pointerType !== 'touch' && !looking && !park && dropT < 0 && working() && e.relatedTarget instanceof Node && ui.root.contains(e.relatedTarget)) { const q = [...rests].reverse().find(q => q.pause || Math.hypot(q.x - e.clientX, q.y - e.clientY) > 90); if (q) aimP.copy(q.p); park = true; }
  });
  // zglob: na početku gleter stoji ravno, za potez od gore prema dolje; namješten okret ostaje isti kroz cijeli potez, a može se mijenjati i dok ruka vuče; u načinu Auto alat sam prati potez
  let handOn = true, stroked = false, wy = 0, /* gleter primljen s druge strane: oštrica je na istoj crti */ regrip = 0, /* nagib ramena za teške okrete */ dip3 = 0, armYaw3 = 0, wrDir = 0, wrT = 0; const TURN = 100 * REST, wrNow = () => clamp(handOn ? wy : yaw + body.yaw, -TURN, TURN);
  const canWrist = () => working() && !busy() && ((phase === 'spread' && !wiping) || phase === 'grout');
  /** Okret gletera u stupnjevima kako ga igrač vidi: 0 je ravno ispred njega, udesno je pozitivno. Broj se mijenja samo kad ga mijenja igrač. */
  const turnHand = (deg: number, set = false) => { if (!canWrist()) return; const v = clamp(set ? deg * REST : wrNow() + deg * REST, -TURN, TURN); handOn = true; wy = v; };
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
  canvas.addEventListener('wheel', e => { e.preventDefault(); if (isShot(phase)) return; const d = clamp((e.deltaY || e.deltaX) * (e.deltaMode ? 33 : 1), -120, 120); // kotačić okreće ono što držiš; uz Ctrl, desnu tipku ili štipanje na podlozi naginje te bliže
    if (e.ctrlKey || e.metaKey || e.buttons & 2) leanIn(-d * (Math.abs(d) < 30 ? 0.0028 : 0.0007)); else if (phase === 'place') spin(-d * (e.shiftKey ? 0.001 : 0.005)); else if (canWrist()) { if (e.shiftKey) dial(-d / 100); else turnHand(d * 0.06); } else leanIn(-d * 0.0007); }, { passive: false });
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && !isShot(phase)) ui.close(); if ((e.target as HTMLElement).matches?.('input,select') && e.key.startsWith('Arrow')) return;
    if (!working()) return; if (e.key === 'Enter' && phase === 'place' && !(e.target as HTMLElement).matches?.('button,input,select,a')) { e.preventDefault(); if (!e.repeat) drop(); return; } if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (!e.repeat) undo(); return; } if (e.code === 'KeyQ' || e.code === 'KeyE') { const d = e.code === 'KeyQ' ? 1 : -1; if (phase !== 'place' && phase !== 'bed') { if (e.shiftKey) dial(d); else if (!e.repeat) holdHand(-d); } else if (!e.repeat) { if (e.shiftKey && phase === 'place') quarter(d); else { spinDir = d; spinT = 0; spin(d * 0.1); } } return; } keys.add(e.code);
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
  const settingsChanged = () => { void write('settings', settings).then(ok => { canSave = ok; }); sound.on = settings.sound; if (settings.radio && radio.broken) { radio.repair(); sound.radioNew(); save(); } sound.radio = settings.radio; sound.station = settings.station; ui.padOn = settings.pad; };
  /** Zvučnik pali i gasi, skala i gumbi mijenjaju postaju. */
  const useRadio = (what: 'power' | 'next' | 'prev') => { sound.click(); if (settings.radio && what !== 'power') settings.station = ORDER[(ORDER.indexOf(settings.station) + (what === 'next' ? 1 : ORDER.length - 1)) % ORDER.length]; else settings.radio = !settings.radio; menuTill = now + 5; settingsChanged(); };
  let menuTill = 0; ui.onRadio = useRadio;
  /** Izbornik iskoči iznad radija kad mu se približi ruka ili pokazivač. */
  const radioMenu = () => {
    const p = room.radio.group.position, ok = working() && phase !== 'title' && !radio.broken && !lift && !ptr.down;
    if (ok && (Math.hypot(hp.x - p.x, hp.z - p.z) < 0.27 && tool || ptr.over && !ptr.touch && overRadio(ptr.x, ptr.y) || ui.onMenu)) menuTill = Math.max(menuTill, now + 0.7);
    if (!ok || now > menuTill) { ui.radioMenu(null); return; }
    v1.set(p.x, p.y + 0.12, p.z).project(cam); const s = sound.radioState, st = STATIONS[settings.station], name = st.name || t('w.radio');
    ui.radioMenu({ x: (v1.x + 1) / 2 * innerWidth, y: (1 - v1.y) / 2 * innerHeight, on: settings.radio, name, sub: !settings.radio ? t('s.off') : settings.station !== 'game' && s.lost ? t('s.lost') : settings.station !== 'game' && !s.playing ? t('s.tuning') : st.place || t('s.offline') });
  };
  sound.onLost = () => { ui.sms(t('sms.noRadio')); smsAt = now + 20; };
  ui.onTop.calc = () => ui.calculator(); ui.onTop.settings = () => ui.settings(settings, canSave, settingsChanged, () => { void remove('game'); saved = undefined; best = jobs = 0; fresh(); phase = 'title'; ui.setCount(visits()); ui.showTitle(false, title); }, phase === 'title' ? null : () => ui.modes(m => { fresh(); setJob(career(m)); stand('work'); ui.showHud(); go('spread'); intro(); save(); }));
  onLang(() => { redrawLabels(); ui.refreshTitle(); if (phase === 'spread' || phase === 'place' || phase === 'bed') { const s = ui.root.querySelector('.slider.tool span'); if (s) s.textContent = t(phase === 'spread' ? 'g.angle' : 'g.rot'); } });
  await inbox.load(); let saved = await read<SaveGame>('game'); if (saved?.v !== 2) saved = undefined;
  /** Majstor prvo naruči pločice, IT-jevac odmah krene i nada se najboljem. */
  const intro = () => { if (job.mode === 'pro') ui.order(o => { job.order = o; save(); }); };
  const title = {
    start: () => ui.modes(m => ui.howMany(TO_LAY, wanted, n => title.begin(m, true, n), title.start)),
    begin: (m: Mode, ask = true, n = wanted) => { sound.start(); persist(); fresh(); wanted = n; setJob(career(m)); ui.showHud(); go('spread'); if (ask) intro(); },
    cont: () => {
      sound.start(); persist(); const g = saved; if (!g) { title.start(); return; } fresh(); setJob(g.career ? { ...career(g.career.mode), ...g.career } : career('pro')); ({ load, angle, age, hits, cracked, best, jobs, laid, levelBroken, ruined } = g);
      // igra spremljena dok se slagala samo jedna pločica: ta je pločica deveta na podu
      const late = g.phase === 'grout' || g.phase === 'wash' || g.phase === 'done', F = g.floor ?? { n: START + (late ? 1 : 0), want: 1, poses: late ? [[START, g.tile.x, g.tile.z, g.tile.rot, g.tile.y, g.tile.ax, g.tile.az, g.turn ?? 0]] : [], props: [0.3, 1.12, 2.2, 0.98] }; if (!g.floor) { g.laidBroken = g.laidBroken.map(i => i < 5 ? i : i + 1); g.laidHits = g.laidHits?.map(q => ({ ...q, i: q.i < 5 ? q.i : q.i + 1 })); if (late) { g.phase = 'grout'; g.turn = 0; job.placed = 1; } }
      wanted = F.want; setFloor(F.n); for (const [i, x, z, rot, y, ax, az, turn] of F.poses) { poses.set(i, { x, z, rot, y, ax, az, turn }); putTile(i, poses.get(i)!); } moveProps(F.props); floorSync(false); adhesive.load(g.adhesive); Object.assign(tile, g.tile); setTurn(g.turn ?? 0); breakTile(g.tileBroken); if (g.buckets && g.buckets.length >= 4) placeBuckets(g.buckets); if (g.radioBroken) { radio.smash(g.radioBroken); radio.settle(); sound.radioGone(); } level.setBroken(levelBroken); for (const i of g.laidBroken) { const { i: _, ...b } = g.laidHits?.find(q => q.i === i) ?? { i, x: 0, z: 0, seed: (i + 1) * 0.137 }; breakLaid(i, b); } grout.restore(g.grout); pot.fill(g.grout.pot ?? 1.4); if (g.mortar) mortar.load(g.mortar); bedRatio = g.bedRatio ?? 1; loadRatio = g.loadRatio ?? 1; bedL = 0.6; consistency(); drunk = g.drunk ?? 0; bottleLook(); for (let i = 0; i + 2 < (g.stubs?.length ?? 0); i += 3) addStub(g.stubs![i], g.stubs![i + 1], g.stubs![i + 2]); if (g.rubble) loadRubble(g.rubble, g.tileBroken, g.gone ?? []); const l = laid;
      ui.showHud(); coverage(); const p = g.phase as Phase; if (p === 'done') { groutDone = true; finish(); } else { go(p); laid = l; if (l) { info = adhesive.info(tile); riding = ledge(tile).length > 0; } }
    },
  };
  let messV = 0, messAt = 0; const messNow = () => { if (now > messAt) { messV = adhesive.mess(); messAt = now + 0.35; } return messV; };
  /** Pogled prati ono što ruke rade, a tijelo se okrene samo djelomično. */
  const watch = (p: THREE.Vector3, yaw0: number, turnK: number, dt: number) => { const dx = p.x - cam.position.x, dy = p.y - cam.position.y, dz = p.z - cam.position.z, k = 1 - Math.exp(-dt * 4.5); let dy0 = Math.atan2(-dx, -dz) - yaw0; dy0 = Math.atan2(Math.sin(dy0), Math.cos(dy0)); body.yaw += (yaw0 + dy0 * turnK - body.yaw) * k; body.pitch += (clamp(Math.atan2(dy, Math.hypot(dx, dz)) + 0.04, -1.3, -0.15) - body.pitch) * k; };
  let back: { to: View; from: { x: number; z: number; h: number; yaw: number; pitch: number }; t: number } | null = null; const relax = (q: { yaw: number; pitch: number }, dt: number) => { const k = 1 - Math.exp(-dt * 6); body.yaw += (q.yaw - body.yaw) * k; body.pitch += (q.pitch - body.pitch) * k; };

  // ---- micanje kante ----
  interface Haul { B: Bucket; root: THREE.Object3D; heavy: boolean; to: THREE.Vector3; off: THREE.Vector3; v: THREE.Vector3; on: boolean; done: boolean; t: number }
  let haul: Haul | null = null, pend: { B: Bucket; x: number; y: number; id: number } | null = null; const away = new THREE.Vector3(), tiltAxis = new THREE.Vector3(), htmp = new THREE.Vector3(), yaws = new Map([[room.bucket, room.bucket.rotation.y], [water.bucket as THREE.Object3D, water.bucket.rotation.y], [pot.group as THREE.Object3D, 0]]), UP = new THREE.Vector3(0, 1, 0);
  const startHaul = (B: Bucket, x: number, y: number) => { if (busy()) return; drift.set(0, 0, 0); follow.set(0, 0, 0); const h = aim(x, y, B.h), c = new THREE.Vector3(B.x, 0, B.z); haul = { B, root: B === PROPS.water ? water.bucket : B === PROPS.pot ? pot.group : room.bucket, heavy: B === PROPS.bucket, to: c.clone(), off: h ? c.clone().sub(h).setY(0) : new THREE.Vector3(), v: new THREE.Vector3(), on: false, done: false, t: 0 }; levelAxis = 0; };
  /** Kanta ne prolazi kroz zid, pločice na hrpi, vreću, radio, drugu kantu ni kroz mjesto gdje se radi. */
  const settleBucket = (B: Bucket) => {
    const box = (x: number, z: number, hx: number, hz: number) => { const nx = clamp(B.x, x - hx, x + hx), nz = clamp(B.z, z - hz, z + hz), dx = B.x - nx, dz = B.z - nz, d = Math.hypot(dx, dz), R2 = B.r + 0.006; if (d >= R2) return; if (d > 1e-5) { B.x = nx + dx / d * R2; B.z = nz + dz / d * R2; } else { const ox = hx - Math.abs(B.x - x), oz = hz - Math.abs(B.z - z); if (ox < oz) B.x = x + Math.sign(B.x - x || 1) * (hx + R2); else B.z = z + Math.sign(B.z - z || 1) * (hz + R2); } };
    for (let k = 0; k < 3; k++) {
      box(PROPS.stack.x, PROPS.stack.z, 0.21, 0.21); box(PROPS.bag.x, PROPS.bag.z, 0.11, 0.21); if (phase !== 'grout' && phase !== 'wash') box(TARGET[0], TARGET[1], PIECE.hx + 0.005, PIECE.hz + 0.005); if (!radio.broken) box(room.radio.group.position.x, room.radio.group.position.z, 0.14, 0.085); if (backTile.visible) box(backTile.position.x, backTile.position.z, 0.225, 0.225);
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
    const px = B.x, pz = B.z; B.x += v.x * dt; B.z += v.z * dt; settleBucket(B); v.set((B.x - px) / dt, 0, (B.z - pz) / dt); if (v.length() > 0.7) v.setLength(0.7); const sp = v.length();
    const fy = footing(B); if (fy > root.position.y + 0.006 && sp > 0.02) sound.plastic(0.3); root.position.set(B.x, root.position.y + (fy - root.position.y) * damp(16), B.z);
    // rub se pod povlačenjem malo nagne prema rukama
    if (sp > 1e-3) tiltAxis.lerp(htmp.set(v.z, 0, -v.x).multiplyScalar(-0.13), damp(9)); else tiltAxis.multiplyScalar(1 - damp(9)); const ta = tiltAxis.length(); root.quaternion.setFromAxisAngle(UP, yaws.get(root)!); if (ta > 1e-4) root.quaternion.premultiply(rq.setFromAxisAngle(htmp.copy(tiltAxis).divideScalar(ta), ta));
    if (B === PROPS.water) water.shake((v.x - ox) / dt, (v.z - oz) / dt, dt); sound.scrape(sp, H.heavy ? 1 : 0.5, 3); if (H.heavy) tire = Math.min(1, tire + dt * sp * 0.25); if (H.heavy && sp > 0.15 && now > gruntAt) { sound.grunt(0.4 + 0.3 * tire); gruntAt = now + 1.6; }
    // igrač ide za kantom na koljenima
    push.set(0, 0, 0); if (dist > 0.66) push.copy(away).multiplyScalar(-Math.min(0.55, (dist - 0.66) * 5)); creep.lerp(push, damp(6)); body.x = clamp(body.x + creep.x * dt, 0.25, 2.15); body.z = clamp(body.z + creep.z * dt, 0.72, HALL.knees); prev.copy(hp);
    if (H.done && sp < 0.02) { root.quaternion.setFromAxisAngle(UP, yaws.get(root)!); tiltAxis.set(0, 0, 0); sound.plastic(0.12); haul = null; sound.scrape(0, 0); setPos(); save(); }
  };

  // ---- pranje spužve ----
  let dunk: View & { t: number; beat: number; tw: number; flow: number } | null = null, soak = 0.3, dripT = 0, trail = 0; const skin = sponge.skin;
  const rinse = () => { if (busy()) return; dunk = { ...view(), t: 0, beat: 0, tw: 0, flow: 0 }; back = null; ptr.down = false; };
  /** Preko ruba se ide odozgo: uz kantu se ruka prvo digne, pa tek onda pomakne u stranu. Vraća je li još nad kantom ili uz nju. */
  let leave = false; const overRim = () => { const f = flat(solids.water, hp.x, hp.z), top = PROPS.water.h + water.bucket.position.y + 0.035; if (f > 0.125) return false; if (hp.y < top && f > -0.05) { const k = f > 0 ? 0.125 - f : 0; goal.x = hp.x + outward.nx * k; goal.z = hp.z + outward.nz * k; } goal.y = Math.max(goal.y, top + 0.05); return true; };
  const endDunk = () => { if (!dunk) return; const home: View = dunk; dunk = null; leave = true; goHome({ ...home }); skin.press = 0; person.grip.roll = 0; sponge.lock = false; for (const s of water.streams) s.r = 0; skin.reseed(); if (eggs.rinsed()) window.setTimeout(() => { sound.squeak(); eggs.say('egg.duck'); }, 900); };
  /** Točka na spužvi skupljenoj u uže, `s` metara ulijevo od desne šake i `y` od osi. */
  const ropeAt = (s: number, y: number, out: THREE.Vector3) => { const kp = Math.max(5 * skin.wring, 0.02), th = kp * s; sponge.root.updateMatrixWorld(true); return out.set(-Math.sin(th) / kp, 0.066 + (skin.wring < 0.4 && y ? -0.05 : 0), 0.004 - (1 - Math.cos(th)) / kp).applyMatrix4(sponge.root.matrixWorld).setY(hp.y + 0.066 + (skin.wring < 0.4 && y ? -0.05 : 0) + y); };
  /** Uroni, tri puta zgnječi pod vodom, digni i iscijedi objema rukama. */
  const dunkStep = (dt: number) => {
    const D = dunk!, B = PROPS.water, near = Math.hypot(B.x - base.x, B.z - base.z); if (near > 0.5) { const k = Math.min(0.9, (near - 0.48) * 4) * dt / near; body.x += (B.x - base.x) * k; body.z += (B.z - base.z) * k; if (near > 0.85) D.t = Math.min(D.t, 0.3); }
    D.t += dt; const off = Math.hypot(hp.x - B.x, hp.z - B.z); if (D.beat === 0 && off > 0.035) D.t = Math.min(D.t, 0.55); /* spušta se tek kad je iznad sredine */ const t = D.t, W = water.level + water.bucket.position.y; watch(v1.set(B.x - 0.03, t < 2.5 ? 0.2 : 0.29, B.z), D.yaw, 0.97, dt); const knead = t > 1.05 && t < 2.45 ? (t - 1.05) / 1.4 : -1, pulse = knead >= 0 ? Math.sin(knead * 3 * Math.PI * 2) : 0;
    goal.set(B.x - 0.012, t < 0.62 ? W + 0.2 : t < 2.5 ? W - 0.05 + 0.018 * pulse : W + 0.17, B.z + 0.004); if (t < 0.62) overRim(); if (t > 2.7) goal.addScaledVector(right, 0.035); if (knead >= 0) goal.x += 0.024 * Math.sin(knead * 3 * Math.PI * 2 + 1.1);
    if (D.beat === 0 && hp.y < W + 0.01 && t > 0.62) { D.beat = 1; sound.plunge(); water.ripple(hp.x, hp.z, 0.006); soak = 1; for (let i = 0; i < 7; i++) { const a = Math.random() * 6.28; water.drop(hp.x + Math.cos(a) * 0.07, W + 0.006, hp.z + Math.sin(a) * 0.05, Math.cos(a) * 0.25, 0.5 + 0.7 * Math.random(), Math.sin(a) * 0.25, 0.0013); } }
    if (knead >= 0 && D.beat <= 3 && knead > (D.beat - 1) / 3 + 0.08) { D.beat++; const out = grout.dirt * 0.62; water.release(hp.x, hp.z, 0.12 + out); water.ripple(hp.x + 0.03, hp.z, 0.004); sound.slosh(0.6 + 0.4 * Math.random()); grout.dirt = Math.max(water.murk * 0.14, grout.dirt - out); skin.rinse(0.62); }
    if (t > 2.5 && t < 2.5 + dt * 1.5) { sound.slosh(0.7); water.ripple(B.x, B.z, 0.005); grout.dirt = water.murk * 0.14; skin.rinse(0.9); }
    // lijeva šaka uhvati drugi kraj, spužva se skupi u uže, pa se šake okreću u suprotnim smjerovima; popusti, uhvati bolje i još jednom
    const g = person.grip, tight = jerk((t - 2.9) / 0.4) * (1 - jerk((t - 4.95) / 0.45)), first = jerk((t - 3.2) / 0.5), slack = jerk((t - 3.92) / 0.24) * (1 - jerk((t - 4.2) / 0.42)), tw = first * (1 - 0.6 * slack) * (1 - jerk((t - 4.85) / 0.3)), force = Math.max(0, tw - D.tw) / Math.max(dt, 1e-3); D.tw = tw;
    skin.press = 0.75 * Math.max(0, pulse); skin.wring = tight; skin.twist = tw + 0.02 * tw * Math.sin(now * 41); if (t > 2.5) { goal.y = W + 0.185; goal.x += tw * 0.0012 * Math.sin(now * 37); }
    g.k = jerk((t - 2.55) / 0.42) * (1 - jerk((t - 4.98) / 0.32)); g.roll = -0.62 * tw - 1e-4; sponge.lock = tight > 0.02; ropeAt(0.132, 0, a1); g.p.lerpVectors(a2.copy(hp).addScaledVector(right, -0.125).setY(hp.y + 0.066), a1, tight); g.yaw = sponge.root.rotation.y - 0.6 * tight;
    if (t > 3.2 && D.beat < 10) { D.beat = 10; sound.wring(0.95); sound.grunt(0.25); } if (t > 4.25 && D.beat < 11) { D.beat = 11; sound.wring(0.6); sound.grunt(0.45); buzz(14); }
    // voda: dok se steže teče u mlazovima, zatim se mlaz prekine i ostane kapanje
    if (t > 2.5) {
      const spare = Math.max(0, soak - 0.3), lift3 = t < 2.95 ? 0.5 * (1 - jerk((t - 2.5) / 0.45)) : 0, flow = lift3 + Math.min(1.6, 0.62 * force + 0.16 * tw) * Math.min(1, spare * 2.4); soak = Math.max(0.3, soak - dt * flow * 0.5);
      water.streams.forEach((s, i) => { const at3 = tight > 0.4 ? [0.066, 0.05, 0.083, 0.036, 0.097][i] : [0.05, 0.02, 0.09, -0.01, 0.11][i], share = clamp(flow * 1.9 - i * 0.24, 0, 1); ropeAt(at3 + 0.003 * Math.sin(now * 3 + i * 2), -0.017 + 0.004 * Math.abs(at3 - 0.066) / 0.03, a1); Object.assign(s, { x: a1.x, y: a1.y, z: a1.z, r: share > 0.12 ? 0.0013 + 0.0032 * share : 0 }); });
      D.flow += (flow > 0.05 ? 7 + 34 * flow : 5 * spare + 1.2) * dt; while (D.flow > 1) { D.flow--; ropeAt(0.066 + (Math.random() - 0.5) * 0.09, -0.018, a1); water.drop(a1.x, a1.y, a1.z + (Math.random() - 0.5) * 0.012, (Math.random() - 0.5) * 0.05, -0.1, (Math.random() - 0.5) * 0.05, 0.0014 + 0.0013 * Math.random()); }
    }
    if (t > 5.4) endDunk();
  };
  let armYawS = 0;

  // ---- dizanje pločice ----
  interface Lift { home: View; t: number; hold: number; from: TilePose; peeled: boolean; next: number; hand: THREE.Vector3; grab: number; yaw: number; pitch: number; bx: number }
  let lift: Lift | null = null; const lp = new THREE.Vector3(), lq = new THREE.Quaternion(), le = new THREE.Euler(0, 0, 0, 'YXZ'), tm = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  const THREADS = 110, threads = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), room.mortarMat, THREADS), thread: { lx: number; lz: number; x: number; y: number; z: number; max: number }[] = []; threads.frustumCulled = false; threads.castShadow = true; threads.visible = false; scene.add(threads);
  /** Što je masa punija i starija, to dulje drži. */
  const startLift = () => { if (busy()) return; const [sx, sz] = openSpot(0.202, body.x > 0.65 ? -0.385 : 0.45, -0.1); backTile.position.x = sx; backTile.position.z = sz; levelAxis = 0; wiping = false; info = adhesive.info(tile); const home = view(); back = null; lift = { home, t: 0, hold: 0.9 + 1.7 * info.contact * info.fill + 1.6 * clamp((age - 200) / 160, 0, 1), from: { ...tile }, peeled: false, next: 0, hand: new THREE.Vector3(), grab: 0, yaw: body.yaw, pitch: body.pitch, bx: body.x }; };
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
    if (ptr.touch || Math.hypot(ptr.x - b.to.px, ptr.y - b.to.py) < 3) { if (!ptr.down) aimP.set(b.to.ax, aimP.y, b.to.az); } else if (ptr.over || ptr.down) setPos();
    if (b.t >= 1) back = null;
  };
  const busy = () => !!(lift || dunk || haul || mix || rest || pick) || scoopT >= 0;
  /** Glava se nagne nad kantu, malo ulijevo od ruke, pa se vidi što se unutra događa. */
  const lean3 = new THREE.Vector3(), leanTo = new THREE.Vector3(); let leaning = 0; const peer = (x: number, z: number, side: number, off: number, h: number) => { const yf = facing(x, z), rx = Math.cos(yf), rz = -Math.sin(yf); leanTo.set(x - rx * side + Math.sin(yf) * off - body.x, h - body.h, z - rz * side + Math.cos(yf) * off - body.z); if (leanTo.length() > 0.42) leanTo.setLength(0.42); leaning = 3; };
  /** Priđi na koljenima dok rame nije na `d` metara od točke. */
  const near = (x: number, z: number, d: number, dt: number) => { const dx = x - base.x, dz = z - base.z, l = Math.hypot(dx, dz) || 1; if (l > d) { const k = Math.min(0.9, (l - d + 0.02) * 4) * dt / l; body.x = clamp(body.x + dx * k, 0.25, 2.15); body.z = clamp(body.z + dz * k, 0.72, HALL.knees); bob += k * l; } return l; };
  const facing = (x: number, z: number) => Math.atan2(base.x - x, base.z - z);
  /** Omjer mase koja je na gleteru mijenja kako se ljepilo ponaša i kako izgleda. */
  const consistency = () => { adhesive.runny = clamp((loadRatio - 1.1) / 0.35, 0, 1); adhesive.dry = clamp((0.9 - loadRatio) / 0.3, 0, 1); const k = 1 - 0.28 * adhesive.runny + 0.35 * adhesive.dry; adhesive.tone = k; room.mortarMat.color.setScalar(k); room.mortarMat.roughness = 0.75 - 0.35 * adhesive.runny + 0.2 * adhesive.dry; };
  const aq = new THREE.Quaternion(), aq2 = new THREE.Quaternion(), ae = new THREE.Euler(0, 0, 0, 'YXZ'), a1 = new THREE.Vector3(), a2 = new THREE.Vector3(), a3 = new THREE.Vector3(), a4 = new THREE.Vector3(), am = new THREE.Matrix4();

  // ---- grabljenje: gleter uđe krajem, povuče kroz masu i iznese je ----
  let scoopRoll = 0, plopped = false, scoopH = 0.72;
  const scoopStep = (dt: number) => {
    const B = PROPS.bucket, nd = near(B.x, B.z, 0.44, dt); body.h += (Math.max(0.86, scoopH) - body.h) * (1 - Math.exp(-dt * 5)); if (scoopT < 1.9) peer(B.x, B.z, 0.17, 0.2, 0.7); const back0 = load > 0.76 && !dipped; if (nd > 0.8) scoopT = Math.min(scoopT, 0.3); scoopT += dt; const k = scoopT, y0 = room.bucket.position.y, lvl = mortar.level + y0, yf = facing(B.x, B.z), rx = Math.cos(yf), rz = -Math.sin(yf), fx = Math.sin(yf), fz = Math.cos(yf), unload = back0 || scoopGot < 0; if (k === dt) plopped = false;
    watch(a1.set(B.x, y0 + (k < 1.9 ? Math.max(0.03, mortar.level - 0.02) : 0.16), B.z), scoopLook.yaw, 0.95, dt);
    let u = 0.02, v = -0.05, ty = 0.33 + y0; if (unload) { u = 0.02; v = 0; ty = 0.3 + y0; scoopRoll = 1.25 * jerk(k / 0.7) * (1 - jerk((k - 1.25) / 0.4)); if (k > 0.8 && !dipped) { dipped = true; scoopGot = -1; mortar.giveBack(load - 0.12, loadRatio); load = 0.12; sound.plop(); } } else {
      const deep = Math.max(0.018 + y0, lvl - 0.05), dn = jerk((k - 0.5) / 0.42), go3 = jerk((k - 0.92) / 0.62), up3 = jerk((k - 1.42) / 0.56); ty += (deep - ty) * dn; ty += (0.37 + y0 - ty) * up3; v += 0.1 * go3; scoopRoll = 1.2 * jerk(k / 0.4) * (1 - 0.92 * jerk((k - 1.88) / 0.45)); // ispravi se tek iznad ruba
      // zahvat slijedi stvarni vrh gletera
      const c = Math.cos(roll), sn = -Math.sin(roll), tx = hp.x + rx * 0.14 * c, tz = hp.z + rz * 0.14 * c, tipY = hp.y - 0.14 * sn; if (k > 0.85 && k < 1.75 && tipY < lvl + 0.012) { if (!dipped) { dipped = true; sound.scoop(); tire += 0.07; } const want = Math.max(0, Math.min(0.42 * (1 - 0.45 * mortar.runny), 0.75 - load + scoopGot) - scoopGot), part = Math.min(want, dt * 0.85); if (part > 0) { const rt = mortar.ratio, got = mortar.carve(tx + rx * 0.02 - fx * 0.012, tz + rz * 0.02 - fz * 0.012, tx + rx * 0.02 + fx * 0.012, tz + rz * 0.02 + fz * 0.012, part); if (got > 0) { loadRatio = (load * loadRatio + got * rt) / (load + got); load += got; scoopGot += got; consistency(); } } }
      if (k > 1.78 && !plopped && load > 0.2) { plopped = true; mortar.giveBack(0.02, loadRatio); load -= 0.02; sound.plop(); }
    }
    goal.set(B.x + rx * (u - 0.14 * Math.cos(scoopRoll)) + fx * v, ty + 0.14 * Math.sin(scoopRoll), B.z + rz * (u - 0.14 * Math.cos(scoopRoll)) + fz * v); /* donji kraj je onaj uz mali prst: šaka je kao pri rukovanju, palac gore */ yaw += (Math.atan2(-fx, fz) - yaw) * (1 - Math.exp(-dt * 10));
    // prvo gore, pa tek onda preko ruba
    if (k < 0.5) { const up = clamp((hp.y - B.h - y0 - 0.02) / 0.06, 0, 1); if (up < 1 && Math.hypot(hp.x - B.x, hp.z - B.z) > 0.12) { goal.x = hp.x + (goal.x - hp.x) * up; goal.z = hp.z + (goal.z - hp.z) * up; goal.y = Math.max(goal.y, B.h + y0 + 0.14); scoopT = Math.min(scoopT, 0.2); } }
    if (k > (unload ? 1.65 : 2.45)) { if (!unload && age > 5) age *= 0.7; scoopT = -1; goHome(scoopLook); if (mortar.litres < 0.14) { ui.sms(inbox.next('sms.empty')); smsAt = now + 20; } save(); }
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
  const startMix = () => { if (busy()) return; mix = { ...view(), mode: 'idle', t: 0, left: 0, full: 0, spin: 0, out: false, dug: false, drag: 0 }; back = null; wiping = false; levelAxis = 0; ptr.down = false; };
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
      a1.set(G.x - 0.02, G.h + 0.16 - 0.14 * jerk((k - 0.42) / 0.25) + 0.2 * jerk((k - 0.75) / 0.3), G.z); a1.lerp(a2.set(B.x, top + 0.12 - 0.03 * tip, B.z), toB); a1.y += 0.05 * Math.sin(Math.PI * toB); goal.copy(a1).sub(a2.set(-0.137, 0, 0).applyQuaternion(ladle.root.quaternion)); reach(goal, 17, dt); ladle.root.position.copy(hp);
      if (k > 0.66 && !M.dug) { M.dug = true; sound.dig(); M.drag = amt; mortar.puff(G.x, G.h + 0.05, G.z, 0.1); } const H = ladle.heap; H.visible = M.dug && M.drag > 0.02; H.scale.setScalar(Math.cbrt(Math.max(0.01, M.drag)));
      const pours = tip > 0.6 && M.drag > 0; if (pours) { const q = Math.min(M.drag, dt * amt / 0.7); M.drag -= q; if (M.drag < 1e-3) M.drag = 0; a3.set(-0.137, 0, 0).applyQuaternion(ladle.root.quaternion).add(hp); mortar.addPowder(q, B.x + (a3.x - B.x) * 0.5 + (Math.random() - 0.5) * 0.07, B.z + (a3.z - B.z) * 0.5 + (Math.random() - 0.5) * 0.07); a4.set(Math.cos(yf), 0, -Math.sin(yf)); const px = a3.x, py = a3.y, pz = a3.z; a3.y -= 0.03; mortar.fall(a3, a4, 0.052, mortar.level + y0); mortar.dust(px, py - 0.03, pz, Math.ceil(dt * 900)); if (Math.random() < dt * 26) mortar.puff(B.x, mortar.level + y0 + 0.05, B.z, 0.12); } else mortar.fall(null); sound.pour(pours ? 1 : 0, true);
      if (k > 2.8) { mortar.fall(null); M.left = Math.max(0, Math.round((M.left - amt) * 100) / 100); M.t = 0.0; M.dug = false; tire += 0.03; if (M.left <= 0) { sound.scrape(0, 0); M.mode = 'idle'; save(); } }
    } else if (M.mode === 'stir') {
      const lim = Math.max(0.03, mortar.radius - 0.056), h = ptr.over || ptr.down ? aim(ptr.x, ptr.y, mortar.level + y0) : null; if (h) mixAt.set(h.x - B.x, 0, h.z - B.z); if (mixAt.length() > lim) mixAt.setLength(lim); const inn = k > 0.75 && !M.out, bottom = 0.022 + y0; goal.set(B.x + (inn ? mixAt.x : 0), M.out || k < 0.55 ? top + 0.05 : bottom, B.z + (inn ? mixAt.z : 0)); reach(goal, 11, dt); if (!M.out && hp.y < top) { const dx = hp.x - B.x, dz = hp.z - B.z, d = Math.hypot(dx, dz); if (d > lim) { hp.x = B.x + dx / d * lim; hp.z = B.z + dz / d * lim; } } hp.y = Math.max(bottom, hp.y);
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
  interface Shard { m: THREE.Mesh; i: number; seed: number; t: number; torn: boolean; done: boolean; g0: THREE.Vector3; gl: THREE.Vector3; q0: THREE.Quaternion; qh: THREE.Quaternion; pe: THREE.Vector3; qe: THREE.Quaternion }
  let pick: (View & { parts: { m: THREE.Mesh; i: number }[]; cur: Shard | null; queue: THREE.Mesh[]; total: number }) | null = null;
  const gone = new Set<number>(), rubble = new THREE.Group(), heapAt = { x: 0.715, z: 1.1 }, rubbleList: Broken[] = []; scene.add(rubble);
  const clearRubble = () => { rubble.clear(); rubbleList.length = 0; Object.assign(heapAt, { x: 0.715, z: 1.1 }); };
  const chip = (n: number, k: number) => { const v = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  /** Mjesto n-tog komada na hrpi. */
  const heapPose = (area: number, p: THREE.Vector3, q: THREE.Quaternion) => { const n = rubble.children.length, big = Math.min(1, area / 0.02), full = rubble.children.reduce((s, m) => s + Math.min(1, (m.userData.area as number) / 0.02), 0), layer = Math.floor(full / 2.6), a = n * 2.4 + chip(n, 1), rr = 0.035 + (0.075 + 0.045 * (1 - big)) * chip(n, 2) * (1 - Math.min(0.6, layer * 0.08)); /* sitni komadi se rasporede šire, pa hrpa raste koliko i krš */ p.set(heapAt.x + Math.cos(a) * rr, 0.0062 + layer * 0.0098, heapAt.z + Math.sin(a) * rr); q.setFromEuler(ae.set((chip(n, 3) - 0.5) * 0.2 * Math.min(1, layer), chip(n, 4) * 6.28, (chip(n, 5) - 0.5) * 0.2 * Math.min(1, layer), 'YXZ')); };
  const underside = (m: THREE.Mesh) => { const o = new THREE.Mesh(m.geometry, room.mortarMat); o.scale.set(0.84, 0.5, 0.84); o.position.y = -TILE.thick * 0.42; o.castShadow = true; m.add(o); };
  const loadRubble = (r0: NonNullable<SaveGame['rubble']>, broken: SaveGame['tileBroken'], left: number[]) => { Object.assign(heapAt, { x: r0.x, z: r0.z }); const put = (b: Broken, only?: number[]) => { for (const m of pieces(shatter(b, glaze))) { if (only && !only.includes(m.userData.id)) continue; underside(m); heapPose(m.userData.area, m.position, m.quaternion); rubble.add(m); } }; for (const b of r0.list) { put(b); rubbleList.push(b); } if (broken && left.length && shards) { put(broken, left); left.forEach(i => gone.add(i)); for (const m of pieces(shards)) if (gone.has(m.userData.id)) shards.remove(m); } };
  const startPick = () => {
    if (busy() || !shards || !tileBroken) return; if (levelGone) newLevel(); if (!rubbleList.length && !gone.size) { [heapAt.x, heapAt.z] = openSpot(0.17, body.x > 0.65 ? -0.385 : 0.45, -0.1); }
    tileMesh.updateMatrixWorld(true); landAll(); const parts = pieces(shards).map(m => ({ m, i: m.userData.id as number })), all = parts.length + gone.size; for (const q of parts) scene.attach(q.m); pick = { ...view(), parts, cur: null, queue: [], total: all }; back = null; levelAxis = 0; wiping = false; ptr.down = false; if (!parts.length) endPick(); // sve je već smrvljeno
  };
  /** Komad pod pokazivačem ili najbliži unutar deset centimetara. */
  const partAt = (x: number, z: number, d0 = 0.1) => { let best: THREE.Mesh | null = null; for (const { m } of pick!.parts) { if (pick!.cur?.m === m || pick!.queue.includes(m)) continue; a1.set(x, m.position.y, z).applyMatrix4(am.copy(m.matrixWorld).invert()); const [cx, cz] = m.userData.c, d = inPoly(m.userData.poly, a1.x + cx, a1.z + cz) ? 0 : Math.hypot(a1.x, a1.z); if (d < d0) { d0 = d; best = m; } } return best; };
  const pickAt = (near2 = 0.1) => { const m = partAt(aimP.x, aimP.z, near2); if (m && pick!.queue.length < 8) pick!.queue.push(m); };
  const nextShard = () => { const P = pick!, m = P.queue.shift(); if (!m) return; const i = P.parts.find(q => q.m === m)!.i; m.updateMatrixWorld(true);
    // hvata se za rub bliži igraču
    let best = -9; const gl = new THREE.Vector3(), [cx, cz] = m.userData.c, out = a2.set(base.x - m.position.x, 0, base.z - m.position.z).normalize(); for (const [x, z] of m.userData.poly as number[][]) { a1.set(x - cx, 0, z - cz); const v = a3.copy(a1).applyQuaternion(m.quaternion).dot(out); if (v > best) { best = v; gl.copy(a1); } } gl.multiplyScalar(0.86); const g0 = a1.copy(gl).applyQuaternion(m.quaternion).add(m.position).clone(), dir = a3.copy(m.position).sub(g0).setY(0); if (dir.lengthSq() < 1e-6) dir.copy(out).negate(); dir.normalize(); const axis = new THREE.Vector3(0, 1, 0).cross(dir), qe = new THREE.Quaternion(), pe = new THREE.Vector3(); heapPose(m.userData.area, pe, qe);
    P.cur = { m, i, seed: 0, t: 0, torn: false, done: false, g0, gl, q0: m.quaternion.clone(), qh: new THREE.Quaternion().setFromAxisAngle(axis, 0.95).multiply(m.quaternion), pe, qe }; };
  let tip3 = 0;
  const pickStep = (dt: number) => {
    const P = pick!, C = P.cur!, m = C.m, area = Math.min(1, m.userData.area / 0.02), quick = 1.55 - 0.55 * area, stick = 0.32 + 0.4 * info.contact * area, A = 0.5, CL = 0.2, Bt = A + CL + stick, E = Bt + 0.8, F = E + 0.34, small = 1 - THREE.MathUtils.smoothstep(m.userData.area, 0.0012, 0.004); near(C.t < Bt ? C.g0.x : heapAt.x, C.t < Bt ? C.g0.z : heapAt.z, 0.66, dt); if (C.t < A && C.t + dt * quick >= A && hp.distanceTo(C.g0) > 0.035) C.t = A - dt * quick * 1.01; C.t += dt * quick; /* sitno ide brže */ const t3 = C.t, G = a4.copy(C.g0); prev.copy(hp);
    if (t3 < A) { goal.copy(C.g0); goal.y += 0.001 + 0.055 * (1 - jerk(t3 / A)); reach(goal, 18, dt); fingers(0.3 * (1 - area), 0.28 * (1 - area), small, dt, 11); /* prije hvata se šaka rastvori, za veći komad šire */ } else {
      if (t3 < E) fingers(jerk((t3 - A) / CL), 0.55 * jerk((t3 - A) / CL) + 0.45 * jerk((t3 - Bt + 0.06) / 0.22), small, dt, 40); else fingers(0.12, 0.1, small, dt, 17); /* nad hrpom popusti i pusti komad */
      const pull = clamp((t3 - A - CL) / stick, 0, 1), k = jerk((t3 - Bt) / (E - Bt)); aq.copy(C.q0).slerp(C.qh, 0.16 * pull * pull + 0.84 * jerk((t3 - Bt) / 0.3)); if (k > 0.45) aq.slerp(C.qe, jerk((k - 0.45) / 0.55)); a1.copy(C.gl).applyQuaternion(C.qe).add(C.pe); G.y += 0.014 * pull * pull; G.lerp(a1, k); G.y += 0.17 * Math.sin(Math.PI * Math.pow(k, 0.8)); if (t3 < Bt) { G.x += 0.0007 * Math.sin(now * 61) * pull; tire = Math.min(1, tire + dt * 0.05); if (Math.random() < dt * 9) sound.strain(0.4 * pull); }
      if (t3 >= Bt && !C.torn) { C.torn = true; const poly = m.userData.poly as number[][]; adhesive.lift(tile, (x, z) => inPoly(poly, x, z)); underside(m); sound.peel(0.35); sound.shard(0.35); buzz(18); if (Math.random() < 0.3) sound.grunt(0.3); }
      hp.lerp(G, 1 - Math.exp(-dt * 45)); if (!C.done) { m.quaternion.copy(aq); m.position.copy(hp).sub(a1.copy(C.gl).applyQuaternion(aq)); }
      if (t3 >= E && !C.done) { C.done = true; m.position.copy(C.pe); m.quaternion.copy(C.qe); rubble.add(m); gone.add(C.i); P.parts = P.parts.filter(q => q.m !== m); const cr = shards?.userData.crumbs as THREE.InstancedMesh | undefined; if (cr) cr.count = Math.floor(cr.count * P.parts.length / (P.parts.length + 1)); sound.shard(0.9); buzz(12); }
      if (t3 > E + 0.13) hp.y += dt * 0.42;
    }
    tip3 += ((t3 > A + CL && t3 < E ? 0.25 : 0) - tip3) * (1 - Math.exp(-dt * 10)); picker.root.position.copy(hp); picker.root.position.y += 0.002; picker.root.rotation.set(-0.12 - tip3, facing(hp.x, hp.z), 0, 'YXZ'); if (t3 < E) watch(t3 < Bt ? C.g0 : hp, P.yaw, 0.55, dt); else relax(P, dt); hv.multiplyScalar(0.9);
    if (t3 > F) { P.cur = null; if (P.queue.length) nextShard(); else if (!P.parts.length) endPick(); else save(); }
  };
  const endPick = () => { goHome({ ...(pick as View) }); const b = back; pick = null; rubbleList.push({ ...tileBroken! }); gone.clear(); breakTile(null); tile.x += 0.03; tile.z += 0.05; tile.rot = 0; laid = false; coverage(); go('spread'); back = b; };

  // ---- pauza: boca ili cigareta ----
  interface Rest extends View { kind: 'drink' | 'smoke'; t: number; beat: number; stop: boolean; puff: number; wisp: number; left: number; ash: number }
  let rest: Rest | null = null, drunk = 0; const btl = room.bottle.group, bHome = btl.position.clone(), bQ = btl.quaternion.clone(), stubs: number[][] = [], stubG = new THREE.Group(); scene.add(stubG);
  const bottleLook = () => { const J = room.bottle.juice, h = Math.max(0.002, 0.165 * (1 - drunk)); J.scale.y = h; J.position.y = 0.006 + h / 2; J.visible = drunk < 0.98; };
  const addStub = (x: number, z: number, a: number) => { const c = makeCig(); c.set(0.02, 0); c.root.rotation.set(Math.PI / 2 - 0.05, a, 0, 'YXZ'); c.root.position.set(x, 0.0045, z); stubG.add(c.root); stubs.push([x, z, a]); water.spot(x + Math.sin(a) * 0.03, 0, z + Math.cos(a) * 0.03, 0.012, 0.5, 1e6); };
  const clearStubs = () => { stubG.clear(); stubs.length = 0; };
  // ---- skrivene šale ----
  const eggs = new Eggs(raw => { ui.sms(raw); sound.ding(); smsAt = Math.max(smsAt, now + 14); }); water.bucket.add(eggs.duck); let canHit = 0, golden = false, actAt = 0; const canRot = room.can.rotation.x;
  const overIt = (o: THREE.Object3D) => o.visible && ray.intersectObject(o, true)[0];
  const egg = (x: number, y: number) => {
    nd.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(nd, cam); if (tool && hp.distanceTo(cam.position) < 0.1) return false;
    if (overIt(eggs.duck)) { eggs.squeeze(); sound.squeak(); buzz(10); water.ripple(water.bucket.position.x, water.bucket.position.z, 0.004); if (Math.random() < 0.5) eggs.say('egg.duck'); return true; }
    if (overIt(room.can) || overIt(room.pipe)) { canHit = 1; sound.knock(); buzz(12); if (eggs.knock('pipe', 3, now)) window.setTimeout(() => { sound.burp(); eggs.say('egg.pipe'); }, 350); return true; }
    if (overIt(room.tag)) { sound.tap(0.15, 1); if (eggs.knock('tag', 3, now)) eggs.say('egg.tag'); return true; }
    return false;
  };
  ui.onTop.version = () => { sound.start(); sound.click(); if (golden || !eggs.knock('gold', 7, performance.now() / 1000)) return; golden = true; trowel.root.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.metalness === 1) { m.color.setHex(0xffb52e); m.needsUpdate = true; } }); sound.good(); eggs.say('egg.gold'); };
  for (const k of ['pointerdown', 'keydown', 'wheel'] as const) addEventListener(k, () => { actAt = now; }, { passive: true });
  const eggStep = (dt: number) => {
    eggs.update(dt, now, water.level, !!dunk); if (canHit > 0.01) { canHit *= Math.exp(-dt * 5); room.can.rotation.x = canRot + 0.05 * canHit * Math.sin(now * 46); }
    if (working() && now - actAt > 75) { actAt = now + 420; eggs.say('egg.idle'); }
  };
  const overPause = (x: number, y: number): 'drink' | 'smoke' | null => { nd.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(nd, cam); return ray.intersectObject(btl, true).length ? 'drink' : ray.intersectObject(room.cigs, true).length ? 'smoke' : null; };
  const startRest = (kind: 'drink' | 'smoke') => { breakMenu = false; if (busy()) return; if (kind === 'drink' && drunk > 0.95) { note = { text: 'rest.empty', till: now + 4 }; return; } rest = { ...view(), kind, t: 0, beat: 0, stop: false, puff: 0, wisp: 0, left: 1, ash: 0 }; back = null; wiping = false; levelAxis = 0; ptr.down = false; if (kind === 'smoke') cig.set(1, 0); };
  /** Šaka oko dršcaste stvari: os Y prati predmet, zapešće gleda prema ramenu. */
  const GRIP = 0.14, wrap = (p: THREE.Vector3, axis: THREE.Vector3, who: Tool = fist) => { a3.copy(base).sub(p); a3.addScaledVector(axis, -a3.dot(axis)); if (a3.lengthSq() < 1e-6) a3.set(0, 0, 1); a3.normalize(); who.root.quaternion.setFromRotationMatrix(am.makeBasis(new THREE.Vector3().crossVectors(axis, a3), axis, a3)); };
  const camPt = (x: number, y: number, z: number, out: THREE.Vector3) => out.set(x, y, z).applyQuaternion(cam.quaternion).add(cam.position);
  const drinkStep = (dt: number) => {
    const R = rest!, damp = (q: number) => 1 - Math.exp(-dt * q), G = person.grip; if (R.t < 0.7) near(bHome.x, bHome.z, 0.74, dt); prev.copy(hp);
    if (R.t < 0.7) {
      // priđi raširenom šakom s desne strane boce, primakni dlan i tek onda stisni prste
      const g = R.puff; goal.copy(bHome); goal.y += GRIP; wrap(goal, a2.set(0, 1, 0), grasp); a4.set(1, 0, 0).applyQuaternion(grasp.root.quaternion); goal.addScaledVector(a4, 0.115 * (1 - jerk(g / 0.62))); grasp.open = 1 - jerk((g - 0.62) / 0.38);
      if (g === 0) { goal.y += 0.05 * (1 - jerk(R.t / 0.5)); goal.z += 0; reach(goal, 15, dt); a3.set(hp.x - base.x, 0, hp.z - base.z); const al = a3.dot(fwd), la = a3.dot(right); hp.addScaledVector(fwd, Math.max(0, Math.sqrt(Math.max(0, 0.4 * 0.4 - la * la)) - al)); /* ispred prsa, ne kroz njih */ if (R.t > 0.35 && hp.distanceTo(goal) < 0.02) R.puff = 0.001; } else { R.puff += dt / 0.42; hp.lerp(goal, damp(30)); hv.set(0, 0, 0); }
      R.t = R.puff >= 1 ? 0.7 : Math.min(0.69, R.t + dt); grasp.root.position.copy(hp); wrap(hp, a2.set(0, 1, 0), grasp); watch(bHome, R.yaw, 0.8, dt); return;
    }
    R.t += dt; const t3 = R.t;
    if (R.beat === 0) { R.beat = 1; sound.plastic(0.12); btl.parent!.updateMatrixWorld(); }
    const chest = jerk((t3 - 0.7) / 0.85) * (1 - jerk((t3 - 5.2) / 0.95)), mouth = jerk((t3 - 2.15) / 0.65) * (1 - jerk((t3 - 4.55) / 0.55)); a1.copy(bHome); a1.y += 0.03 * Math.sin(Math.PI * chest); a2.set(body.x, 0, body.z).addScaledVector(fwd, 0.33).addScaledVector(right, 0.06); a2.y = body.h - 0.4; a1.lerp(a2, chest); const axis = new THREE.Vector3(0, 1, 0); camPt(0.0, -0.062, -0.052, a2); const ax2 = new THREE.Vector3(0.12, -0.2 - 0.12 * Math.sin(Math.max(0, t3 - 2.8) * 1.4), 0.95).normalize().applyQuaternion(cam.quaternion); axis.lerp(ax2, mouth).normalize(); a2.addScaledVector(ax2, -0.292); a1.lerp(a2, mouth); btl.position.copy(a1); btl.quaternion.setFromUnitVectors(a2.set(0, 1, 0), axis).multiply(bQ); hp.copy(a1).addScaledVector(axis, GRIP); wrap(hp, axis, grasp); grasp.open = jerk((t3 - 6.15) / 0.2); if (t3 > 6.3) hp.addScaledVector(a4.set(1, 0, 0).applyQuaternion(grasp.root.quaternion), 0.13 * jerk((t3 - 6.3) / 0.35)); grasp.root.position.copy(hp); hv.set(0, 0, 0);
    // lijeva odvrne čep pa ga vrati
    const cp = t3 < 2.3 ? jerk((t3 - 1.3) / 0.35) * (1 - jerk((t3 - 1.95) / 0.3)) : jerk((t3 - 5.0) / 0.2) * (1 - jerk((t3 - 5.35) / 0.2)); G.k = cp; if (cp > 0) { G.p.copy(a1).addScaledVector(axis, 0.331 + 0.24 * (1 - cp)).addScaledVector(right, -0.02); G.yaw = facing(G.p.x, G.p.z) - 0.6 + 0.5 * Math.sin(t3 * 14) * cp; } if (t3 > 1.8 && R.beat === 1) { R.beat = 2; sound.fizz(); } room.bottle.cap.visible = t3 < 1.8 || t3 > 5.3;
    if (t3 > 2.85 && t3 < 4.5 && t3 > 2.85 + (R.beat - 2) * 0.52) { R.beat++; sound.gulp(); drunk = Math.min(1, drunk + 0.035); bottleLook(); tire = Math.max(0.05, tire - 0.13); buzz(8); }
    const look = 0.12 * mouth; body.pitch += ((mouth > 0.05 ? look : -0.35) - body.pitch) * damp(mouth > 0.05 ? 4 : 2.5); if (t3 > 5.2) watch(bHome, R.yaw, 0.6, dt);
    if (t3 > 4.75 && R.beat < 20) { R.beat = 20; if (Math.random() < 0.45) sound.burp(); else sound.sigh(1); }
    if (t3 > 6.15 && R.beat < 30) { R.beat = 30; btl.position.copy(bHome); btl.quaternion.copy(bQ); sound.plastic(0.15); } if (t3 > 6.15) { btl.position.copy(bHome); btl.quaternion.copy(bQ); }
    if (t3 > 6.68) { G.k = 0; goHome({ ...(R as View) }); rest = null; save(); }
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
        const e = t3 - LIT - PUFFS * CYC, ox = clamp(body.x + right.x * 0.24 + fwd.x * 0.2, 0.3, 2.1), oz = Math.max(TARGET[1] + PIECE.hz + 0.17, body.z + right.z * 0.24 + fwd.z * 0.2), k = jerk(e / 1.0); P.set(ox, 0.012, oz); const spot = P.clone(); rD.lerp(a1.set(0.25, -0.9, -0.2).normalize(), k).normalize(); a1.copy(P); a1.y += 0.03 + R.left * 0.045; P.copy(rest3).lerp(a1, k); if (e > 1) { P.y -= 0.022 * jerk((e - 1) / 0.2); P.x += 0.004 * Math.sin(e * 24); } hold(P, rD); watch(spot, R.yaw, 0.6, dt); if (e > 1.1 && R.beat < 9) { R.beat = 9; sound.hissOut(); } glow = e > 1.15 ? 0 : 0.35;
        if (e > 1.55) { cig.root.visible = false; addStub(ox, oz, Math.random() * 6.28); if (stubG.children.length > 12) { stubG.remove(stubG.children[0]); stubs.shift(); } goHome({ ...(R as View) }); rest = null; save(); return; } }
    }
    cig.set(Math.max(0.05, R.left), R.ash); cig.glow(glow); tire = Math.max(0.05, tire - dt * 0.02); if (glow > 0.2) { R.left -= dt * 0.006; R.ash += dt * 0.0007; R.wisp += dt * (glow > 1.4 ? 40 : 30); cig.root.updateMatrixWorld(true); cig.tip.getWorldPosition(a1); while (R.wisp > 1) { R.wisp--; smoke.add(a1, a2.set((Math.random() - 0.5) * 0.006, 0.12 + 0.03 * Math.random(), (Math.random() - 0.5) * 0.006), 0.0085, 0.8, 2.6 + Math.random() * 1.4); } }
  };

  const clockText = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let askV = true, askT = 0; const askNow = () => { if (now > askT) { askV = askOk(); askT = now + 0.4; } return askV; };
  const hud = () => {
    ui.wrist(canWrist() ? { v: Math.round(wrNow() / REST), hand: handOn, knob: touch || ptr.touch } : phase === 'place' && dropT < 0 && working() && (touch || ptr.touch) ? { v: Math.round(shownRot() * 10) / 10, hand: true, knob: true, tile: true } : null); ui.level(null);
    if (!mix) ui.mixer(null);
    if (haul) { ui.hint = t('hint.haul'); ui.setButtons([]); return; }
    if (mix) {
      const m = mix, ok = mortar.mixed >= 0.96, raw = mortar.mixed < 0.96; ui.showSlider(false); ui.setGauges([[t('g.water'), `${num(mortar.w, 2)} l`], [t('g.powder'), `${num(mortar.p, 2)} kg`], [t('g.mixed'), `${num(mortar.mixed * 100, 0)} %`, mortar.mixed]]);
      const S = mixNeed(), pouring = m.mode === 'water' || m.mode === 'powder', full = mortar.litres > FULL - 0.4, step = m.mode === 'idle' ? S.step : null, amt = step ? ui.mixAt : 0;
      ui.mixer({ at: pouring ? m.mode as 'water' | 'powder' : m.mode === 'stir' ? 'stir' : S.step ?? (ok ? 'done' : 'stir'), step, max: step === 'water' ? clamp(1.6 - mortar.w, 0, 1.6) : clamp(6.2 - mortar.p, 0, 6), need: S.need, zone: S.zone });
      ui.hint = m.mode === 'water' ? t('mix.water') : m.mode === 'powder' ? t('mix.powder') : m.mode === 'stir' ? t(ok ? mortar.runny > 0.05 ? 'mix.runny' : mortar.dry > 0.05 ? 'mix.dry' : 'mix.good' : 'mix.stir')
        : step === 'water' ? S.need ? t('mix.addWater', { v: num(S.need, 2) }) : t(mortar.p > 0.05 && mortar.dry > 0.05 ? 'mix.dry' : 'mix.first') : step === 'powder' ? S.need ? t(mortar.p > 0.05 ? 'mix.addPowder' : 'mix.then', { w: num(mortar.w, 2), p: num(S.need, 1) }) : t(mortar.p > 0.05 && mortar.runny > 0.05 ? 'mix.runny' : 'mix.thenRaw') : raw ? t('mix.ready', { b: t('btn.stir') }) : t('mix.good');
      const more: Btn[] = full ? [] : [...(step !== 'water' ? [{ label: t('btn.moreWater'), run: () => { m.want = 'water' as const; } }] : []), ...(step !== 'powder' && mortar.w > 0.02 ? [{ label: t('btn.morePowder'), run: () => { m.want = 'powder' as const; } }] : [])];
      ui.setButtons(m.mode === 'stir' ? [ok && S.step === null ? { label: t('btn.mixDone'), run: () => { m.out = m.leave = true; }, main: true } : { label: t('btn.stirOut'), run: () => { m.out = true; }, main: ok }] : m.mode !== 'idle' ? [] : step
        ? [{ label: t(step === 'water' ? 'mix.doWater' : 'mix.doPowder', { v: num(amt, step === 'water' ? 2 : 1) }), run: () => ui.onMix(step, ui.mixAt), main: true }, ...more, ...(m.want ? [{ label: t('btn.cancel'), run: () => { m.want = undefined; } }] : [{ label: t('btn.back'), run: endMix }])]
        : raw ? [{ label: t('btn.stir'), run: () => { m.mode = 'stir'; m.t = 0; m.out = false; mixAt.set(0, 0, 0); }, main: true }, ...more, { label: t('btn.back'), run: endMix }] : [{ label: t('btn.mixDone'), run: endMix, main: true }, ...more]); return;
    }
    if (pick) { const P = pick; ui.showSlider(false); ui.hint = t(P.cur ? 'pick.carry' : 'pick.hint', { n: P.parts.length }); ui.setGauges([[t('g.shards'), `${P.total - P.parts.length} / ${P.total}`, 1 - P.parts.length / P.total]]); ui.setButtons([]); return; }
    if (rest) { ui.showSlider(false); ui.hint = t(rest.kind === 'drink' ? 'rest.drink' : 'rest.smoke'); ui.setButtons(rest.kind === 'smoke' && rest.t > 5.5 && !rest.stop ? [{ label: t('btn.stub'), run: () => { if (rest) rest.stop = true; } }] : []); return; }
    if (scoopT >= 0) { ui.hint = t(phase === 'grout' ? scoopGot < 0 ? 'btn.gunload' : 'hint.gscooping' : load > 0.76 ? 'btn.unload' : 'hint.scooping'); ui.setButtons([]); return; }
    if (dunk) { ui.hint = t(dunk.t > 2.5 ? 'hint.rinse' : 'btn.rinse'); ui.showSlider(false); ui.setButtons([]); return; }
    if (lift) { const L = lift, b = 0.95 + L.hold; ui.hint = t(L.t < b ? 'hint.pry' : L.t < b + 0.95 ? 'hint.peel' : 'hint.look'); ui.showSlider(false); ui.setButtons([]); return; }
    if (phase === 'report' || phase === 'done') { ui.hint = ''; ui.setButtons(ui.open || veil ? [] : [{ label: t(phase === 'report' ? 'r.title' : 'r.final'), run: reopen, main: true }]); ui.setGauges([]); return; }
    const g: [string, string, number?][] = [], b: Btn[] = [], it = job.mode === 'it';
    if (phase !== 'grout' && phase !== 'wash') g.push([t('g.tile'), `${nth()} / ${wanted}`, (nth() - 1) / wanted]);
    if (it) { g.push([`KER#${101 + job.ticket}`, list('day')[weekday(job)]]); if (job.debt) g.push([t('g.debt'), String(job.debt)]); if (job.ask && phase !== 'grout' && phase !== 'wash') g.push([t(`ask.${job.ask}`), askNow() ? '✓' : '✗']); } else { const D = due(), left = D - job.clock; g.push([t(left > 0 ? 'g.due' : 'g.late'), clockText(Math.abs(left)), Math.max(0, left / D)]); }
    if (phase !== 'grout' && phase !== 'wash') g.push([t('g.adh'), t(age < 240 ? 'g.fresh' : age < 360 ? 'g.skin' : 'g.dead'), 1 - age / 360]);
    const mess = phase === 'spread' || phase === 'bed' ? messNow() : 0; if (mess > 4 && settings.assist) g.push([t('g.mess'), `${num(mess, 0)} cm²`]);
    const swap: Btn = { label: t(wiping ? (phase === 'bed' ? 'btn.hammer' : 'btn.trowel') : 'btn.sponge'), run: () => { wiping = !wiping; ui.showSlider(!wiping); }, main: !wiping && mess > 25 };
    if (wiping && (phase === 'spread' || phase === 'bed')) { const call = phase === 'bed' && laid && !riding && !tileBroken, clean = call && mess < 1; ui.hint = t(clean ? 'hint.clean' : soak > 0.5 ? 'hint.drip' : grout.dirt > 0.7 ? 'hint.dirty' : age > 300 ? 'hint.dried' : 'hint.wipe'); if (call) b.push({ label: t('btn.investor'), run: report, main: clean }); b.push(swap, { label: t('btn.rinse'), run: rinse, main: !clean && grout.dirt > 0.7 }); } else if (phase === 'spread') {
      g.push([t('g.load'), `${num(load * 1.6, 1)} kg`, load / 0.75]); ui.hint = load > 1.1 ? t('hint.full') : load < 0.01 && !(covered > 0.9 && !thin && !heaped && mess <= 25) ? t(mortar.litres < 0.14 ? 'hint.noMortar' : covered > 0.05 ? 'hint.empty' : 'hint.scoop') : mess > 25 ? t('hint.mess') : heaped ? t('hint.heap') : thin ? t('hint.thin') : covered > 0.6 ? t('hint.enough', { p: Math.round(covered * 100) }) : t(ptr.touch || touch ? 'hint.spreadTouch' : 'hint.spread');
      b.push({ label: t(load > 0.76 ? 'btn.unload' : 'btn.scoop'), run: scoop, main: (load < 0.01 && mortar.litres > 0.14 && !(covered > 0.9 && !thin)) || load > 0.76, off: load <= 0.76 && mortar.litres < 0.14 }, { label: t('btn.takeTile'), run: () => go('place'), main: covered > 0.9 && mess < 25 && !thin, off: covered < 0.25 }, swap);
    } else if (phase === 'place') { const T = ptr.touch || touch, ok = homed(); if (dropT >= 0) ui.hint = ''; else { ui.hint = t(ok ? T ? 'hint.placeOkTouch' : 'hint.placeOk' : T ? 'hint.placeTouch' : park ? 'hint.parked' : 'hint.place'); b.push({ label: t('btn.drop'), run: drop, main: true }, { label: t('btn.quarter'), run: () => quarter(1) }); } }
    else if (phase === 'bed' && tileBroken) { ui.hint = t(tileBroken.more?.length ? 'crack.more' : 'crack'); ui.showSlider(false); b.push({ label: t('btn.clear'), run: startPick, main: true }); } else if (phase === 'bed' && riding) { ui.hint = t('hint.over'); ui.showSlider(false); b.push({ label: t('btn.lift'), run: startLift, main: true }); } else if (phase === 'bed') {
      const m = measure(); if (it) g.push([t('g.tests'), `${green()} / 2`]); if (settings.assist && (it || levelAxis)) g.push([t('g.left'), `${mm(m.left)} mm`], [t('g.top'), `${mm(m.top)} mm`], [t('g.step'), `${m.lip > 0 ? '+' : ''}${mm(m.lip)} mm`]); const L = levelAxis && !levelBroken ? readLevel() : null; if (L) ui.level({ v: L.v, ok: L.ok, wide: L.wide, limit: LIMITS[job.mode].tilt * 0.7 });
      const even = L ? L.both : holds(0) && holds(1), proud = m.lip > LIMITS[job.mode].lip;
      ui.hint = L && !(stuckTill > now) && !L.both ? L.ok ? t('lvl.turn') : t('lvl.high', { s: L.side }) : even && !(stuckTill > now) && !(info.fill > 0.88 && m.lip > 0.0015) && m.lip <= 0.01 && m.lip >= -0.001 ? proud ? t('lvl.flush', { v: mm(m.lip) }) : t(L ? 'lvl.done' : 'lvl.call') : t(stuckTill > now ? 'hint.stuck' : (info.fill > 0.88 && m.lip > 0.0015) || m.lip > 0.01 ? 'hint.thick' : m.lip < -0.001 ? 'hint.sunk' : it ? 'hint.bed' : 'hint.proBed');
      if (L) b.push({ label: t('btn.levelTurn'), run: () => setLevel(3 - levelAxis), main: L.ok && !L.both }, { label: t('btn.levelOff'), run: () => setLevel(0), main: L.both && !proud }, { label: t('btn.investor'), run: report }); else b.push({ label: t('btn.investor'), run: report, main: true }, levelBroken ? { label: t('btn.newLevel'), run: () => { newLevel(); setLevel(0); } } : { label: t('btn.level'), run: () => setLevel(1) }, swap, { label: t('btn.lift'), run: startLift });
    } else if (phase === 'grout') {
      if (pot.l < 0.05 && grout.load < 0.006 && !busy() && grout.stats().mean < 0.95) { pot.fill(1.4); note = { text: 'hint.gmore', till: now + 5 }; sound.plastic(0.4); }
      const s = grout.stats(), full = s.mean > 0.95 && s.min > 0.78, low4 = s.mean > 0.95 && !full, st = steepness(gAngle), out = mustEmpty(); if (grout.dragged > 0.7) gMsg = now + 2.5;
      g.push([t('g.load'), `${num(grout.load * 1.8, 2)} kg`, grout.load / FULL_FLOAT], [t('g.fill'), `${num(s.mean * 100, 0)} %`, s.mean], [t('g.film'), `${num(s.film * 100, 0)} %`, s.film]);
      ui.hint = t(gMsg > now ? 'hint.galong' : grout.load > FULL_FLOAT * 1.25 ? 'hint.gfull' : low4 && grout.load > 0.006 ? 'hint.gshallow' : full ? s.film > 0.03 ? st > 0.5 ? 'hint.gclean' : 'hint.gsteep' : 'hint.gdone' : grout.load < 0.006 ? 'hint.gscoop' : st > 0.5 ? 'hint.gflat' : 'hint.grout', { r: rowOf(s.worst) + 1, c: colOf(s.worst) + 1 });
      b.push({ label: t(out ? 'btn.gunload' : 'btn.gscoop'), run: dip, main: out ? grout.load > FULL_FLOAT * 1.25 : !full && grout.load < 0.006, off: !out && (pot.l < 0.03 || grout.load > FULL_FLOAT * 0.85) }, { label: t('btn.wait'), run: () => { pot.take(pot.group.position.x, pot.group.position.z, -grout.load); grout.load = 0; grout.set = 0; go('wash'); }, main: full && s.film < 0.04, off: s.mean < 0.3 });
    } else if (phase === 'wash') {
      const s = grout.stats(); g.push([t('g.set'), `${num(grout.set * 100, 0)} %`, grout.set], [t('g.fill'), `${num(s.mean * 100, 0)} %`, s.mean], [t('r.haze'), `${num(s.haze * 100, 0)} %`, s.haze]); ui.hint = t(soak > 0.5 ? 'hint.drip' : grout.dirt > 0.7 ? 'hint.dirty' : s.film > 0.06 && grout.set >= 0.35 ? 'hint.gthick' : grout.set < 0.35 ? 'hint.wait' : grout.set < 0.8 ? 'hint.wash' : 'hint.late');
      b.push({ label: t('btn.finish'), run: finish, main: s.haze < 0.05 }, { label: t('btn.rinse'), run: rinse, main: grout.dirt > 0.7 });
    }
    if (phase === 'spread' && !wiping && mortar.litres < 0.95) b.push({ label: t('btn.mix'), run: startMix, main: mortar.litres < 0.14 || mortar.mixed < 0.96 });
    if (phase !== 'place' && !(phase === 'bed' && tileBroken)) { if (breakMenu) { b.length = 0; b.push({ label: t('btn.drink'), run: () => startRest('drink') }, { label: t('btn.smoke'), run: () => startRest('smoke') }, { label: t('btn.back'), run: () => { breakMenu = false; } }); } else if (tire > 0.42) b.push({ label: t('btn.break'), run: () => { breakMenu = true; }, main: false }); }
    if (it && phase === 'bed' && commit) b.push({ label: t('btn.undo', { n: job.undos }), run: undo, off: job.undos <= 0, main: !!tileBroken && job.undos > 0 });
    if (eyeOn) ui.hint = t('hint.eye');
    if (note.till > now) ui.hint = t(note.text as 'rest.empty', note.v);
    ui.setGauges(g); ui.setButtons(b);
  };

  // ---- veličina i prilagodba brzini uređaja ----
  let scale = Math.min(devicePixelRatio, low ? 1.5 : 1.75, Math.max(0.75, Math.sqrt(2.1e6 / (innerWidth * innerHeight)))); // na velikom ekranu radije glatko nego sitnije
  const resize = () => { renderer.setPixelRatio(1); renderer.setSize(Math.round(innerWidth * scale), Math.round(innerHeight * scale), false); post.setSize(Math.round(innerWidth * scale), Math.round(innerHeight * scale)); cam.aspect = innerWidth / innerHeight; dm.uniforms.uS.value = innerHeight * scale; };
  addEventListener('resize', resize); resize();
  let slow = 0, fast = 0;

  // ---- pokret ruke ----
  let last = 0;
  /** Koliko se rame može pomaknuti naprijed kad se trup nagne i zakrene. */
  const LEAN = 0.24, right = new THREE.Vector3(), fwd = new THREE.Vector3(), shoulder = new THREE.Vector3(), base = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  /** Odloži alat: ruka ode do tijela i vrati se s novim. */
  const stow = () => { hp.copy(base).addScaledVector(right, 0.12).addScaledVector(fwd, 0.1); hp.y = 0.3; hv.set(0, 0, 0); };
  /** Šaka je masa na opruzi mišića: ubrzava, koči i kasni za pogledom. */
  /** Visina plohe na koju pada kap. */
  const groundAt = (x: number, z: number) => { const c = Math.cos(tile.rot), q = Math.sin(tile.rot), dx = x - tile.x, dz = z - tile.z; return laidAt(x, z) >= 0 ? TOP : tileMesh.visible && laid && Math.abs(c * dx - q * dz) < PIECE.hx && Math.abs(q * dx + c * dz) < PIECE.hz ? tile.y + TILE.thick : 0; };
  bits.ground = radio.debris.ground = groundAt;
  /** Visina onoga što leži pod čekićem: libela ili komadi. */
  const onTop = (x: number, z: number) => { let y = Math.max(bits.top(x, z), radio.debris.top(x, z)); if (levelAxis && !levelGone) { const c = Math.cos(levelPos.rot), s = Math.sin(levelPos.rot), dx = x - levelPos.x, dz = z - levelPos.z, lx = c * dx - s * dz; if (Math.abs(lx) < 0.2 && Math.abs(s * dx + c * dz) < 0.03) { let k = 0; for (const q of dents) k += q.d * Math.exp(-(((lx - q.x) / 0.026) ** 2)); y = Math.max(y, tile.y + TILE.thick + 0.053 * (1 - Math.min(0.78, k))); } } return y; };
  /** Alat u šaci zakreće se onoliko koliko zapešće dopušta i svojom brzinom, nikad u trenu. */
  let twistA = 0, twistV = 0, twistT: Tool | null = null;
  const twist = (to: number, dt: number) => {
    if (arm.flat > 0.35 && twistT === tool) { const o = arm.palm(), e = Math.atan2(Math.sin(arm.yaw - o), Math.cos(arm.yaw - o)); to = clamp(to, twistA + e - 0.34, twistA + e + 0.52); } if (twistT !== tool) { twistT = tool; twistA = tool === grab && lift ? arm.palm() : to; twistV = 0; }
    const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { twistV += clamp((to - twistA) * 196 - twistV * 28, -60, 60) * h; twistA += twistV * h; } return twistA;
  };
  /** Koliko teži ono što je u šaci (kg): pločica je teška, spužva gotovo ništa. */
  const heft = () => mix ? mix.mode === 'stir' ? 3.4 : 1.4 : tool === sucker ? 3.3 : tool === trowel ? 0.45 + 1.3 * load : tool === hammer ? 0.6 : tool === floatT ? 0.35 + 1.3 * grout.load : tool === sponge ? 0.05 + 0.35 * soak : 0.1;
  const reach = (to: THREE.Vector3, w0: number, dt: number) => {
    const kg = heft(), w = w0 / (1 + 0.07 * kg), most = 32 / (1 + 0.26 * kg), fast = 2 / (1 + 0.13 * kg); // teže se sporije pokrene, ali i ranije koči
    const n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n; for (let i = 0; i < n; i++) { v1.copy(to).sub(hp).multiplyScalar(w * w).addScaledVector(hv, -2 * w); if (v1.y > 0) v1.y *= 1 - 0.06 * kg; if (v1.length() > most) v1.setLength(most); hv.addScaledVector(v1, h); if (hv.length() > fast) hv.setLength(fast); hp.addScaledVector(hv, h); }
  };
  const bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3(), bm = new THREE.Matrix4(), rq = new THREE.Quaternion();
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

  let saveAt = 15, bob = 0, hSlow = 0.72, gruntAt = 0; last = performance.now();
  const frame = (ms: number, manual = false) => {
    const raw = (ms - last) / 1000; last = ms; const dt = clamp(raw, 0.001, 0.05); now += dt;
    if (!manual) {
      if (raw > 0.03 && raw < 0.5) { slow++; fast = 0; } else { fast++; if (fast > 40) slow = 0; }
      if (slow > 45 && scale > 0.6) { scale = Math.max(0.6, scale * 0.85); slow = 0; resize(); }
    }
    if (veil) veilStep(dt); const w = working(), damp = (r: number) => 1 - Math.exp(-dt * r);

    // ---- tijelo: kretanje, pogled, naginjanje ----
    if (eyeHeld && working()) { const l = Math.hypot(look.x, look.y), k = l > 0.12 ? Math.pow((l - 0.12) / 0.88, 1.4) / l * dt : 0; turn(-look.x * k * 2.1, -look.y * k * 1.4); }
    const kx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + pad.x, kz = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) + pad.y;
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
      post.exposure += ((phase === 'report' ? dusk() : phase === 'done' ? 0.78 + 0.5 * clamp((laidCount() - 12) / 24, 0, 1) : 0.78) - post.exposure) * damp(3);
      const S = shots[phase]; v1.copy(S.p); if (portrait) v1.sub(S.l).multiplyScalar(1 + portrait * (phase === 'title' ? 0.15 : 0.35)).add(S.l); if (phase === 'title') { v1.x += 0.07 * Math.sin(now * 0.12); v1.y += 0.025 * Math.sin(now * 0.17); }
      cam.position.lerp(v1, damp(1.8)); bm.lookAt(v1, S.l, v2.set(0, 1, 0)); camQ.slerp(rq.setFromRotationMatrix(bm), damp(1.8)); cf += (S.fov + portrait * 12 - cf) * damp(2); ca += (S.ap - ca) * damp(2); torso.multiplyScalar(1 - damp(3));
    } else {
      if (leaning > 0) leaning--; else leanTo.set(0, 0, 0); lean3.lerp(leanTo, damp(4.2)); v1.set(body.x, body.h + 0.0004 * Math.sin(bob * 6) + 0.0007 * Math.sin(now * 1.5), body.z).add(lean3); cam.position.lerp(v1, damp(ease));
      camQ.slerp(rq.setFromEuler(new THREE.Euler(body.pitch, body.yaw, 0, 'YXZ')), damp(ease)); post.exposure += ((leaning ? 1.1 : dusk()) - post.exposure) * damp(leaning ? 1.8 : 2.6); cf += (56 - (leaning ? 8 : 0) + portrait * 12 - cf) * damp(3); ca += ((rest ? 0.0004 : 0.0035) - ca) * damp(rest ? 8 : 3);
    }
    cam.quaternion.copy(camQ); if (!rest) cam.quaternion.multiply(rq.setFromEuler(sway.set(0.00055 * Math.sin(now * 0.83) + 0.0003 * Math.sin(now * 1.9 + 1), 0.0006 * Math.sin(now * 0.61 + 2), 0.0009 * Math.sin(now * 0.47)))); /* kamera diše jedva vidljivo */ cam.fov = cf; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    // rame visi s trupa, ne s kamere
    base.set(body.x, body.h - 0.255, body.z).addScaledVector(right, 0.184).addScaledVector(fwd, -0.005); if (phase === 'title') {
      // rame i trup idu za rukom, kasne za njom i dišu
      v1.set(1.27 + 0.28 * (hp.x - 1.05), 0.625 - 0.07 * clamp(0.75 - hp.z, 0, 0.4) + 0.05 * hp.y + 0.005 * Math.sin(now * 1.7), 1.13 + 0.34 * (hp.z - 0.62)); if (demoBase.y === 0) demoBase.copy(v1); demoBase.lerp(v1, damp(3.6)); base.copy(demoBase); right.set(1, 0, 0); }

    // vrijeme radi protiv tebe
    if (phase === 'spread' || phase === 'place' || phase === 'bed') { if (covered > 0 && !ui.open) age += dt * (job.mode === 'pro' ? DRY : 1); adhesive.skinning = clamp((age - 200) / 160, 0, 1); } else if (phase === 'wash') { if (!ui.open) grout.set = Math.min(1, grout.set + dt * (job.fast ? 1.6 : 1) / (grout.set < 0.35 ? 70 : 270 * clamp(laidCount() / 9, 1, 4))); grout.wetness = 1 - 0.9 * grout.set; adhesive.skinning = 1; } else { grout.wetness = phase === 'done' ? 0.1 : 1; adhesive.skinning = phase === 'title' ? 0 : phase === 'grout' || phase === 'done' ? 1 : clamp((age - 200) / 160, 0, 1); }

    // umor raste radom, a pada odmorom; sagibanje i ustajanje se čuju
    jobStep(dt); if (tire > tireWas) tire += (tire - tireWas) * 0.45 * clumsy(job); /* nenaviknuto tijelo brže se umori */
    tire = clamp(tire + (w ? torso.length() * 0.05 + vb.length() * 0.05 : 0) * dt - (0.018 + tire * 0.03) * dt, 0.05, 1); tireWas = tire; hSlow += (body.h - hSlow) * damp(1.3);
    if (w && now > gruntAt && Math.abs(body.h - hSlow) > 0.17) { sound.grunt(0.35 + 0.5 * tire + (body.h > hSlow ? 0.2 : 0)); if (body.h > hSlow) sound.kneePop(); gruntAt = now + 2.6; tire += 0.06; }
    [PROPS.bucket, PROPS.water, PROPS.pot].forEach((B, i) => bucketAO.value[i].set(B.x, B.z, B.r * 0.8, i < 2 || pot.group.visible ? B.h : 0)); refresh(room.radio.group, radio.broken > 0, pot.group.visible); water.update(dt, groundAt); mortar.update(dt, cam, room.bucket.position.y); smoke.scale.value = innerHeight * scale; smoke.update(dt, now);
    // na prerijetkoj masi pločica sama tone
    if (phase === 'bed' && laid && !tileBroken && !lift && !riding && w && adhesive.runny > 0.15 && tile.y > 0.0022 && (sinkAt += dt) > 0.5) { sinkAt = 0; tile.y -= 0.00014 * adhesive.runny; adhesive.squeeze(tile); info = adhesive.info(tile); } eggStep(dt); if (hops.length) hopStep(dt); radio.update(dt); bits.update(dt); radio.lit = settings.radio && !radio.broken; v1.copy(room.radio.group.position).sub(cam.position); sound.placeRadio(v1.length(), v1.normalize().dot(v2.set(1, 0, 0).applyQuaternion(cam.quaternion)) * 0.8, v1.dot(cam.getWorldDirection(v2)));
    if (phase !== 'title') { sound.breathe(tire); sound.motion(tool ? hv.length() : 0, w ? vb.length() : 0); }

    // ---- koji je alat u ruci ----
    const want = mix ? (mix.mode === 'water' ? jug : mix.mode === 'powder' ? ladle : mix.mode === 'stir' ? mixer : null) : rest ? rest.kind === 'drink' ? grasp : fist : pick ? picker : haul ? grab : lift ? (lift.t < 1.9 + lift.hold ? trowel : grab) : phase === 'title' ? trowel : !w ? null : wiping || phase === 'wash' ? sponge : phase === 'spread' ? trowel : phase === 'place' ? sucker : phase === 'bed' ? hammer : phase === 'grout' ? floatT : null;
    if (want !== tool) { if (tool === sucker && phase === 'bed') sound.suction(false); tool = want; arm.reset(); if (tool && phase !== 'title') { stow(); if (tool === sucker) sound.suction(true); else sound.pick(tool === trowel ? 'metal' : tool === sponge || tool === fist || tool === grab || tool === picker ? 'soft' : tool === mixer || tool === ladle ? 'metal' : 'rubber'); } prev.copy(hp); }
    // dok glava ne stigne na svoje mjesto, ruke nema u kadru; onda uđe odozdo zdesna
    if (entering && (isShot(phase) || blend >= 1 || Math.hypot(cam.position.x - body.x - lean3.x, cam.position.y - body.h - lean3.y, cam.position.z - body.z - lean3.z) < 0.09)) { entering = false; if (!isShot(phase)) { hp.set(clamp(body.x + right.x * 0.3 + fwd.x * 0.12, 0.1, 2.25), 0.3, clamp(body.z + right.z * 0.3 + fwd.z * 0.12, 0.15, HALL.end - 0.2)); prev.copy(hp); hv.set(0, 0, 0); } }
    for (const q of tools) q.root.visible = q === tool && !entering; arm.mesh.visible = !!tool && !entering;
    tileMesh.visible = phase === 'place' || phase === 'bed' || phase === 'report'; if (lift) { const rest = lift.t > 1.9 + lift.hold; trowel.glove.visible = !rest; if (rest) trowel.root.visible = true; if (lift.t > lift.hold + 4.65) { tileMesh.visible = false; } } else { trowel.glove.visible = true; if (phase !== 'spread') backTile.visible = false; } bits.group.visible = phase === 'bed'; level.root.visible = levelAxis > 0 && (phase === 'bed' || phase === 'report');

    if (!lift && !dunk && !haul && !rest && mix?.mode !== 'stir' && person.grip.k > 0) person.grip.k = Math.max(0, person.grip.k - dt * 4);
    if (phase === 'title') demo(dt); else if (lift) liftStep(dt); else if (haul) haulStep(dt); else if (mix) mixStep(dt); else if (rest) { if (rest.kind === 'drink') drinkStep(dt); else smokeStep(dt); } else if (pick && (pick.cur || pick.queue.length)) { if (!pick.cur) nextShard(); pickStep(dt); }
    else if (tool) {
      const walking = Math.abs(kx) + Math.abs(kz) > 0.05; if (!looking) {
        if (phase === 'place') { if (walking) { if (park && ptr.over) keepTile(); park = false; } else if (ptr.touch && !ptr.down) park = true; } if (park) { /* pločica čeka na mjestu */ } else if (ptr.over || ptr.down) { if (walking || keys.size || creep.lengthSq() > 1e-5 || follow.lengthSq() > 1e-5) setPos(); }
        // kružić vuče druga ruka: alat ostaje opušten ispred tijela
        else if (walking) { v2.set(body.x, 0, body.z).addScaledVector(fwd, 0.5).addScaledVector(right, 0.1); aimP.lerp(v2, damp(6)); aimP.x = clamp(aimP.x, 0.03, 2.3); aimP.z = clamp(aimP.z, 0.03, HALL.end - 0.2); }
      } const press = ptr.down && !looking; goal.copy(aimP); const cl = clumsy(job); if (cl && tool !== sucker) { goal.x += 0.0032 * cl * (Math.sin(now * 2.1) + 0.6 * Math.sin(now * 3.7 + 1)); goal.z += 0.0032 * cl * (Math.sin(now * 1.8 + 2) + 0.6 * Math.sin(now * 4.1)); }
      // dokle čovjek može dohvatiti s nagnutim trupom
      v1.set(goal.x - base.x, 0, goal.z - base.z); const onRadio = tool === hammer && !radio.broken && radio.under(aimP.x, aimP.z, 0.03) /* čekić cilja radio: ruka ide na njega odozgo, a do vrha dosegne dalje nego do poda */, far = Math.sqrt(Math.max(0.04, 0.88 * 0.88 - (base.y - (onRadio ? radio.top : 0)) ** 2));
      // predaleko: priđi na koljenima, pa tek onda posegni
      const lack = v1.length() - far * 0.9; let over = 0; push.set(0, 0, 0); pull.copy(drift);
      if (walking || looking || keys.size) { drift.set(0, 0, 0); pull.set(0, 0, 0); follow.set(0, 0, 0); } else if (scoopT < 0 && !dunk && !back) {
        // dok držiš klik tijelo ide za rukom u oba smjera; bez klika se samo vraća, nikad ne ide naprijed
        // uz zid cilj više ne bježi s kamerom, pa tijelo priđe do kraja, dok ruka stvarno ne dohvati
        const ex = clamp((0.16 - Math.min(aimP.x, 2.33 - aimP.x)) / 0.06, 0, 1), ez = clamp((0.16 - aimP.z) / 0.06, 0, 1), wx = Math.max(ex, ez * 0.75), wz = Math.max(ez, ex * 0.75);
        if (press) { pull.copy(v1).setLength(Math.max(0, lack)); if (lack > -0.02) { pull.x += drift.x * wx; pull.z += drift.z * wz; } }
        else if (ptr.over && !ptr.touch) pull.multiplyScalar(clamp((lack + Math.hypot(drift.x * wx, drift.z * wz)) / Math.max(1e-4, drift.length()), 0, 1));
      }
      pull.sub(drift); if (pull.length() < 0.003) pull.set(0, 0, 0); else pull.multiplyScalar(3.4).clampLength(0, 0.55);
      if (v1.length() > far) { v1.setLength(far); goal.x = base.x + v1.x; goal.z = base.z + v1.z; }
      if (scoopT < 0 && !radio.broken && tool !== sucker && !onRadio) radio.keepOut(goal, tool === trowel || tool === floatT ? 0.15 : 0.085, 0.07);
      // koliko alat zauzima po x i z, pa toliko staje prije zida
      const [ax, az, ay] = tool === trowel ? [0.14, 0.035, yaw] : tool === floatT ? [0.122, 0.048, yaw] : tool === sponge ? [0.08, 0.055, sponge.root.rotation.y] : tool === hammer ? [0.035, 0.06, 0] : [0.05, 0.05, 0], cy = Math.abs(Math.cos(ay)), sy = Math.abs(Math.sin(ay)), wx = Math.max(0.045, cy * ax + sy * az), wz = Math.max(0.045, sy * ax + cy * az), foot = tool === sponge ? 0.095 : Math.min(0.075, ax);
      const walls = (p: THREE.Vector3) => { p.x = clamp(p.x, wx, 2.4 - wx); p.z = clamp(p.z, wz, HALL.end - wz); };
      let shelf = 0; if (scoopT < 0 && !dunk) {
        walls(goal); const sx = base.x + torso.x, sz = base.z + torso.z;
        for (const S of Object.values(solids)) {
          // predmet je čvrst: na nisku hrpu ruka se popne, a visoki obiđe
          if (onRadio && S === solids.radio) { over = Math.max(over, radio.top + 0.008); continue; }
          if (S === solids.pipe || S.y1 < 0.03 || S === solids.radio) { if (S !== solids.radio) continue; } else { const d = flat(S, goal.x, goal.z) - foot; if (d < 0) { if (S.y1 < 0.12 && S !== solids.stack) shelf = Math.max(shelf, S.y1 + 0.006); else { goal.x -= outward.nx * d; goal.z -= outward.nz * d; } } }
          // podlaktica prelazi iznad, a dok radiš tijelo se pomakne u stranu
          const dx = goal.x - sx, dz = goal.z - sz; let worst = 0, u = 0; for (let k = 2; k <= 9; k++) { const q = k / 10, d = 0.055 - flat(S, sx + dx * q, sz + dz * q); if (d > worst) { worst = d; u = q; } } if (worst <= 0) continue;
          const need = (S.y1 + 0.07 - base.y * (1 - u)) / Math.max(0.3, u); if (need <= goal.y) continue; if (press && S.y1 > 0.12) { flat(S, sx + dx * u, sz + dz * u); const k = Math.min(worst * 6, 0.6); push.x += outward.nx * k; push.z += outward.nz * k; } else if (need < 0.44) over = Math.max(over, need); else { const k = Math.max(0.2, u - 0.18); goal.x = sx + dx * k; goal.z = sz + dz * k; }
        }
      }
      // tijelo klizi za rukom bez trzaja: brzina se postupno mijenja
      follow.lerp(pull, damp(5)); if (follow.lengthSq() > 1e-6) { const x0 = body.x, z0 = body.z; body.x += follow.x * dt; body.z += follow.z * dt; stayOut(); drift.x += body.x - x0; drift.z += body.z - z0; bob += Math.hypot(body.x - x0, body.z - z0); }
      creep.lerp(push, damp(5)); if (creep.lengthSq() > 1e-6) { body.x = clamp(body.x + creep.x * dt, 0.25, 2.15); body.z = clamp(body.z + creep.z * dt, 0.72, HALL.knees); bob += creep.length() * dt; }
      const low3 = tool === trowel ? 0 : TOP + 0.001; goal.y = Math.max(over, shelf, low3 + (press ? 0 : tool === trowel ? 0.032 : 0.028)); let stiffW = press ? 17 : 13;
      if (scoopT >= 0) {
        if (phase === 'grout') dipStep(dt); else scoopStep(dt); stiffW = 16;
      }
      if (tool === hammer) goal.y = over > 0 || shelf > 0 ? Math.max(over, shelf) : radio.under(goal.x, goal.z, 0.03) ? radio.top : laid && !tileBroken ? Math.max(tileTop(goal.x, goal.z), laidAt(goal.x, goal.z) >= 0 ? TOP : 0.004) : TOP; if (tool === hammer) goal.y = Math.max(goal.y, onTop(goal.x, goal.z)); if (tool === sucker) goal.y = Math.max(over, 0.05);
      if (dunk) { dunkStep(dt); stiffW = 12; } else if (leave) { if (tool === sponge && overRim()) stiffW = 12; else leave = false; }
      reach(goal, stiffW, dt); const open = dunk ? solids.water : scoopT >= 0 ? phase === 'grout' ? solids.pot : solids.bucket : null; eject(hp, hv, foot * 0.8, open && (scoopT >= 0 || flat(open, hp.x, hp.z) < -open.r * 0.4) ? open : undefined); if (!open) { const qx = hp.x, qz = hp.z; walls(hp); if (hp.x !== qx) hv.x = 0; if (hp.z !== qz) hv.z = 0; }
      if (scoopT < 0 && !dunk) hp.y = Math.max(low3 * (tool === trowel ? 1 : 0.5), hp.y);
      hp.x += 0.00012 * Math.sin(now * 31) + 0.0001 * Math.sin(now * 47); // sitno podrhtavanje ruke
      const mx = hp.x - prev.x, mz = hp.z - prev.z, dist = Math.hypot(mx, mz), sp = dist / dt, touchY = hp.y < low3 + 0.004, across = dist > 1e-5 ? (Math.cos(yaw) * mz - Math.sin(yaw) * mx) / dist : 0, dirS = Math.abs(across) < 0.2 ? (lean < 0 ? -1 : 1) : Math.sign(across); // list se naginje u smjeru poteza
      // zapešće ne može u svaki smjer: zakret alata je ograničen prema podlaktici
      const armYaw = Math.atan2(base.x - hp.x, base.z - hp.z), wristYaw = (v: number, lim: number) => { const c = clamp(v, -armYaw * 0.55 - lim, -armYaw * 0.55 + lim); return arm.flat > 0.35 ? clamp(c, -arm.yaw - 0.8, -arm.yaw + 0.6) : c; }; // alat se zakrene samo koliko dopušta zapešće
      if (!press) stroked = false; else if (!stroked && touchY && scoopT < 0) { stroked = true; course.c = Math.cos(2 * yaw); course.s = Math.sin(2 * yaw); } // potez kreće iz zatečenog okreta
      const byHand = handOn && scoopT < 0 && (tool === trowel || tool === floatT);
      if (scoopT < 0 && (tool === trowel || tool === floatT)) {
        wristStep(dt); // namješten okret lakat prati sam, pa granica zapešća ovdje ne treba
        // šaka je prirodna oko smjera podlaktice; za ostale okrete rame se nagne, a gleter se u zraku primi s druge strane
        armYaw3 = armYaw * 0.6; const mid = -armYaw * 0.6 - 0.38, to = wy - body.yaw; if (byHand && !(press && touchY) && Math.abs(to + regrip * Math.PI - mid) > Math.PI / 2 + 0.1) regrip = Math.round((mid - to) / Math.PI);
        const aim3 = clamp(to + regrip * Math.PI, mid - 1.85, mid + 1.85), past = byHand ? aim3 - mid - 0.26 : 0; dip3 += (-clamp(Math.sign(past) * Math.max(0, Math.abs(past) - 0.8) * 0.45, -0.2, 0.2) - dip3) * damp(6);
        if (byHand) { const vm = Math.abs(aim3 - yaw) > 1.3 ? 8 : 4.5, v0 = clamp((aim3 - yaw) * 13, -vm, vm); yawV += clamp(v0 - yawV, -45 * dt, 45 * dt); yaw += yawV * dt; }
      }
      if (tool === trowel) {
        const contact = press && touchY && scoopT < 0;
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
        if (dropT < 0) { const kf = 1 - Math.exp(-Math.hypot(aimP.x - aimWas.x, aimP.z - aimWas.z) / 0.02); fit.x += (extX(tile.rot) - fit.x) * kf; fit.z += (extZ(tile.rot) - fit.z) * kf; aimWas.copy(aimP); tile.x = hp.x; tile.z = hp.z; clampTile(true); tile.y = hp.y; tile.ax += (clamp(-hv.x * 0.09, -0.07, 0.07) - tile.ax) * damp(10); tile.az += (clamp(-hv.z * 0.09, -0.07, 0.07) - tile.az) * damp(10); } else {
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
        const hold = press && !nudged ? clamp((now - ptr.t0) / 0.9, 0, 1) : 0; ui.power(ptr.x, ptr.y, hold);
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
          const n = Math.ceil(dist / 0.015); for (let i = 1; i <= n; i++) { const x = prev.x + mx * i / n, z = prev.z + mz * i / n; const was = grout.dirt; if (phase === 'wash') grout.sponge(x, z, dist / n, skin.touch); else grout.dirt = Math.min(1, grout.dirt + adhesive.wipe(x, z, dist / n, clamp((age - 200) / 160, 0, 1), grout.dirt, skin.touch) * 7); skin.soakUp(grout.dirt - was); }
          // vlažan trag koji se brzo osuši
          trail += dist; if (trail > 0.035) { trail = 0; const gy = groundAt(hp.x, hp.z); if (gy >= TOP - 0.001) water.spot(hp.x, gy + 0.0012, hp.z, 0.052 + 0.02 * Math.random(), 0.05 + 0.13 * soak, 5 + 9 * soak); soak = Math.max(0.24, soak - 0.004); }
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
      hud(); ui.eye((touch || ptr.touch) && working(), eyeOn, t('btn.eye')); radioMenu(); if (!busy() && w && ptr.over && !ptr.down) { const Z = phase === 'place' ? null : overPause(ptr.x, ptr.y), B = phase === 'place' || Z ? null : bucketAt(ptr.x, ptr.y); canvas.style.cursor = Z ? 'pointer' : B ? 'grab' : ''; if (Z) ui.hint = t(Z === 'drink' ? 'hint.drink' : 'hint.smoke'); if (B) ui.hint = t(B === PROPS.pot ? phase === 'grout' ? 'hint.pot' : 'hint.bucket' : B === PROPS.water ? wiping || phase === 'wash' ? 'hint.bucketRinse' : 'hint.bucket' : phase === 'spread' && !wiping ? 'hint.bucketScoop' : 'hint.bucket'); } else canvas.style.cursor = haul ? 'grabbing' : '';
      if (w && now > smsAt) { if (phase === 'spread' || phase === 'place' || phase === 'bed' || phase === 'grout' || phase === 'wash') { ui.sms(Math.random() < 0.55 ? inbox.next(job.mode === 'it' ? 'sms.it' : 'sms.pro', `sms.${phase}`) : inbox.next(`sms.${phase}`, 'sms.any')); sound.ding(); } smsAt = now + 22 + Math.random() * 14; }
      if (now > saveAt && !ptr.down) { save(); saveAt = now + 15; }
    }
    // autofokus prati ruku
    const fp = phase === 'title' ? hit.set(1.0, 0, Math.max(0.6, hp.z - 0.06)) : isShot(phase) ? hit.copy(shots[phase].l) : tool ? hit.copy(hp) : null;
    if (fp) { cam.getWorldDirection(v2); let fd = v1.copy(fp).sub(cam.position).dot(v2); const seen = fd > 0.12 && v1.lengthSq() < fd * fd * 2.2; if (!seen) fd = v2.y < -0.05 ? Math.min(2.4, cam.position.y / -v2.y) : 1.6; /* ruka izvan kadra: izoštri ono što se gleda */ fd = Math.max(0.15, fd); post.focus += (fd - post.focus) * damp(5); } post.aperture = ca; dm.uniforms.uT.value = now;
    post.render(scene, cam, now);
  };
  adhesive.clear(); prev.copy(from); hp.copy(from); canSave = await write('settings', settings);
  ui.showTitle(!!saved, title); void countVisit(() => ui.setCount(visits()));
  // teksture su se dotad prevele u pozadini
  ui.progress(0.24, 'load.tex'); await compiled(renderer, k => ui.progress(0.24 + 0.24 * k)); await forge.finish(k => { ui.progress(0.48 + 0.07 * k); return paint(); });
  // odrazi: prostorija snimljena sa svojim vlastitim svjetlom, bez alata i igrača. Prazna snimka na početku daje materijalima konačan oblik, pa se prevode samo jednom.
  ui.progress(0.55, 'load.light');
  const cubeRT = new THREE.WebGLCubeRenderTarget(low ? 256 : 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cube = new THREE.CubeCamera(0.05, 12, cubeRT); cube.position.copy(ENV_POS); cube.updateMatrixWorld(true);
  const pm = new THREE.PMREMGenerator(renderer); cube.update(renderer, new THREE.Scene()); scene.environment = pm.fromCubemap(cubeRT.texture).texture; await paint();
  renderer.setRenderTarget(cubeRT, 0); renderer.compile(scene, cam); renderer.setRenderTarget(null); post.compile(); await paint();
  await compiled(renderer, k => ui.progress(0.56 + 0.34 * k));
  const unlit = scene.children.filter(o => o.visible && !shell.has(o)); for (const o of unlit) o.visible = false; const tileWas = tileMesh.visible; tileMesh.visible = false;
  for (let i = 0; i < 2; i++) { cube.update(renderer, scene); scene.environment = pm.fromCubemap(cubeRT.texture).texture; ui.progress(0.92 + 0.03 * i); await paint(); }
  for (const o of unlit) o.visible = true; tileMesh.visible = tileWas; pm.dispose(); cubeRT.dispose();
  frame(performance.now(), true); ui.progress(1); await paint(); ui.loaded();
  let auto = true; const loop = (ms: number) => { if (auto) frame(ms); requestAnimationFrame(loop); }; requestAnimationFrame(loop);

  if (import.meta.env.DEV) Object.assign(window, { K: { get wanted() { return wanted; }, set wanted(v: number) { wanted = v; }, PIECE, TARGET, LAID, poses, room, shots, nextPiece, toGrout, arrange, setFloor, floorSync, freshPiece, openSpot, bits, get hurt() { return { levelHurt, levelGone, dents }; }, levelPos, readLevel, setLevel, homed, get park() { return park; }, get dropT() { return dropT; }, picker, get pickT() { return pick?.cur?.t ?? -1; }, turnHand, holdHand, get wrist() { return { on: handOn, wy, now: wrNow() / REST, yaw }; }, set wy(v: number) { handOn = true; wy = v * REST; }, set lean(v: number) { lean = v; }, undo, runTest, green, tests, setJob, get job() { return job; }, get ruined() { return ruined; }, report, finish, grasp, eggs, mortar, pot, dip, get gAngle() { return gAngle; }, set gAngle(v: number) { gAngle = v; }, get gTilt() { return gTilt; }, get yaw() { return yaw; }, get scoopT() { return scoopT; }, get roll() { return roll; }, drift, trowel, mixer, jug, ladle, fist, cig, lighter, btl, startMix, endMix, startPick, startRest, smoke, rubble, get mix() { return mix; }, get rest() { return rest; }, get pick() { return pick; }, get gone() { return gone; }, get hold() { return { park, two, off, fit, rests, dropT }; }, set tire(v: number) { tire = v; }, set loadRatio(v: number) { loadRatio = v; consistency(); }, adhesive, grout, tile, post, sun, scene, cam, go, title, strike, scoop, drop, measure, aimP, hp, ptr, body, torso, arm, person, backTile, radio, sound, settings, useRadio, inbox, water, skin, rinse, startHaul, get haul() { return haul; }, PROPS, get dunk() { return dunk; }, get soak() { return soak; }, startLift, get lift() { return lift; }, get stress() { return stress; }, ui, tools: { trowel, hammer, sucker, floatT, sponge, level }, get s() { return { phase, load, angle, age, covered, thin, info, hits, scale, scoopT, loadRatio, bedRatio, now, low, ruined, tire, levelBroken, broken: !!tileBroken, mess: adhesive.mess(), dirt: grout.dirt }; }, set levelAxis(v: number) { levelAxis = v; Object.assign(levelPos, { x: tile.x, z: tile.z, rot: tile.rot }); }, set age(v: number) { age = v; }, set load(v: number) { load = v; }, set angle(v: number) { angle = v; }, set wiping(v: boolean) { wiping = v; },
    /** Za testiranje: ručno odvrti n kadrova. */ run(n: number, dt = 16.7) { auto = false; for (let i = 0; i < n; i++) frame(last + dt, true); }, set auto(v: boolean) { auto = v; last = performance.now(); } } });
}
main().catch(e => { console.error(e); bootFail(t('load.err')); });
