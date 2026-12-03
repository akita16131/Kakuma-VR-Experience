import { PacketAssembler, type CoreFrame, type LinkStats } from '../protocol/assembler';
import { encodeCommand, type Command } from '../protocol/packets';

export type InputKind = 'ble' | 'websocket' | 'emulator' | 'pointer' | 'replay';
export type InputClass = 'hardware' | 'cursor';
export type ConnState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'lost' | 'error' | 'unsupported';

export interface StatusEvent {
  state: ConnState;
  detail?: string; // i18n key or device name
}

/** One chunk as received from a transport, for recording and replay. */
export interface RecordedChunk {
  t: number;
  bytes: Uint8Array;
}

export interface TrainerInput {
  readonly kind: InputKind;
  readonly inputClass: InputClass;
  /** emulator and demo data are labelled "simulated" everywhere */
  readonly simulated: boolean;
  readonly status: ConnState;
  deviceName: string;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  /** send a command over the same transport; false if it could not be sent */
  send(cmd: Command): Promise<boolean>;
  onFrame(cb: (f: CoreFrame) => void): () => void;
  onStatus(cb: (s: StatusEvent) => void): () => void;
  stats(): LinkStats;
  /** start/stop recording the raw chunks (for replay and golden sessions) */
  startRecording(): void;
  stopRecording(): RecordedChunk[];
}

type Cb<T> = (v: T) => void;

/** Shared plumbing: listeners, the packet assembler, status, recording. */
export abstract class FrameSource implements TrainerInput {
  abstract readonly kind: InputKind;
  readonly inputClass: InputClass = 'hardware';
  abstract readonly simulated: boolean;
  deviceName = '';
  status: ConnState = 'idle';
  protected frameCbs = new Set<Cb<CoreFrame>>();
  protected statusCbs = new Set<Cb<StatusEvent>>();
  protected asm = new PacketAssembler((f) => this.frameCbs.forEach((cb) => cb(f)));
  private rec: RecordedChunk[] | null = null;

  abstract connect(): Promise<void>;
  abstract disconnect(): Promise<void>;
  protected abstract write(bytes: Uint8Array): Promise<boolean>;

  /**
   * The firmware has ONE pending-command slot (CmdCb::onWrite sets pendingCmd; loop() consumes it
   * once per iteration), so a second write arriving before the loop runs overwrites the first,
   * and blocking commands (Z, T, C) stall the loop for 1–2 s (DECISIONS D22). Commands are queued;
   * after each one the queue waits until the core has streamed two new packets (proof that loop()
   * ran again) or 3 s, and at least 60 ms.
   */
  private queue: Promise<unknown> = Promise.resolve();
  static readonly CMD_SPACING_MS = 60;
  send(cmd: Command): Promise<boolean> {
    const bytes = encodeCommand(cmd);
    const run = this.queue.then(async () => {
      const ok = await this.write(bytes);
      if (ok) await this.waitFrames(2, 3000);
      await new Promise((r) => setTimeout(r, FrameSource.CMD_SPACING_MS));
      return ok;
    });
    this.queue = run.catch(() => false);
    return run;
  }
  private waitFrames(n: number, timeoutMs: number): Promise<void> {
    return new Promise((res) => {
      let seen = 0;
      const done = () => {
        clearTimeout(to);
        this.frameCbs.delete(cb);
        res();
      };
      const cb = () => {
        if (++seen >= n) done();
      };
      const to = setTimeout(done, timeoutMs);
      this.frameCbs.add(cb);
    });
  }
  onFrame(cb: Cb<CoreFrame>) {
    this.frameCbs.add(cb);
    return () => this.frameCbs.delete(cb);
  }
  onStatus(cb: Cb<StatusEvent>) {
    this.statusCbs.add(cb);
    cb({ state: this.status });
    return () => this.statusCbs.delete(cb);
  }
  stats(): LinkStats {
    return { ...this.asm.stats };
  }
  startRecording() {
    this.rec = [];
  }
  stopRecording() {
    const r = this.rec ?? [];
    this.rec = null;
    return r;
  }
  protected setStatus(state: ConnState, detail?: string) {
    this.status = state;
    this.statusCbs.forEach((cb) => cb({ state, detail }));
  }
  /** feed bytes from the transport */
  protected ingest(bytes: Uint8Array, t: number) {
    if (this.rec) this.rec.push({ t, bytes: new Uint8Array(bytes) });
    this.asm.push(bytes, t);
  }
}

// ----------------------------------------------------------- recordings -----

/** Compact binary recording: per chunk float64 t, uint8 length, bytes. */
export function packRecording(chunks: RecordedChunk[]): Uint8Array {
  const size = chunks.reduce((s, c) => s + 9 + c.bytes.length, 4);
  const out = new Uint8Array(size);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x4b4b5231, false); // "KKR1"
  let o = 4;
  for (const c of chunks) {
    dv.setFloat64(o, c.t, true);
    out[o + 8] = c.bytes.length;
    out.set(c.bytes, o + 9);
    o += 9 + c.bytes.length;
  }
  return out;
}

export function unpackRecording(buf: Uint8Array): RecordedChunk[] {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.length < 4 || dv.getUint32(0, false) !== 0x4b4b5231) throw new Error('not a Kakuma recording');
  const out: RecordedChunk[] = [];
  let o = 4;
  while (o + 9 <= buf.length) {
    const t = dv.getFloat64(o, true);
    const n = buf[o + 8];
    out.push({ t, bytes: buf.slice(o + 9, o + 9 + n) });
    o += 9 + n;
  }
  return out;
}
