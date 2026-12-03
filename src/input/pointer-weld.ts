/**
 * Cursor mode for welding: mouse, trackpad or touch. Trains procedure, recognition and judgement
 * (setup, strike, feeding the rod as it burns, travel speed, angles), NOT hand steadiness; its
 * scores are kept separate from hardware scores (inputClass 'cursor').
 *
 *  - press and hold on the weld track = strike and keep the arc; the press position along the
 *    track is the electrode position along the joint, across the track is the lateral offset
 *  - wheel / ↑ ↓ keys / hold the feed buttons = move the holder down or up (the virtual rod burns,
 *    so the learner must keep feeding down to hold the arc length: the core stick-welding skill)
 *  - Q/E or the slider = work angle, W/S or the slider = travel angle
 */
import type { MeasureSource } from '../exercises/attempt';
import type { WeldMeasure } from '../domain/welding/config';
import { sideForWork, type JointKind, type WebSide } from '../math/angles';
import { slope } from '../domain/welding/travel';

export interface PointerWeldControls {
  /** mm along the joint from the start mark */
  pos: number;
  /** mm across the joint */
  lat: number;
  /** printed-stub-equivalent gap: holder height along the rod axis (mm) */
  holderGap: number;
  work: number;
  travel: number;
  arcButton: boolean;
  /** feed rate while a feed button is held, mm/s (negative = down) */
  feedRate: number;
}

export class PointerWeldSource implements MeasureSource<WeldMeasure> {
  readonly kind = 'pointer' as const;
  readonly inputClass = 'cursor' as const;
  readonly simulated = false as const;
  c: PointerWeldControls;
  private cbs = new Set<(m: WeldMeasure) => void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private hist: { t: number; pos: number }[] = [];
  private t0 = 0;
  private lastT = 0;

  constructor(
    private joint: JointKind,
    private webSide: WebSide,
    rodStartMm: number,
    stubBelowJaw = 36,
  ) {
    const workTarget = joint === 'fillet' ? 45 : 90;
    // start with the virtual tip 15 mm clear of the work
    this.c = { pos: 0, lat: 0, holderGap: rodStartMm - stubBelowJaw + 15, work: workTarget, travel: 10, arcButton: false, feedRate: 0 };
  }

  onMeasure(cb: (m: WeldMeasure) => void) {
    this.cbs.add(cb);
    return () => this.cbs.delete(cb);
  }

  start() {
    this.t0 = performance.now();
    this.lastT = 0;
    this.timer = setInterval(() => this.tick(), 20);
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** wheel notch or key: move the holder (mm, + = up) */
  nudge(mm: number) {
    this.c.holderGap = Math.max(-5, this.c.holderGap + mm);
  }

  /** advance one 20 ms tick (exposed for tests) */
  tick(tMs?: number) {
    const t = tMs ?? performance.now() - this.t0;
    const dt = this.lastT ? (t - this.lastT) / 1000 : 0.02;
    this.lastT = t;
    if (this.c.feedRate) this.c.holderGap = Math.max(-5, this.c.holderGap + this.c.feedRate * dt);
    this.hist.push({ t, pos: this.c.pos });
    while (this.hist.length > 2 && this.hist[0].t < t - 1000) this.hist.shift();
    const side = sideForWork(this.c.work, this.joint, this.webSide);
    const m: WeldMeasure = {
      t,
      travelDeg: this.c.travel,
      sideDeg: side,
      work: this.c.work,
      gapPhys: this.c.holderGap,
      speed: slope(this.hist),
      pos: this.c.pos,
      lat: this.c.lat,
      flowOk: true,
      button: this.c.arcButton,
    };
    this.cbs.forEach((cb) => cb(m));
    return m;
  }
}
