/**
 * Defect rules. Each rule looks at one lit sample and returns the candidate causes that would
 * produce that defect, with a severity (how far past the threshold). Segments of consecutive
 * samples become defects; the cause reported is the one with the largest summed severity, with
 * the mean observed value of that parameter over the segment and its target band, so every defect
 * in the report points to a moment, a parameter and a number.
 *
 * Cause → defect mapping follows common SMAW troubleshooting guidance (ESAB, Lincoln, Hobart
 * technique guides cited in welding.json): long arc → porosity, spatter, undercut; high current
 * or fast travel → undercut; slow travel / low current → overlap, slag; low current / fast travel
 * / long arc / wrong angle → lack of fusion; push angle → slag ahead of the pool; wrong polarity
 * → unstable arc, spatter, porosity; damp low-hydrogen rods → porosity. Thresholds are teaching
 * values (verified=false) and live in the code below so they are visible and testable.
 */
import type { Band } from '../scoring';
import type { DefectKind } from './bead';
import type { ParamKey, WeldConfig } from './config';

export type CauseParam = ParamKey | 'current' | 'beadWidth' | 'weave' | 'polarity' | 'storage' | 'strikePosition';

export interface Cause {
  param: CauseParam;
  value: number;
  band: Band;
  dir: 'high' | 'low' | 'wrong';
  severity: number;
}

export interface LitSample {
  t: number;
  pos: number;
  lat: number;
  arc: number;
  current: number;
  speed: number;
  work: number;
  travel: number;
  width: number;
  weave: number;
}

const hi = (param: CauseParam, value: number, limit: number, band: Band, scale: number): Cause | null =>
  value > limit ? { param, value, band, dir: 'high', severity: (value - limit) / scale } : null;
const lo = (param: CauseParam, value: number, limit: number, band: Band, scale: number): Cause | null =>
  value < limit ? { param, value, band, dir: 'low', severity: (limit - value) / scale } : null;

export type Rule = (s: LitSample, c: WeldConfig, ctx: { polarityOk: boolean }) => (Cause | null)[];

export const RULES: Record<Exclude<DefectKind, 'strikeOutside'>, Rule> = {
  undercut: (s, c) => {
    const B = c.bands;
    const iMid = (B.current.lo + B.current.hi) / 2;
    return [
      hi('current', s.current, B.current.hi * 1.02, B.current, 0.1 * B.current.hi),
      hi('arcLength', s.arc, B.arcLength.hi * 1.6, B.arcLength, B.arcLength.hi * 0.3),
      s.current > iMid ? hi('travelSpeed', s.speed, B.travelSpeed.hi * 1.2, B.travelSpeed, 0.2 * B.travelSpeed.hi) : null,
      c.joint === 'fillet' ? lo('workAngle', s.work, B.workAngle.lo - 5, B.workAngle, 5) : null, // arc aimed at the web
    ];
  },
  overlap: (s, c) => {
    const B = c.bands;
    const iMid = (B.current.lo + B.current.hi) / 2;
    return [
      s.current < iMid ? lo('travelSpeed', s.speed, B.travelSpeed.lo * 0.8, B.travelSpeed, 0.2 * B.travelSpeed.lo) : null,
      lo('current', s.current, B.current.lo * 0.98, B.current, 0.1 * B.current.lo),
      c.joint === 'fillet' ? hi('workAngle', s.work, B.workAngle.hi + 8, B.workAngle, 5) : null, // arc aimed at the base
    ];
  },
  porosity: (s, c, ctx) => {
    const B = c.bands;
    const basic = c.setup.electrode === 'E7018';
    return [
      hi('arcLength', s.arc, B.arcLength.hi * (basic ? 1.25 : 1.5), B.arcLength, B.arcLength.hi * 0.25),
      !ctx.polarityOk ? { param: 'polarity', value: 0, band: { lo: 0, hi: 0 }, dir: 'wrong', severity: 0.6 } : null,
      basic && !c.setup.dryStorage ? { param: 'storage', value: 0, band: { lo: 0, hi: 0 }, dir: 'wrong', severity: 0.8 } : null,
      basic ? lo('travelAngle', s.travel, -5, B.travelAngle, 5) : null,
    ];
  },
  slagInclusion: (s, c) => {
    const B = c.bands;
    const iMid = (B.current.lo + B.current.hi) / 2;
    return [
      lo('travelAngle', s.travel, -3, B.travelAngle, 5), // push angle: slag runs ahead of the pool
      s.current < iMid ? lo('travelSpeed', s.speed, B.travelSpeed.lo * 0.7, B.travelSpeed, 0.2 * B.travelSpeed.lo) : null,
    ];
  },
  lackOfFusion: (s, c) => {
    const B = c.bands;
    const target = (B.workAngle.lo + B.workAngle.hi) / 2;
    return [
      lo('current', s.current, B.current.lo * 0.95, B.current, 0.1 * B.current.lo),
      hi('travelSpeed', s.speed, B.travelSpeed.hi * 1.3, B.travelSpeed, 0.2 * B.travelSpeed.hi),
      hi('arcLength', s.arc, B.arcLength.hi * 1.6, B.arcLength, B.arcLength.hi * 0.3),
      c.joint === 'fillet' && Math.abs(s.work - target) > 15
        ? { param: 'workAngle', value: s.work, band: B.workAngle, dir: s.work > target ? 'high' : 'low', severity: (Math.abs(s.work - target) - 15) / 5 }
        : null,
    ];
  },
  spatter: (s, c, ctx) => {
    const B = c.bands;
    return [
      hi('arcLength', s.arc, B.arcLength.hi * 1.3, B.arcLength, B.arcLength.hi * 0.3),
      hi('current', s.current, B.current.hi * 1.05, B.current, 0.1 * B.current.hi),
      !ctx.polarityOk ? { param: 'polarity', value: 0, band: { lo: 0, hi: 0 }, dir: 'wrong', severity: 1 } : null,
    ];
  },
  tooNarrow: (s, c) => {
    const B = c.bands;
    if (s.width >= B.beadWidth.lo) return [];
    // pick the parameter pushing the bead narrow
    return [
      hi('travelSpeed', s.speed, B.travelSpeed.hi, B.travelSpeed, 0.2 * B.travelSpeed.hi),
      lo('current', s.current, B.current.lo, B.current, 0.1 * B.current.lo),
      lo('arcLength', s.arc, B.arcLength.lo, B.arcLength, B.arcLength.lo * 0.3),
      { param: 'beadWidth', value: s.width, band: B.beadWidth, dir: 'low', severity: 0.05 },
    ];
  },
  tooWide: (s, c) => {
    const B = c.bands;
    if (s.width <= B.beadWidth.hi) return [];
    const weaveMax = (c.std.technique.weaveMaxFactor.value * parseFloat(c.setup.diameter)) / 2;
    return [
      lo('travelSpeed', s.speed, B.travelSpeed.lo, B.travelSpeed, 0.2 * B.travelSpeed.lo),
      hi('weave', s.weave, c.weaveAllowed ? weaveMax : 1.5, { lo: 0, hi: c.weaveAllowed ? weaveMax : 1.5 }, 1),
      hi('arcLength', s.arc, B.arcLength.hi, B.arcLength, B.arcLength.hi * 0.3),
      hi('current', s.current, B.current.hi, B.current, 0.1 * B.current.hi),
      { param: 'beadWidth', value: s.width, band: B.beadWidth, dir: 'high', severity: 0.05 },
    ];
  },
};

