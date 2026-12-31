// Mali WebSocket server (RFC 6455) bez ijednog paketa: rukovanje, okviri, ping i zatvaranje.
import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';

export class Sock {
  onText: (s: string) => void = () => {}; onData: (b: Buffer) => void = () => {}; onClose: () => void = () => {};
  readonly ip: string; private s: Duplex; private buf: Buffer = Buffer.alloc(0); private parts: Buffer[] = []; private size = 0; private op = 0; private max: number; private dead = false; private seen = Date.now(); private beat: NodeJS.Timeout;
  constructor(s: Duplex, head: Buffer, ip: string, max: number) {
    this.s = s; this.ip = ip; this.max = max; s.on('data', (d: Buffer) => this.read(d)); s.on('error', () => this.end()); s.on('close', () => this.end());
    this.beat = setInterval(() => { if (Date.now() - this.seen > 70_000) this.end(); else this.frame(9, Buffer.alloc(0)); }, 25_000); if (head.length) this.read(head);
  }
  /** Koliko još čeka na slanje: spor gledatelj se po tome prepozna. */
  get waiting() { return this.s.writableLength; }
  get open() { return !this.dead; }
  send(o: unknown) { this.frame(1, Buffer.from(JSON.stringify(o))); }
  data(b: Buffer) { this.frame(2, b); }
  close(code = 1000) { if (this.dead) return; const b = Buffer.alloc(2); b.writeUInt16BE(code); this.frame(8, b); this.end(); }
  private end() { if (this.dead) return; this.dead = true; clearInterval(this.beat); this.s.end(); setTimeout(() => this.s.destroy(), 1000).unref(); this.onClose(); }
  private frame(op: number, b: Buffer) {
    if (this.dead) return; const n = b.length, h = Buffer.alloc(n < 126 ? 2 : n < 65536 ? 4 : 10); h[0] = 128 | op;
    if (n < 126) h[1] = n; else if (n < 65536) { h[1] = 126; h.writeUInt16BE(n, 2); } else { h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
    this.s.cork(); this.s.write(h); if (n) this.s.write(b); this.s.uncork();
  }
  private read(d: Buffer) {
    if (this.dead) return; this.seen = Date.now(); this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    for (;;) {
      const b = this.buf; if (b.length < 2) return; const fin = b[0] & 128, op = b[0] & 15; let n = b[1] & 127, at = 2;
      if (b[0] & 112 || !(b[1] & 128)) return this.close(1002);
      if (n === 126) { if (b.length < 4) return; n = b.readUInt16BE(2); at = 4; } else if (n === 127) { if (b.length < 10) return; const q = b.readBigUInt64BE(2); if (q > BigInt(this.max)) return this.close(1009); n = Number(q); at = 10; }
      if (n + this.size > this.max || op > 7 && (n > 125 || !fin)) return this.close(1009); if (b.length < at + 4 + n) return;
      const mask = b.subarray(at, at + 4), p = Buffer.from(b.subarray(at + 4, at + 4 + n)); for (let i = 0; i < n; i++) p[i] ^= mask[i & 3]; this.buf = b.subarray(at + 4 + n);
      if (op === 8) return this.close(); if (op === 9) { this.frame(10, p); continue; } if (op === 10) continue;
      if (op ? this.parts.length > 0 || op > 2 : !this.parts.length) return this.close(1002);
      if (op) this.op = op; this.parts.push(p); this.size += n; if (!fin) { if (this.parts.length > 64) return this.close(1009); continue; }
      const all = this.parts.length > 1 ? Buffer.concat(this.parts) : p; this.parts = []; this.size = 0; if (this.op === 1) this.onText(all.toString('utf8')); else this.onData(all); if (this.dead) return;
    }
  }
}

/** Potvrdi vezu ili je odbij. */
export const accept = (q: IncomingMessage, s: Duplex, head: Buffer, ip: string, max: number): Sock | null => {
  const key = q.headers['sec-websocket-key']; if (typeof key !== 'string' || key.length > 64 || q.headers['sec-websocket-version'] !== '13' || !/websocket/i.test(q.headers.upgrade ?? '')) { refuse(s, 400); return null; }
  s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`); return new Sock(s, head, ip, max);
};
export const refuse = (s: Duplex, code: number) => { s.on('error', () => {}); s.end(`HTTP/1.1 ${code} No\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
