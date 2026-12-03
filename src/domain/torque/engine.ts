/**
 * Wheel-nut tightening engine: star sequence over passes, target per pass, the click (firmware Q
 * latch), over/under-torque, wrong order, jerky versus smooth pulls, and torque-plus-angle jobs.
 * Pure fold over TorqueMeasures, like every engine.
 */
import torqueJson from '../../data/standards/torque.json';
import { clamp100, sampleScore, weighted } from '../scoring';
import type { Command } from '../../protocol/packets';

export interface TorqueMeasure {
  t: number;
  torque: number; // N·m (trainer)
  turn: number; // deg, clockwise +
  bolt: number; // 0 none
  clicked: boolean; // firmware latch
  button: boolean; // housing MARK button
}

export interface TorqueJob {
  id: string;
  labelKey: string;
  realNm: { value: number; source: string; verified: boolean };
  scale: number;
  passes: number[];
  angleDeg?: { value: number; source: string; verified: boolean };
}

export const TORQUE_STD = torqueJson as unknown as {
  trainerMaxNm: { value: number };
  sequence5: { value: number[] };
  tolerancePct: { value: number };
  finalApproach: { maxRateFracPerS: number };
  jobs: TorqueJob[];
  sources: Record<string, { title: string; url: string; note: string }>;
};

export interface TorqueConfig {
  jobId: string;
  realNm: number;
  scale: number;
  /** trainer target for the final pass */
  targetNm: number;
  passFractions: number[];
  sequence: number[];
  tolerancePct: number;
  angleDeg: number; // 0 = no angle pass
  angleTolDeg: number;
  maxApproachRate: number; // fraction of target per second in the last 20 %
}

export function makeTorqueConfig(jobId = 'lc-alloy', over: Partial<TorqueConfig> = {}): TorqueConfig {
  const job = TORQUE_STD.jobs.find((j) => j.id === jobId) ?? TORQUE_STD.jobs[0];
  const target = Math.min(TORQUE_STD.trainerMaxNm.value * 0.9, Math.round(job.realNm.value * job.scale * 10) / 10);
  return {
    jobId: job.id,
    realNm: job.realNm.value,
    scale: job.scale,
    targetNm: target,
    passFractions: job.passes,
    sequence: TORQUE_STD.sequence5.value,
    tolerancePct: TORQUE_STD.tolerancePct.value,
    angleDeg: job.angleDeg?.value ?? 0,
    angleTolDeg: 7,
    maxApproachRate: TORQUE_STD.finalApproach.maxRateFracPerS,
    ...over,
  };
}

export interface Pull {
  bolt: number;
  pass: number; // index into passes; passes.length = angle pass
  kind: 'torque' | 'angle';
  target: number; // N·m for torque pulls, deg for angle pulls
  tStart: number;
  tEnd: number;
  peak: number;
  angle: number; // deg turned during the pull
  clicked: boolean;
  /** torque rise rate in the last 20 % before reaching target (fraction of target per second) */
  approachRate: number;
  /** count of torque drops > 8 % of target followed by a rise (jerks) */
  jerks: number;
  expectedBolt: number;
  outOfOrder: boolean;
  repeat: boolean;
}

export type TorqueIssue = 'overTorque' | 'underTorque' | 'wrongOrder' | 'jerky' | 'tooFastFinish' | 'angleShort' | 'angleOver' | 'incomplete';

export interface TorqueLive {
  t: number;
  pass: number;
  passes: number;
  kind: 'torque' | 'angle';
  expectedBolt: number;
  bolt: number;
  torque: number;
  turnInPull: number;
  target: number;
  band: { lo: number; hi: number };
  done: number[]; // bolts done in this pass
  clicked: boolean;
  prompt: string;
  lastPull: Pull | null;
  finished: boolean;
}

