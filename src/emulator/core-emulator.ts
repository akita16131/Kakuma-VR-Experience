/**
 * Runs the firmware port against the physical model in simulated time and models the radio
 * link (BLE notification loss, connection-event batching, disconnection and reconnection).
 * Output: timestamped byte chunks exactly as a transport would deliver them.
 */
import { CoreFirmware, type Prefs } from './firmware';
import { PhysicalHal } from './hardware';
import { Rng } from './rng';
import { defaultSensorConfig, type Pilot, type SensorConfig } from './types';

export interface LinkConfig {
  transport: 'ble' | 'websocket';
  /** probability that one notification (BLE) or message (WS) is lost */
  loss: number;
  /** latency range (ms) */
  latencyMs: [number, number];
  /** BLE connection interval (ms): notifications are delivered in batches at these events */
  connIntervalMs: number;
  /** scripted outages: [start ms, duration ms] */
  outages: [number, number][];
  /** random outages: mean time between them (ms), 0 = none */
  outageMtbfMs: number;
  outageDurMs: [number, number];
}

export function defaultLink(over: Partial<LinkConfig> = {}): LinkConfig {
  return { transport: 'ble', loss: 0.003, latencyMs: [8, 25], connIntervalMs: 15, outages: [], outageMtbfMs: 0, outageDurMs: [1500, 4000], ...over };
}

export interface Delivery {
  t: number; // ms (simulated receive time)
  bytes: Uint8Array;
}

export type LinkEvent = { t: number; kind: 'connected' | 'disconnected' };

/** Calibration that was stored in NVS before this session (a previously calibrated core). */
export function calibratedPrefs(cfg: SensorConfig): Prefs {
  return {
    gbias: [cfg.gyroBias[0] + cfg.storedBiasError, cfg.gyroBias[1] - cfg.storedBiasError, cfg.gyroBias[2] + cfg.storedBiasError * 0.5],
    hxoff: cfg.hxOffsetTrue + 35,
    hxcpn: cfg.hxCountsPerNTrue * 1.004,
    arm: 0.195,
    kflow: 0.0209,
    fsx: 1,
    fsy: 1,
  };
}

export class CoreEmulator {
  hal: PhysicalHal;
  fw: CoreFirmware;
  rng: Rng;
  private out: Delivery[] = [];
  private events: LinkEvent[] = [];
  private connected = false;
  private wantConnected = false;
  private outageUntil = 0;
  private nextRandomOutage = Infinity;
  private lastPilotUpd = -1;
  booted = false;
  lastDeliverT = 0;
  constructor(
    public pilot: Pilot,
    public cfg: SensorConfig = defaultSensorConfig(),
    public link: LinkConfig = defaultLink(),
    prefs?: Prefs,
  ) {
    this.rng = new Rng(cfg.seed * 31 + 7);
    this.hal = new PhysicalHal(pilot, cfg);
    this.fw = new CoreFirmware(this.hal, prefs ?? calibratedPrefs(cfg));
    if (link.transport === 'ble') {
      this.hal.onNotify = (b, t) => this.deliver(b, t);
    } else {
      this.hal.onWs = (b, t) => this.deliver(b, t);
    }
    if (link.outageMtbfMs > 0) this.nextRandomOutage = this.rng.range(0.5, 1.5) * link.outageMtbfMs;
  }

  /** Power on: the core boots (~0.3 s), runs setup(), then the app connects. */
  boot() {
    this.hal.advance(300_000);
    this.fw.setup();
    this.booted = true;
    this.wantConnected = true;
    this.setConn(true);
  }

  get nowMs() {
    return this.hal.nowUs / 1000;
  }
  get isConnected() {
    return this.connected;
  }

  private setConn(c: boolean) {
    if (c === this.connected) return;
    this.connected = c;
    if (this.link.transport === 'ble') this.fw.setBleConnected(c);
    this.events.push({ t: this.nowMs, kind: c ? 'connected' : 'disconnected' });
  }

  disconnect() {
    this.wantConnected = false;
    this.setConn(false);
  }
  connect() {
    this.wantConnected = true;
    if (this.nowMs >= this.outageUntil) this.setConn(true);
  }

  private deliver(bytes: Uint8Array, t: number) {
    if (!this.connected) return;
    if (this.rng.chance(this.link.loss)) return;
    let at = t + this.rng.range(this.link.latencyMs[0], this.link.latencyMs[1]);
    if (this.link.transport === 'ble') at = Math.ceil(at / this.link.connIntervalMs) * this.link.connIntervalMs;
    at = Math.max(at, this.lastDeliverT); // in order
    this.lastDeliverT = at;
    this.out.push({ t: at, bytes: new Uint8Array(bytes) });
  }

  /** Write a command (BLE characteristic write / WebSocket message). Lost if not connected. */
  write(bytes: Uint8Array): boolean {
    if (!this.connected) return false;
    this.fw.onCommandWrite(bytes);
    return true;
  }

  /** Advance simulated time to tMs, running the firmware loop. */
  runUntil(tMs: number) {
    if (!this.booted) this.boot();
    const endUs = tMs * 1000;
    while (this.hal.nowUs < endUs) {
      const now = this.nowMs;
      // link outages
      for (const [s, d] of this.link.outages) if (now >= s && now < s + d) this.outageUntil = Math.max(this.outageUntil, s + d);
      if (now >= this.nextRandomOutage) {
        this.outageUntil = now + this.rng.range(this.link.outageDurMs[0], this.link.outageDurMs[1]);
        this.nextRandomOutage = this.outageUntil + this.rng.range(0.5, 1.5) * this.link.outageMtbfMs;
      }
      if (now < this.outageUntil) this.setConn(false);
      else if (this.wantConnected && !this.connected) this.setConn(true);
      // pilot feedback ~50 Hz
      if (now - this.lastPilotUpd >= 20) {
        this.lastPilotUpd = now;
        this.pilot.update?.({ tMs: now, haptic: this.hal.hapticOn });
      }
      this.fw.loop();
      // one loop() iteration of the real firmware takes ~0.4–1.4 ms (I2C reads, SPI, BLE stack)
      this.hal.advance(400 + this.rng.next() * 1000);
    }
  }

  /** Deliveries whose receive time has passed. */
  take(uptoMs = Infinity): Delivery[] {
    const ready: Delivery[] = [];
    const rest: Delivery[] = [];
    for (const d of this.out) (d.t <= uptoMs ? ready : rest).push(d);
    this.out = rest;
    return ready;
  }
  takeEvents(): LinkEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }
}

/** Run a scripted pilot to completion and return every delivered chunk (for tests and golden files). */
export function recordSession(pilot: Pilot, cfg?: SensorConfig, link?: LinkConfig, durationMs?: number, commands: { atMs: number; bytes: Uint8Array }[] = []) {
  const emu = new CoreEmulator(pilot, cfg ?? defaultSensorConfig(), link ?? defaultLink());
  const chunks: Delivery[] = [];
  const pending = [...commands].sort((a, b) => a.atMs - b.atMs);
  const end = () => durationMs ?? pilot.durationMs ?? 10000;
  for (let t = 0; t < end() && t < 600_000; t += 100) {
    while (pending.length && pending[0].atMs <= t) emu.write(pending.shift()!.bytes);
    emu.runUntil(t + 100);
    chunks.push(...emu.take(emu.nowMs));
  }
  chunks.push(...emu.take());
  return { chunks, emu };
}
