/**
 * Transports: Web Bluetooth, WebSocket (the core's Wi-Fi), the emulator, and replay of a recording.
 * All of them deliver raw bytes into the same PacketAssembler (FrameSource.ingest).
 */
import { BLE_CMD_UUID, BLE_DATA_UUID, BLE_NAME_PREFIX, BLE_SERVICE_UUID } from '../protocol/packets';
import { CoreEmulator, defaultLink, type LinkConfig } from '../emulator/core-emulator';
import { defaultSensorConfig, type Pilot, type PhysicalState, type SensorConfig } from '../emulator/types';
import type { Prefs } from '../emulator/firmware';
import { qslerp } from '../math/quat';
import { FrameSource, type RecordedChunk } from './types';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// ================================================================ BLE =======
export class BleSource extends FrameSource {
  readonly kind = 'ble' as const;
  readonly simulated = false;
  private device: BluetoothDevice | null = null;
  private cmdChar: BluetoothRemoteGATTCharacteristic | null = null;
  private wanted = false;
  private retry = 0;

  static supported(): boolean {
    return typeof navigator !== 'undefined' && !!navigator.bluetooth && (typeof isSecureContext === 'undefined' || isSecureContext);
  }

  async connect() {
    if (!BleSource.supported()) {
      this.setStatus('unsupported', 'conn.bleUnsupported');
      return;
    }
    this.wanted = true;
    this.setStatus('connecting');
    try {
      this.device = await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: BLE_NAME_PREFIX }], optionalServices: [BLE_SERVICE_UUID] });
      this.deviceName = this.device.name ?? 'KAKUMA-CORE';
      this.device.addEventListener('gattserverdisconnected', () => this.onDrop());
      await this.open();
    } catch (e) {
      this.setStatus('error', String((e as Error).message ?? e));
    }
  }

  private async open() {
    const d = this.device!;
    const server = await d.gatt!.connect();
    const svc = await server.getPrimaryService(BLE_SERVICE_UUID);
    const data = await svc.getCharacteristic(BLE_DATA_UUID);
    this.cmdChar = await svc.getCharacteristic(BLE_CMD_UUID);
    data.addEventListener('characteristicvaluechanged', (ev) => {
      const v = (ev.target as BluetoothRemoteGATTCharacteristic).value!;
      this.ingest(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), now());
    });
    await data.startNotifications();
    this.retry = 0;
    this.asm.reset();
    this.setStatus('connected', this.deviceName);
  }

  private onDrop() {
    this.cmdChar = null;
    if (!this.wanted) return;
    this.setStatus('reconnecting');
    const delay = Math.min(8000, 500 * 2 ** this.retry++);
    setTimeout(() => {
      if (!this.wanted || !this.device) return;
      this.open().catch(() => this.onDrop());
    }, delay);
  }

  async disconnect() {
    this.wanted = false;
    this.device?.gatt?.disconnect();
    this.setStatus('idle');
  }

  protected async write(bytes: Uint8Array) {
    if (!this.cmdChar) return false;
    try {
      const buf = bytes.slice().buffer;
      if (this.cmdChar.writeValueWithoutResponse) await this.cmdChar.writeValueWithoutResponse(buf);
      else await this.cmdChar.writeValue(buf);
      return true;
    } catch {
      return false;
    }
  }
}

// ========================================================== WebSocket =======
export class WebSocketSource extends FrameSource {
  readonly kind = 'websocket' as const;
  readonly simulated = false;
  private ws: WebSocket | null = null;
  private wanted = false;
  private retry = 0;
  constructor(public url = WebSocketSource.defaultUrl()) {
    super();
    this.deviceName = url;
  }
  static defaultUrl() {
    if (typeof location === 'undefined') return 'ws://192.168.4.1/ws';
    return `ws://${location.host || '192.168.4.1'}/ws`;
  }
  /** true when this page was served by the core itself */
  static servedByCore() {
    return typeof location !== 'undefined' && (__BUILD_TARGET__ === 'esp' || location.hostname === '192.168.4.1');
  }
  async connect() {
    this.wanted = true;
    this.setStatus('connecting');
    this.open();
  }
  private open() {
    const ws = new WebSocket(this.url);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.asm.reset();
      this.setStatus('connected', this.url);
    };
    ws.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) this.ingest(new Uint8Array(ev.data), now());
    };
    ws.onclose = () => {
      this.ws = null;
      if (!this.wanted) return;
      this.setStatus('reconnecting');
      setTimeout(() => this.wanted && this.open(), Math.min(8000, 500 * 2 ** this.retry++));
    };
    ws.onerror = () => ws.close();
  }
  async disconnect() {
    this.wanted = false;
    this.ws?.close();
    this.setStatus('idle');
  }
  protected async write(bytes: Uint8Array) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(bytes);
    return true;
  }
}

// ============================================================ Emulator ======

/** Runs a pilot from its own t = 0, starting at `t0` of the emulator clock. */
export class OffsetPilot implements Pilot {
  constructor(
    public inner: Pilot,
    public t0: number,
  ) {}
  get station() {
    return this.inner.station;
  }
  get durationMs() {
    return this.inner.durationMs;
  }
  state(t: number): PhysicalState {
    return this.inner.state(Math.max(0, t - this.t0));
  }
  update(fb: { tMs: number; haptic: boolean }) {
    this.inner.update?.({ ...fb, tMs: fb.tMs - this.t0 });
  }
}

/**
 * A pilot whose inner pilot can be swapped while the emulated core keeps running. A person does
 * not teleport a tool: the switch blends from the old pose to the new pilot's first pose over
 * `blendMs` (an instant 45° jump would saturate the ±500 dps gyro and upset the attitude filter).
 */