export interface TorqueResult {
  trade: 'torque';
  overall: number;
  pulls: Pull[];
  scores: { accuracy: number; sequence: number; smoothness: number; angle: number | null };
  issues: { kind: TorqueIssue; bolt: number; pass: number; value: number; target: number; t: number }[];
  verdicts: string[];
  topFix: { key: string; bolt?: number; value?: number; target?: number };
  realNm: number;
  targetNm: number;
}

export class TorqueEngine {
  readonly trade = 'torque' as const;
  pulls: Pull[] = [];
  pass = 0;
  private doneInPass = new Set<number>();
  private cur: (Pull & { hist: { t: number; tq: number }[]; turn0: number; lastLow: number; falling: boolean; reached: number | null }) | null = null;
  private lastT = 0;
  private lastM: TorqueMeasure | null = null;
  private promptKey = 'seat';
  finished = false;
  private cmdQueue: Command[] = [];

  constructor(public cfg: TorqueConfig) {}

  /** click target for the current pass (0 = no click during the angle pass) */
  clickTarget(): number {
    return this.isAnglePass() ? 0 : this.passTarget();
  }
  commands(): Command[] {
    const q = this.cmdQueue;
    this.cmdQueue = [];
    return q;
  }

  get passes() {
    return this.cfg.passFractions.length + (this.cfg.angleDeg > 0 ? 1 : 0);
  }
  private isAnglePass() {
    return this.cfg.angleDeg > 0 && this.pass === this.cfg.passFractions.length;
  }
  passTarget(): number {
    return this.isAnglePass() ? this.cfg.angleDeg : this.cfg.targetNm * this.cfg.passFractions[Math.min(this.pass, this.cfg.passFractions.length - 1)];
  }
  expected(): number {
    return this.cfg.sequence.find((b) => !this.doneInPass.has(b)) ?? 0;
  }

  push(m: TorqueMeasure) {
    this.lastM = m;
    this.lastT = m.t;
    if (this.finished) return;
    const angle = this.isAnglePass();
    const tgt = this.passTarget();
    const tqTarget = angle ? this.cfg.targetNm : tgt;
    const startTh = 0.15 * tqTarget;
    const endTh = 0.08 * tqTarget;
    if (!this.cur) {
      if (m.bolt > 0 && m.torque > startTh) {
        const exp = this.expected();
        this.cur = {
          bolt: m.bolt,
          pass: this.pass,
          kind: angle ? 'angle' : 'torque',
          target: tgt,
          tStart: m.t,
          tEnd: m.t,
          peak: m.torque,
          angle: 0,
          clicked: false,
          approachRate: 0,
          jerks: 0,
          expectedBolt: exp,
          outOfOrder: m.bolt !== exp && !this.doneInPass.has(m.bolt),
          repeat: this.doneInPass.has(m.bolt),
          hist: [{ t: m.t, tq: m.torque }],
          turn0: m.turn,
          lastLow: m.torque,
          falling: false,
          reached: null,
        };
      }
    } else {
      const c = this.cur;
      c.hist.push({ t: m.t, tq: m.torque });
      c.peak = Math.max(c.peak, m.torque);
      c.angle = m.turn - c.turn0;
      if (m.clicked) c.clicked = true;
      // jerks: a drop of > 8 % of target then a rise again, before reaching 90 % of target
      if (c.reached === null) {
        if (m.torque < c.peak - 0.08 * tqTarget && !c.falling) c.falling = true;
        if (c.falling && m.torque > c.peak - 0.02 * tqTarget) {
          c.jerks++;
          c.falling = false;
        }
      }
      if (c.reached === null && m.torque >= 0.9 * tqTarget) c.reached = m.t;
      const released = m.torque < endTh || (m.bolt !== c.bolt && m.bolt !== 0);
      if (released) this.closePull(m.t);
    }
    this.updatePrompt(m);
  }

