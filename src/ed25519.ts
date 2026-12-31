// Potpis Ed25519 (RFC 8032). Preglednik ga većinom ima ugrađenog; za starije je ovdje isti račun s BigIntom.
const P = 2n ** 255n - 19n, L = 2n ** 252n + 27742317777372353535851937790883648493n, mod = (a: bigint, m = P) => { const r = a % m; return r < 0n ? r + m : r; };
const pow = (b: bigint, e: bigint) => { let r = 1n; for (b = mod(b); e; e >>= 1n) { if (e & 1n) r = r * b % P; b = b * b % P; } return r; };
const D = mod(-121665n * pow(121666n, P - 2n)), GX = 15112221349535400772501151409588531511454012693041857206046113283949847762202n, GY = 46316835694926478169428394003475163141307993866256225615783033603165251855960n;
type Pt = [bigint, bigint, bigint, bigint];
const add = ([a, b, c, d]: Pt, [e, f, g, h]: Pt): Pt => { const A = mod((b - a) * (f - e)), B = mod((b + a) * (f + e)), C = mod(2n * d * h * D), Z = mod(2n * c * g), E = B - A, F = Z - C, G = Z + C, H = B + A; return [mod(E * F), mod(G * H), mod(F * G), mod(E * H)]; };
const mul = (s: bigint): Pt => { let q: Pt = [0n, 1n, 1n, 0n], b: Pt = [GX, GY, 1n, mod(GX * GY)]; for (; s; s >>= 1n) { if (s & 1n) q = add(q, b); b = add(b, b); } return q; };
const num = (b: Uint8Array) => b.reduceRight((s, v) => s << 8n | BigInt(v), 0n), bytes = (n: bigint) => Uint8Array.from({ length: 32 }, (_, i) => Number(n >> BigInt(8 * i) & 255n));
const pack = ([x, y, z]: Pt) => { const i = pow(z, P - 2n), b = bytes(y * i % P); if (x * i % P & 1n) b[31] |= 128; return b; };
const join = (...p: Uint8Array[]) => { const r = new Uint8Array(p.reduce((n, q) => n + q.length, 0)); let at = 0; for (const q of p) { r.set(q, at); at += q.length; } return r; };
const sha = async (...p: Uint8Array[]) => new Uint8Array(await crypto.subtle.digest('SHA-512', join(...p) as Uint8Array<ArrayBuffer>));
const open = async (seed: Uint8Array) => { const h = await sha(seed), a = h.slice(0, 32); a[0] &= 248; a[31] = a[31] & 127 | 64; return { a: num(a), pre: h.slice(32) }; };

export const slow = {
  key: async (seed: Uint8Array) => pack(mul((await open(seed)).a)),
  sign: async (seed: Uint8Array, msg: Uint8Array) => { const { a, pre } = await open(seed), A = pack(mul(a)), r = mod(num(await sha(pre, msg)), L), R = pack(mul(r)); return join(R, bytes(mod(r + mod(num(await sha(R, A, msg)), L) * a, L))); },
};
const HEAD = Uint8Array.of(48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 112, 4, 34, 4, 32);
const load = (seed: Uint8Array) => crypto.subtle.importKey('pkcs8', join(HEAD, seed) as Uint8Array<ArrayBuffer>, { name: 'Ed25519' }, true, ['sign']);
const un64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const fast = {
  key: async (seed: Uint8Array) => { const j = await crypto.subtle.exportKey('jwk', await load(seed)); if (!j.x) throw new Error('x'); return un64(j.x); },
  sign: async (seed: Uint8Array, msg: Uint8Array) => new Uint8Array(await crypto.subtle.sign('Ed25519', await load(seed), msg as Uint8Array<ArrayBuffer>)),
};
export const keyOf = (seed: Uint8Array) => fast.key(seed).catch(() => slow.key(seed));
export const signWith = (seed: Uint8Array, msg: Uint8Array) => fast.sign(seed, msg).catch(() => slow.sign(seed, msg));
