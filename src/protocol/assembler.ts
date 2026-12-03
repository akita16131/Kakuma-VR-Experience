import {
  FLAG_BLE_CONNECTED,
  FLAG_CLICKED,
  FLAG_CORE_BUTTON,
  FLAG_DIST_VALID,
  FLAG_FLOW_VALID,
  FLAG_HOUSING_BUTTON,
  Housing,
  TYPE_A,
  decodeChunk,
  type PacketA,
  type PacketB,
} from './packets';

export type Quat = [number, number, number, number]; // w, x, y, z

/** One 50 Hz tick of the core, decoded into engineering units. */
export interface CoreFrame {
  t: number; // ms, receive clock of the source
  seq: number;
  quat: Quat;
  distMm: number;
  distValid: boolean;
  flowX: number;
  flowY: number;
  flowValid: boolean;
  wVertDps: number;
  coreButton: boolean;
  housingButton: boolean;
  bleConnected: boolean;
  clicked: boolean;
  housing: Housing;
  torqueNm: number;
  turnDeg: number;
  contactA: number;
  contactB: number;
  vbatMv: number;
  busMv: number;
  speedMmS: number;
  travelDeg: number;
  sideDeg: number;
  hasA: boolean;
  hasB: boolean;
  /** ticks missing between the previous frame and this one (sequence gap) */
  lost: number;
}

export interface LinkStats {
  frames: number;
  lostTicks: number;
  partial: number;
  badBytes: number;
  rateHz: number;
  lossPct: number;
}

export function frameFrom(a: PacketA | null, b: PacketB | null, t: number, lost: number, prev?: CoreFrame | null): CoreFrame {
  const base: CoreFrame = prev
    ? { ...prev }
    : {
        t,
        seq: 0,
        quat: [1, 0, 0, 0],
        distMm: 0,
        distValid: false,
        flowX: 0,
        flowY: 0,
        flowValid: false,
        wVertDps: 0,
        coreButton: false,
        housingButton: false,
        bleConnected: false,
        clicked: false,
        housing: Housing.None,
        torqueNm: 0,
        turnDeg: 0,
        contactA: 0,
        contactB: 0,
        vbatMv: 0,
        busMv: 3300,
        speedMmS: 0,
        travelDeg: 0,
        sideDeg: 0,
        hasA: false,
        hasB: false,
        lost: 0,
      };
  base.t = t;
  base.lost = lost;
  base.hasA = !!a;
  base.hasB = !!b;
  if (a) {
    base.seq = a.seq;
    base.quat = [a.q0 / 10000, a.q1 / 10000, a.q2 / 10000, a.q3 / 10000];
    base.distMm = a.distMm;
    base.distValid = (a.flags & FLAG_DIST_VALID) !== 0 && a.distMm > 0;
    base.flowX = a.flowX;
    base.flowY = a.flowY;
    base.flowValid = (a.flags & FLAG_FLOW_VALID) !== 0;
    base.wVertDps = a.wVert10 / 10;
    base.coreButton = (a.flags & FLAG_CORE_BUTTON) !== 0;
    base.housingButton = (a.flags & FLAG_HOUSING_BUTTON) !== 0;
    base.bleConnected = (a.flags & FLAG_BLE_CONNECTED) !== 0;
    base.clicked = (a.flags & FLAG_CLICKED) !== 0;
    base.housing = a.housing as Housing;
  } else {
    // A lost: flow counts of this tick are unknown; do not reuse the previous tick's counts.
    base.flowX = 0;
    base.flowY = 0;
  }
  if (b) {
    base.seq = b.seq;
    base.torqueNm = b.torqueCNm / 100;
    base.turnDeg = b.turn10 / 10;
    base.contactA = b.contactA;
    base.contactB = b.contactB;
    base.vbatMv = b.vbatMv;
    base.busMv = b.busMv;
    base.speedMmS = b.speedMmS;
    base.travelDeg = b.travel10 / 10;
    base.sideDeg = b.side10 / 10;
  }
  return base;
}

/**
 * Pairs A and B packets of the same tick into CoreFrames. Accepts arbitrary chunks (20-byte BLE
 * notifications, 40-byte WebSocket messages). A frame is emitted when B arrives for the pending A,
 * or when a new A arrives while the previous one is still waiting (B lost).
 */
export class PacketAssembler {
  private pendingA: PacketA | null = null;
  private pendingT = 0;
  private last: CoreFrame | null = null;
  private lastSeq: number | null = null;
  private tFirst = 0;
  stats: LinkStats = { frames: 0, lostTicks: 0, partial: 0, badBytes: 0, rateHz: 0, lossPct: 0 };

  constructor(private readonly emit: (f: CoreFrame) => void) {}

  reset() {
    this.pendingA = null;
    this.last = null;
    this.lastSeq = null;
    this.stats = { frames: 0, lostTicks: 0, partial: 0, badBytes: 0, rateHz: 0, lossPct: 0 };
  }

  push(chunk: Uint8Array, t: number) {
    const { packets, badBytes } = decodeChunk(chunk);
    this.stats.badBytes += badBytes;
    for (const p of packets) {
      if (p.type === TYPE_A) {
        if (this.pendingA) this.out(this.pendingA, null, this.pendingT);
        this.pendingA = p;
        this.pendingT = t;
      } else {
        if (this.pendingA && this.pendingA.seq === p.seq) {
          this.out(this.pendingA, p, t);
          this.pendingA = null;
        } else {
          if (this.pendingA) {
            this.out(this.pendingA, null, this.pendingT);
            this.pendingA = null;
          }
          this.out(null, p, t);
        }
      }
    }
  }

  /** Emit a waiting A packet whose B never came (call on a timer or at end of stream). */
  flush() {
    if (this.pendingA) {
      this.out(this.pendingA, null, this.pendingT);
      this.pendingA = null;
    }
  }

  private out(a: PacketA | null, b: PacketB | null, t: number) {
    const seq = (a ?? b)!.seq;
    let lost = 0;
    if (this.lastSeq !== null) {
      const gap = (seq - this.lastSeq + 256) % 256;
      if (gap === 0) return; // duplicate
      lost = gap - 1;
    } else {
      this.tFirst = t;
    }
    this.lastSeq = seq;
    const f = frameFrom(a, b, t, lost, this.last);
    this.last = f;
    const s = this.stats;
    s.frames++;
    s.lostTicks += lost;
    if (!a || !b) s.partial++;
    const span = (t - this.tFirst) / 1000;
    if (span > 0.5) s.rateHz = (s.frames + s.lostTicks - 1) / span;
    s.lossPct = (100 * (s.lostTicks + s.partial * 0.5)) / Math.max(1, s.frames + s.lostTicks);
    this.emit(f);
  }
}