  private closePull(t: number) {
    const c = this.cur!;
    this.cur = null;
    c.tEnd = t;
    // approach rate in the last 20 % before the target (fraction of target per second)
    const tq = c.kind === 'angle' ? this.cfg.targetNm : c.target;
    const lo = 0.8 * tq,
      hi = 1.0 * tq;
    const a = c.hist.find((h) => h.tq >= lo);
    const b = c.hist.find((h) => h.tq >= hi) ?? c.hist[c.hist.length - 1];
    c.approachRate = a && b && b.t > a.t ? (b.tq - a.tq) / tq / ((b.t - a.t) / 1000) : a && b && b.tq >= hi ? 5 : 0;
    // ignore taps that never got near the target (repositioning the spanner)
    if (c.peak < 0.4 * tq && c.kind === 'torque') return;
    const { hist: _h, turn0: _t, lastLow: _l, falling: _f, reached: _r, ...pull } = c;
    this.pulls.push(pull);
    this.doneInPass.add(c.bolt);
    if (this.cfg.sequence.every((b) => this.doneInPass.has(b))) {
      this.pass++;
      this.doneInPass.clear();
      if (this.pass >= this.passes) this.finished = true;
      // next pass: new click target on the core (Q), and zero the turn angle (M) for angle work
      else this.cmdQueue.push({ c: 'Q', nm: this.clickTarget() }, { c: 'M' });
    }
  }

  private updatePrompt(m: TorqueMeasure) {
    let k: string;
    const exp = this.expected();
    if (this.finished) k = 'jobDone';
    else if (this.cur) {
      const tq = this.isAnglePass() ? this.cfg.targetNm : this.passTarget();
      if (this.cur.outOfOrder) k = 'wrongBolt';
      else if (this.isAnglePass()) k = this.cur.angle >= this.cfg.angleDeg ? 'stopAngle' : 'turnAngle';
      else if (m.clicked || m.torque >= tq) k = 'stopClick';
      else k = 'pullSmooth';
    } else if (m.bolt && m.bolt !== exp) k = 'wrongBolt';
    else if (m.bolt === exp) k = 'pull';
    else k = 'seat';
    this.promptKey = k;
  }

  done() {
    return this.finished;
  }

  live(): TorqueLive {
    const m = this.lastM;
    const tgt = this.passTarget();
    const angle = this.isAnglePass();
    const tqT = angle ? this.cfg.targetNm : tgt;
    const tol = this.cfg.tolerancePct / 100;
    return {
      t: this.lastT,
      pass: this.pass,
      passes: this.passes,
      kind: angle ? 'angle' : 'torque',
      expectedBolt: this.expected(),
      bolt: m?.bolt ?? 0,
      torque: m?.torque ?? 0,
      turnInPull: this.cur ? this.cur.angle : 0,
      target: tgt,
      band: angle ? { lo: tgt - this.cfg.angleTolDeg, hi: tgt + this.cfg.angleTolDeg } : { lo: tqT * (1 - tol), hi: tqT * (1 + tol) },
      done: [...this.doneInPass],
      clicked: m?.clicked ?? false,
      prompt: this.promptKey,
      lastPull: this.pulls[this.pulls.length - 1] ?? null,
      finished: this.finished,
    };
  }