export interface Defect {
  kind: DefectKind;
  tStart: number;
  tEnd: number;
  posStart: number;
  posEnd: number;
  cause: Cause;
  /** mean severity over the segment */
  severity: number;
}

interface Open {
  tStart: number;
  posStart: number;
  tLast: number;
  posLast: number;
  causes: Map<string, { c: Cause; sev: number; sum: number; n: number }>;
  sev: number;
  n: number;
}

/** Turns per-sample rule hits into defect segments with a dominant cause. */
export class DefectTracker {
  defects: Defect[] = [];
  private open = new Map<DefectKind, Open>();
  constructor(
    private minDurMs = 300,
    private gapMs = 300,
    private minLenMm = 2,
  ) {}

  push(kind: DefectKind, s: LitSample, causes: (Cause | null)[]) {
    const real = causes.filter((c): c is Cause => !!c && c.severity > 0);
    const o = this.open.get(kind);
    if (!real.length) {
      if (o && s.t - o.tLast > this.gapMs) this.close(kind);
      return;
    }
    const cur =
      o ??
      ({ tStart: s.t, posStart: s.pos, tLast: s.t, posLast: s.pos, causes: new Map(), sev: 0, n: 0 } as Open);
    cur.tLast = s.t;
    cur.posLast = s.pos;
    for (const c of real) {
      const k = c.param + c.dir;
      const e = cur.causes.get(k) ?? { c, sev: 0, sum: 0, n: 0 };
      e.sev += Math.min(3, c.severity);
      e.sum += c.value;
      e.n++;
      cur.causes.set(k, e);
      cur.sev += Math.min(3, c.severity);
      cur.n++;
    }
    this.open.set(kind, cur);
  }

  /** called with the time of every lit sample so segments close when the condition stops */
  tick(t: number) {
    for (const [k, o] of this.open) if (t - o.tLast > this.gapMs) this.close(k);
  }

  close(kind: DefectKind) {
    const o = this.open.get(kind);
    this.open.delete(kind);
    if (!o) return;
    const dur = o.tLast - o.tStart;
    const len = Math.abs(o.posLast - o.posStart);
    if (dur < this.minDurMs && len < this.minLenMm) return;
    let best: { c: Cause; sev: number; sum: number; n: number } | null = null;
    for (const e of o.causes.values()) if (!best || e.sev > best.sev) best = e;
    if (!best) return;
    this.defects.push({
      kind,
      tStart: o.tStart,
      tEnd: o.tLast,
      posStart: Math.min(o.posStart, o.posLast),
      posEnd: Math.max(o.posStart, o.posLast),
      cause: { ...best.c, value: best.sum / best.n, severity: best.sev / best.n },
      severity: o.sev / Math.max(1, o.n),
    });
  }

  closeAll() {
    for (const k of [...this.open.keys()]) this.close(k);
  }

  /** a point defect (arc strike outside the joint) */
  point(kind: DefectKind, t: number, pos: number, cause: Cause) {
    this.defects.push({ kind, tStart: t, tEnd: t, posStart: pos, posEnd: pos, cause, severity: cause.severity });
  }
}