export class SwitchablePilot implements Pilot {
  private from: PhysicalState | null = null;
  private t0 = 0;
  constructor(
    public cur: Pilot,
    public blendMs = 1800,
  ) {}
  get station() {
    return this.cur.station;
  }
  switchTo(next: Pilot, nowMs: number, lastState: PhysicalState) {
    this.from = lastState;
    this.t0 = nowMs;
    this.cur = next;
  }
  state(t: number): PhysicalState {
    const s = this.cur.state(t);
    if (!this.from || t >= this.t0 + this.blendMs) return s;
    const u = Math.max(0, (t - this.t0) / this.blendMs);
    const k = u * u * (3 - 2 * u);
    const f = this.from;
    return { ...s, p: [f.p[0] + (s.p[0] - f.p[0]) * k, f.p[1] + (s.p[1] - f.p[1]) * k, f.p[2] + (s.p[2] - f.p[2]) * k], q: qslerp(f.q, s.q, k) };
  }
  update(fb: { tMs: number; haptic: boolean }) {
    this.cur.update?.(fb);
  }
}

const PREFS_KEY = 'kakuma.emulator.nvs';

export class EmulatorSource extends FrameSource {
  readonly kind = 'emulator' as const;
  readonly simulated = true;
  emu: CoreEmulator;
  pilot: SwitchablePilot;
  private timer: ReturnType<typeof setInterval> | null = null;
  private wall0 = 0;
  private emu0 = 0;
  speed = 1;

  constructor(initial: Pilot, cfg: SensorConfig = defaultSensorConfig(Math.floor(Math.random() * 1e6)), link: LinkConfig = defaultLink()) {
    super();
    this.pilot = new SwitchablePilot(initial);
    let prefs: Prefs | undefined;
    try {
      const s = typeof localStorage !== 'undefined' ? localStorage.getItem(PREFS_KEY) : null;
      if (s) prefs = JSON.parse(s);
    } catch {
      /* ignore */
    }
    this.emu = new CoreEmulator(this.pilot, cfg, link, prefs);
    this.deviceName = 'KAKUMA-CORE-EMU1';
  }

  /** Replace what the simulated learner is doing: they pick the tool up (blend), then start. */
  setPilot(p: Pilot) {
    const now = this.emu.nowMs;
    const last = this.pilot.state(now);
    this.pilot.switchTo(new OffsetPilot(p, now + this.pilot.blendMs), now, last);
  }
  get emuMs() {
    return this.emu.nowMs;
  }

  async connect() {
    this.setStatus('connecting');
    this.emu.runUntil(this.emu.nowMs + 400);
    this.emu.connect();
    this.wall0 = now();
    this.emu0 = this.emu.nowMs;
    this.asm.reset();
    this.setStatus('connected', this.deviceName);
    this.timer = setInterval(() => this.tick(), 20);
  }

  /** advance the emulator to the wall clock and deliver what is due */
  tick() {
    const target = this.emu0 + (now() - this.wall0) * this.speed;
    this.emu.runUntil(target);
    for (const e of this.emu.takeEvents()) this.setStatus(e.kind === 'connected' ? 'connected' : 'reconnecting', this.deviceName);
    for (const d of this.emu.take(target)) this.ingest(d.bytes, d.t);
  }

  /** run faster than real time (tests): advance by ms of emulator time now */
  advance(ms: number) {
    const target = this.emu.nowMs + ms;
    this.emu.runUntil(target);
    for (const e of this.emu.takeEvents()) this.setStatus(e.kind === 'connected' ? 'connected' : 'reconnecting', this.deviceName);
    for (const d of this.emu.take(target)) this.ingest(d.bytes, d.t);
    this.wall0 = now();
    this.emu0 = this.emu.nowMs;
  }

  async disconnect() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.emu.disconnect();
    this.savePrefs();
    this.setStatus('idle');
  }

  savePrefs() {
    try {
      localStorage?.setItem(PREFS_KEY, JSON.stringify(this.emu.fw.prefs));
    } catch {
      /* ignore */
    }
  }

  protected async write(bytes: Uint8Array) {
    const ok = this.emu.write(bytes);
    setTimeout(() => this.savePrefs(), 4000);
    return ok;
  }
}

// ============================================================== Replay ======
export class ReplaySource extends FrameSource {
  readonly kind = 'replay' as const;
  private i = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private wall0 = 0;
  constructor(
    private chunks: RecordedChunk[],
    readonly simulated: boolean,
    public speed = 1,
  ) {
    super();
    this.deviceName = 'replay';
  }
  async connect() {
    this.i = 0;
    this.asm.reset();
    this.wall0 = now();
    this.setStatus('connected', 'replay');
    this.timer = setInterval(() => this.pump(), 20);
  }
  private pump() {
    if (!this.chunks.length) return;
    const t0 = this.chunks[0].t;
    const until = t0 + (now() - this.wall0) * this.speed;
    while (this.i < this.chunks.length && this.chunks[this.i].t <= until) {
      const c = this.chunks[this.i++];
      this.ingest(c.bytes, c.t);
    }
    if (this.i >= this.chunks.length) {
      this.asm.flush();
      void this.disconnect();
    }
  }
  /** deliver everything immediately (tests, report regeneration) */
  drain() {
    for (; this.i < this.chunks.length; this.i++) this.ingest(this.chunks[this.i].bytes, this.chunks[this.i].t);
    this.asm.flush();
  }
  async disconnect() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.setStatus('idle');
  }
  protected async write() {
    return false; // a recording cannot take commands
  }
}