  finish(): TorqueResult {
    if (this.cur) this.closePull(this.lastT);
    const c = this.cfg;
    const tol = c.tolerancePct / 100;
    const issues: TorqueResult['issues'] = [];
    const acc: number[] = [];
    const smooth: number[] = [];
    const ang: number[] = [];
    let wrong = 0;
    for (const p of this.pulls) {
      if (p.outOfOrder) {
        wrong++;
        issues.push({ kind: 'wrongOrder', bolt: p.bolt, pass: p.pass, value: p.bolt, target: p.expectedBolt, t: p.tStart });
      }
      if (p.kind === 'torque') {
        const band = { lo: p.target * (1 - tol), hi: p.target * (1 + tol) };
        acc.push(sampleScore(p.peak, band, 2.5));
        if (p.peak > band.hi) issues.push({ kind: 'overTorque', bolt: p.bolt, pass: p.pass, value: p.peak, target: p.target, t: p.tStart });
        if (p.peak < band.lo) issues.push({ kind: 'underTorque', bolt: p.bolt, pass: p.pass, value: p.peak, target: p.target, t: p.tStart });
        let sm = 1;
        if (p.jerks >= 2) {
          sm -= 0.5;
          issues.push({ kind: 'jerky', bolt: p.bolt, pass: p.pass, value: p.jerks, target: 0, t: p.tStart });
        }
        if (p.approachRate > c.maxApproachRate * 1.5) {
          sm -= 0.35;
          issues.push({ kind: 'tooFastFinish', bolt: p.bolt, pass: p.pass, value: p.approachRate, target: c.maxApproachRate, t: p.tStart });
        }
        smooth.push(Math.max(0, sm));
      } else {
        const band = { lo: p.target - c.angleTolDeg, hi: p.target + c.angleTolDeg };
        ang.push(sampleScore(p.angle, band, 3));
        if (p.angle < band.lo) issues.push({ kind: 'angleShort', bolt: p.bolt, pass: p.pass, value: p.angle, target: p.target, t: p.tStart });
        if (p.angle > band.hi) issues.push({ kind: 'angleOver', bolt: p.bolt, pass: p.pass, value: p.angle, target: p.target, t: p.tStart });
      }
    }
    const expectedPulls = c.sequence.length * this.passes;
    const completion = Math.min(1, new Set(this.pulls.map((p) => p.pass + ':' + p.bolt)).size / expectedPulls);
    if (completion < 1) issues.push({ kind: 'incomplete', bolt: 0, pass: this.pass, value: completion, target: 1, t: this.lastT });
    const mean = (a: number[]) => (a.length ? (100 * a.reduce((s, v) => s + v, 0)) / a.length : 0);
    const scores = {
      accuracy: mean(acc),
      sequence: clamp100(100 - 25 * wrong),
      smoothness: mean(smooth),
      angle: c.angleDeg > 0 ? mean(ang) : null,
    };
    const w = { accuracy: 0.45, sequence: 0.25, smoothness: 0.2, angle: 0.1 };
    const sc: Record<string, number> = { accuracy: scores.accuracy, sequence: scores.sequence, smoothness: scores.smoothness };
    if (scores.angle !== null) sc.angle = scores.angle;
    const overall = this.pulls.length ? clamp100(weighted(sc, w) * (0.3 + 0.7 * completion)) : 0;
    const kinds = new Set(issues.map((i) => i.kind));
    const verdicts: string[] = [];
    for (const k of ['overTorque', 'underTorque', 'wrongOrder', 'jerky', 'angleShort', 'angleOver', 'incomplete'] as TorqueIssue[]) if (kinds.has(k)) verdicts.push(k);
    if (kinds.has('tooFastFinish') && !kinds.has('jerky')) verdicts.push('jerky');
    if (!verdicts.length && overall >= 70) verdicts.push('good');
    // top fix: safety first (over-torque stretches studs), then order, then technique
    const order: TorqueIssue[] = ['overTorque', 'wrongOrder', 'underTorque', 'angleOver', 'angleShort', 'jerky', 'tooFastFinish', 'incomplete'];
    const first = order.map((k) => issues.find((i) => i.kind === k)).find(Boolean);
    const topFix = first ? { key: 'tfix.' + first.kind, bolt: first.bolt, value: first.value, target: first.target } : { key: 'tfix.none' };
    return { trade: 'torque', overall, pulls: this.pulls, scores, issues, verdicts, topFix, realNm: c.realNm, targetNm: c.targetNm };
  }
}

/** CoreFrame → TorqueMeasure */
export function torqueMeasure(f: { t: number; torqueNm: number; turnDeg: number; contactA: number; clicked: boolean; housingButton: boolean }): TorqueMeasure {
  return { t: f.t, torque: Math.abs(f.torqueNm), turn: f.turnDeg, bolt: f.contactA <= 5 ? f.contactA : 0, clicked: f.clicked, button: f.housingButton };
}
