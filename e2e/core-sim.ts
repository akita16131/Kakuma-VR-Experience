/**
 * A stand-in for the core's Wi-Fi side, for end-to-end tests of the ESP32-served build.
 * It does what firmware/KakumaTrainerCore/WifiTransport.cpp does, with the emulated core behind it:
 *   GET /            → data/index.html.gz with Content-Encoding: gzip
 *   GET /a/…         → data/a/….gz, immutable cache
 *   GET /api/info    → JSON
 *   ws  /ws          → every tick one binary message: packet A + packet B (40 bytes);
 *                      client binary messages are command writes
 * The WebSocket (RFC 6455) is implemented directly on the socket: no extra dependency.
 * The simulated learner is idle until the test calls start(), then performs a weld.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CoreEmulator, defaultLink } from '../src/emulator/core-emulator';
import { IdlePilot } from '../src/emulator/pilots';
import { defaultSensorConfig, type Pilot } from '../src/emulator/types';
import { OffsetPilot, SwitchablePilot } from '../src/input/sources';
import { Housing } from '../src/protocol/packets';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

export class CoreSim {
  server: Server;
  emu: CoreEmulator;
  pilot: SwitchablePilot;
  clients = new Set<Duplex>();
  commands: string[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private wall0 = 0;

  constructor(private dataDir: string) {
    this.pilot = new SwitchablePilot(new IdlePilot([{ atMs: 0, housing: Housing.Weld }], 'tcoupon', false));
    this.emu = new CoreEmulator(this.pilot, defaultSensorConfig(7), defaultLink({ transport: 'websocket', loss: 0, latencyMs: [2, 6] }));
    this.server = createServer((req, res) => this.http(req, res));
    this.server.on('upgrade', (req, sock) => this.upgrade(req, sock));
  }

  listen(port: number) {
    return new Promise<void>((ok) =>
      this.server.listen(port, '127.0.0.1', () => {
        this.emu.runUntil(400);
        this.emu.connect();
        this.wall0 = Date.now() - this.emu.nowMs;
        this.timer = setInterval(() => this.tick(), 20);
        ok();
      }),
    );
  }

  close() {
    if (this.timer) clearInterval(this.timer);
    for (const c of this.clients) c.destroy();
    return new Promise<void>((ok) => this.server.close(() => ok()));
  }

  /** the simulated learner picks the tool up and starts (blended, as in the app's emulator) */
  start(p: Pilot) {
    const now = this.emu.nowMs;
    this.pilot.switchTo(new OffsetPilot(p, now + this.pilot.blendMs), now, this.pilot.state(now));
  }

  private tick() {
    const target = Date.now() - this.wall0;
    this.emu.runUntil(target);
    // the firmware port's Wi-Fi hook already hands over A and B of one tick as one 40-byte message
    for (const d of this.emu.take(target)) this.broadcast(d.bytes);
  }

  private broadcast(payload: Uint8Array) {
    const frame = Buffer.concat([Buffer.from([0x82, payload.length]), Buffer.from(payload)]);
    for (const c of this.clients) c.write(frame);
  }

  private http(req: IncomingMessage, res: import('node:http').ServerResponse) {
    const url = (req.url ?? '/').split('?')[0];
    if (url === '/api/info') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ name: 'KAKUMA-SIM0', fw: '1.1-wifi', heapFree: 0, transport: 0, wsClients: this.clients.size, fs: true, simulated: true }));
      return;
    }
    const path = url === '/' ? '/index.html' : url;
    if (path.includes('..')) return void res.writeHead(400).end('bad path');
    const gz = join(this.dataDir, path + '.gz');
    const plain = join(this.dataDir, path);
    const file = existsSync(gz) ? gz : existsSync(plain) ? plain : null;
    if (!file) return void res.writeHead(404).end('not found');
    const ext = path.slice(path.lastIndexOf('.'));
    res.writeHead(200, {
      'Content-Type': MIME[ext] ?? 'application/octet-stream',
      ...(file === gz ? { 'Content-Encoding': 'gzip' } : {}),
      'Cache-Control': path.startsWith('/a/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(readFileSync(file));
  }

  private upgrade(req: IncomingMessage, sock: Duplex) {
    const key = req.headers['sec-websocket-key'];
    if (req.url !== '/ws' || typeof key !== 'string') return void sock.destroy();
    const accept = createHash('sha1').update(key + GUID).digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    this.clients.add(sock);
    let buf = Buffer.alloc(0);
    sock.on('data', (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 6) {
        const op = buf[0] & 0x0f;
        const len = buf[1] & 0x7f; // commands are short: no extended lengths
        if (buf.length < 6 + len) break;
        const mask = buf.subarray(2, 6);
        const data = Buffer.from(buf.subarray(6, 6 + len).map((b, i) => b ^ mask[i % 4]));
        buf = buf.subarray(6 + len);
        if (op === 0x8) {
          this.clients.delete(sock);
          sock.end();
          return;
        }
        if (op === 0x2 && len > 0 && len <= 16) {
          this.commands.push(String.fromCharCode(data[0]));
          this.emu.write(new Uint8Array(data));
        }
      }
    });
    const drop = () => this.clients.delete(sock);
    sock.on('close', drop);
    sock.on('error', drop);
  }
}
