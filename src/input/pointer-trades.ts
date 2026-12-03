/**
 * Cursor sources for the torque and tester exercises (procedure, recognition and judgement; not
 * hand strength or steadiness). Scores are kept separate (inputClass 'cursor').
 */
import type { MeasureSource } from '../exercises/attempt';
import type { TorqueMeasure } from '../domain/torque/engine';
import type { TesterAction, TesterMeasure } from '../domain/tester/procedure';
import type { Command } from '../protocol/packets';

abstract class Ticker<M> implements MeasureSource<M> {
  readonly kind = 'pointer' as const;
  readonly inputClass = 'cursor' as const;
  readonly simulated = false as const;
  protected cbs = new Set<(m: M) => void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  protected t0 = 0;
  protected last = 0;
  onMeasure(cb: (m: M) => void) {
    this.cbs.add(cb);
    return () => this.cbs.delete(cb);
  }
  start() {
    this.t0 = performance.now();
    this.timer = setInterval(() => this.tick(), 20);
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  abstract make(t: number, dt: number): M;
  tick(tMs?: number) {
    const t = tMs ?? performance.now() - this.t0;
    const dt = this.last ? Math.min(0.1, (t - this.last) / 1000) : 0.02;
    this.last = t;
    const m = this.make(t, dt);
    this.cbs.forEach((cb) => cb(m));
    return m;
  }
}

/**
 * Torque: tap a bolt to seat the spanner, then drag round it clockwise. The faster the drag, the
 * harder the pull (60°/s ≈ the click torque). The click latches like the firmware's (Q target,
 * reset below 30 % of target) and vibrates the phone where supported.
 */
export class PointerTorqueSource extends Ticker<TorqueMeasure> {
  bolt = 0;
  dragging = false;
  private rate = 0; // deg/s of the drag (clockwise +)
  private pendingDeg = 0;
  torque = 0;
  turn = 0;
  target = 0;
  clicked = false;
  onClick: (() => void) | null = null;
  constructor(private nmPer60dps: number) {
    super();
  }
  send(cmd: Command) {
    if (cmd.c === 'Q') {
      this.target = cmd.nm;
      this.clicked = false;
    }
    if (cmd.c === 'M') {
      this.turn = 0;
      this.clicked = false;
    }
  }
  /** pointer moved by `deg` around the seated bolt (clockwise +) */
  drag(deg: number) {
    this.pendingDeg += deg;
  }
  make(t: number, dt: number): TorqueMeasure {
    const inst = this.dragging ? this.pendingDeg / dt : 0;
    this.pendingDeg = 0;
    this.rate += (1 - Math.exp(-dt / 0.15)) * (inst - this.rate);
    const want = this.dragging && this.bolt ? Math.max(0, (this.rate / 60) * this.nmPer60dps) : 0;
    this.torque += (1 - Math.exp(-dt / (want > this.torque ? 0.25 : 0.12))) * (want - this.torque);
    if (this.dragging && this.rate > 0) this.turn += this.rate * dt;
    if (this.target > 0 && !this.clicked && this.torque >= this.target) {
      this.clicked = true;
      this.onClick?.();
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(120);
    }
    if (this.torque < 0.3 * this.target) this.clicked = false;
    return { t, torque: this.torque, turn: this.turn, bolt: this.bolt, clicked: this.clicked, button: false };
  }
}

/** Tester: choose a probe (red A / black B), tap a terminal; hold TEST. Actions are on-screen buttons. */
export class PointerTesterSource extends Ticker<TesterMeasure> {
  a = 0;
  b = 0;
  test = false;
  private pending: TesterAction | undefined;
  act(a: string) {
    this.pending = a as TesterAction;
  }
  make(t: number): TesterMeasure {
    const m: TesterMeasure = { t, a: this.a, b: this.b, test: this.test };
    if (this.pending) {
      m.action = this.pending;
      this.pending = undefined;
    }
    return m;
  }
}
