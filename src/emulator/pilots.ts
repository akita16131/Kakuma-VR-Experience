/**
 * Pilots: what a (simulated) learner does with the tool. Scripted skill profiles drive demos and
 * golden-session tests; every pilot only produces physical motion and button presses, never
 * sensor values, so all measurement goes through the sensor models and the firmware port.
 */
import { Housing } from '../protocol/packets';
import { quatFromTilt, sideForWork } from '../math/angles';
import { qaxis, qmul, qrot, vadd, vscale, type Q, type V3 } from '../math/quat';
import { PHYS_STUB_BELOW_JAW, PHYS_TIP_Z, TORQUE_ARM_M } from '../domain/geometry';
import { breakLength, burnRateMmS, effectiveCurrent, rodStartProtrusion, type MachineSetup } from '../domain/welding/arc';
import type { WeldingStandards } from '../domain/welding/standards';
import { Rng, SmoothNoise } from './rng';
import { boltPosition } from './station';
import type { PhysicalState, Pilot, PilotFeedback } from './types';
import type { StationKind } from './station';

const base = (housing: Housing): PhysicalState => ({
  housing,
  p: [0, 0, 300],
  q: [1, 0, 0, 0],
  coreButton: false,
  housingButton: false,
  forceN: 0,
  bolt: 0,
  probeA: 0,
  probeB: 0,
});

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// ==================================================================== idle ===
/** Core resting on the bench (or held), with an optional housing schedule for hot-swap demos. */
export class IdlePilot implements Pilot {
  readonly station: StationKind;
  constructor(
    private schedule: { atMs: number; housing: Housing }[] = [{ atMs: 0, housing: Housing.Weld }],
    station: StationKind = 'tcoupon',
    private held = false,
    seed = 3,
  ) {
    this.station = station;
    this.n = [0, 1, 2].map((i) => new SmoothNoise(new Rng(seed + i), [0.21, 0.37, 0.9, 1.7]));
  }
  private n: SmoothNoise[];
  housingAt(t: number) {
    let h = Housing.None;
    for (const s of this.schedule) if (t >= s.atMs) h = s.housing;
    return h;
  }
  state(t: number): PhysicalState {
    const s = base(this.housingAt(t));
    const ts = t / 1000;
    if (this.held) {
      s.p = [100 + 10 * this.n[0].at(ts), 20 + 10 * this.n[1].at(ts), 250 + 8 * this.n[2].at(ts)];
      s.q = quatFromTilt(6 * this.n[1].at(ts * 0.7), 8 * this.n[0].at(ts * 0.6), 180 + 10 * this.n[2].at(ts * 0.3));
    } else {
      s.p = [100, 60, 51 + 4]; // lying on the coupon base, on its floor
      s.q = quatFromTilt(0, 0, 180);
    }
    return s;
  }
}

// ================================================================= welding ===
export interface WeldProfile {
  joint: 'fillet' | 'plate';
  setup: MachineSetup;
  std: WeldingStandards;
  startX: number;
  endX: number;
  speed: number; // mm/s
  speedWanderMm: number; // position wander (mm) → speed variation
  arcLen: number; // virtual arc length held (mm)
  arcWander: number; // mm
  /** fraction of burn-off the learner fails to compensate (0 = perfect feed) */
  feedError: number;
  work: number; // deg from the base
  travel: number; // deg, + = drag
  angleWander: number; // deg
  latWander: number; // mm
  weaveAmp: number; // mm
  weaveHz: number;
  /** lateral offset of the strike point (mm); > 6 mm strikes outside the joint */
  strikeLat: number;
  /** intentional arc breaks: lift the rod at these x positions */
  breaks: { atX: number; durS: number }[];
  rodStart?: number;
  seed: number;
}

export function weldProfile(std: WeldingStandards, setup: MachineSetup, over: Partial<WeldProfile> = {}): WeldProfile {
  const d = parseFloat(setup.diameter);
  return {
    joint: 'fillet',
    setup,
    std,
    startX: 50,
    endX: 190,
    speed: 3.6,
    speedWanderMm: 1.2,
    arcLen: d,
    arcWander: 0.25,
    feedError: 0,
    work: 45,
    travel: 10,
    angleWander: 1.2,
    latWander: 0.4,
    weaveAmp: 0,
    weaveHz: 1.2,
    strikeLat: 0,
    breaks: [],
    seed: 11,
    ...over,
  };
}

/** Phase times (s) of the scripted weld. */
const T_TOUCH = 0.8,
  T_BTN0 = 1.0,
  T_BTN1 = 1.3,
  T_LIFT = 1.8,
  T_HOVER = 3.4,
  T_STRIKE = 3.8,
  T_TRAVEL = 4.3;

export class WeldPilot implements Pilot {
  readonly station: StationKind;
  readonly durationMs: number;
  private n: SmoothNoise[];
  private rodTable: Float64Array; // rod protrusion at 10 ms steps
  private gapTable: Float64Array; // planned virtual gap at 10 ms steps
  private tEnd: number; // s, end of travel
  private rod0: number;

  constructor(public prof: WeldProfile) {
    this.station = prof.joint === 'fillet' ? 'tcoupon' : 'plate';
    const rng = new Rng(prof.seed);
    this.n = Array.from({ length: 9 }, () => new SmoothNoise(rng, [0.13, 0.31, 0.57, 1.1, 2.3]));
    this.rod0 = prof.rodStart ?? rodStartProtrusion(prof.std, prof.setup);
    this.tEnd = T_TRAVEL + (prof.endX - prof.startX) / prof.speed;
    this.durationMs = (this.tEnd + 2.5) * 1000;
    // integrate the learner's belief of the rod length (burns only while the arc is lit)
    const steps = Math.ceil(this.durationMs / 10) + 400;
    this.rodTable = new Float64Array(steps);
    this.gapTable = new Float64Array(steps);
    let rod = this.rod0;
    let touched = false;
    let lit = false;
    const brk = breakLength(prof.std, prof.setup);
    for (let i = 0; i < steps; i++) {
      const ts = i / 100;
      const g = this.plannedGap(ts);
      this.gapTable[i] = g;
      // a scratch or tap start: the arc forms as the rod lifts off the work after touching it
      if (!lit && ts >= T_STRIKE && g <= 0.05) touched = true;
      if (!lit && touched && g > 0.3) {
        lit = true;
        touched = false;
      }
      if (lit && g > brk) lit = false;
      if (lit && ts > T_STRIKE && ts < this.tEnd) {
        const la = Math.max(0, g);
        rod -= burnRateMmS(prof.std, prof.setup, effectiveCurrent(prof.setup, la)) * 0.01;
      }
      this.rodTable[i] = rod;
    }
  }

  /** planned virtual-tip gap (before rod/feed errors), s → mm */
  private plannedGap(ts: number): number {
    const p = this.prof;
    if (ts < T_HOVER) return 15;
    if (ts < T_STRIKE) return 15 - 15.4 * smooth((ts - T_HOVER) / (T_STRIKE - T_HOVER - 0.15)); // tap down to touch
    if (ts < T_TRAVEL) return -0.3 + (p.arcLen + 0.3) * smooth((ts - T_STRIKE - 0.12) / 0.3);
    if (ts > this.tEnd) return p.arcLen + 60 * smooth((ts - this.tEnd) / 0.6);
    let g = p.arcLen + p.arcWander * this.n[0].at(ts);
    for (const b of p.breaks) {
      const tb = T_TRAVEL + (b.atX - p.startX) / p.speed;
      if (ts >= tb && ts < tb + b.durS) {
        const u = (ts - tb) / b.durS;
        g += 14 * Math.sin(Math.PI * Math.min(1, u * 1.6)) * (u < 0.62 ? 1 : 0);
        // after the lift, tap back down to re-strike
        if (u >= 0.62) g = -0.3 + (p.arcLen + 0.3) * smooth((u - 0.8) / 0.2);
      }
    }
    return g;
  }

  private xAt(ts: number): number {
    const p = this.prof;
    if (ts < T_TRAVEL) return p.startX;
    const tt = Math.min(ts, this.tEnd) - T_TRAVEL;
    return p.startX + p.speed * tt + p.speedWanderMm * (this.n[1].at(ts) - this.n[1].at(T_TRAVEL)) * smooth(tt / 1.5);
  }

  private lookup(tab: Float64Array, ts: number) {
    const i = Math.max(0, Math.min(tab.length - 2, ts * 100));
    const i0 = Math.floor(i);
    return tab[i0] + (tab[i0 + 1] - tab[i0]) * (i - i0);
  }

  state(tMs: number): PhysicalState {
    const p = this.prof;
    const ts = tMs / 1000;
    const s = base(Housing.Weld);
    const aw = p.angleWander;
    // touch-off posture, then a smooth change to the welding posture while lifting
    const u = smooth((ts - T_LIFT) / (T_HOVER - T_LIFT));
    const touchWork = p.joint === 'fillet' ? 45 : 85;
    const work = touchWork + (p.work - touchWork) * u + aw * this.n[2].at(ts);
    const travel = 8 + (p.travel - 8) * u + aw * this.n[3].at(ts);
    const side = sideForWork(work, p.joint, 'left', 1);
    const q = qmul(quatFromTilt(travel, side, 180), qaxis([0, 0, 1], (0.4 * this.n[4].at(ts) * Math.PI) / 180));
    const d = qrot(q, [0, 0, -1]); // electrode direction, toward the work
    const x = this.xAt(ts);
    const travelling = ts >= T_TRAVEL && ts <= this.tEnd;
    let lat = p.latWander * this.n[5].at(ts) + (travelling ? p.weaveAmp * Math.sin(2 * Math.PI * p.weaveHz * (ts - T_TRAVEL)) : 0);
    // strike offset: touch-off on the joint, then strike to the side and come back to the joint
    if (ts >= T_LIFT && ts < T_TRAVEL) lat += p.strikeLat * smooth((ts - T_LIFT) / 1.0);
    else if (ts >= T_TRAVEL) lat += p.strikeLat * (1 - smooth((ts - T_TRAVEL) / 1.0));
    const P: V3 = [x, p.joint === 'plate' ? 24 + lat : lat * 0.7, 0];
    let physGap: number;
    if (ts < T_TOUCH) physGap = 25 * (1 - smooth(ts / T_TOUCH));
    else if (ts < T_LIFT) physGap = 0; // touch-off
    else {
      const rod = this.lookup(this.rodTable, ts);
      // feed error: the learner only compensates part of the burn-off
      const missed = (this.rod0 - rod) * p.feedError;
      const g = this.lookup(this.gapTable, ts) + missed;
      const target = g + (rod - PHYS_STUB_BELOW_JAW);
      if (ts < T_HOVER) physGap = target * smooth((ts - T_LIFT) / 1.1);
      else physGap = target;
    }
    const tremor: V3 = [0.25 * this.n[6].at(ts * 3), 0.25 * this.n[7].at(ts * 3), 0.2 * this.n[8].at(ts * 3)];
    // body origin: stub tip sits physGap back along the axis from P; origin is 51 mm above the stub tip
    const stubTip = vadd(P, vscale(d, -physGap));
    s.p = vadd(vadd(stubTip, vscale(d, PHYS_TIP_Z)), tremor);
    s.q = q;
    s.coreButton = ts >= T_BTN0 && ts < T_BTN1;
    return s;
  }

  /** for tests: when the travel phase starts/ends */
  get phases() {
    return { touch: T_TOUCH, button: T_BTN0, strike: T_STRIKE, travel: T_TRAVEL, end: this.tEnd };
  }
}

// ================================================================== torque ===
export interface TorqueProfile {
  sequence: number[]; // bolt order the learner uses
  passes: number[]; // trainer N·m target per pass
  /** extra angle pass (deg) after the torque passes */
  angleDeg?: number;
  style: 'smooth' | 'jerky';
  /** keep pulling after the click to this multiple of target */
  overshoot?: number;
  /** stop early at this fraction of target (under-torque) */
  stopEarly?: number;
  reactionS: number;
  rateNmS: number;
  /** pull rate after 80 % of target, as a fraction of rateNmS (slow, steady finish) */
  finalFactor: number;
  seed: number;
}

export function torqueProfile(over: Partial<TorqueProfile> = {}): TorqueProfile {
  return { sequence: [1, 3, 5, 2, 4], passes: [12, 24], style: 'smooth', reactionS: 0.18, rateNmS: 9, finalFactor: 0.2, seed: 5, ...over };
}

interface Pull {
  bolt: number;
  target: number; // N·m (0 for angle pulls)
  angle: number; // deg for angle pulls
  tSeat: number; // s
  tStart: number; // s, force begins
  releaseAt: number | null;
  peak: number;
  angleStart: number | null;
  done: boolean;
}

export class TorquePilot implements Pilot {
  readonly station: StationKind = 'hub';
  durationMs: number;
  private pulls: Pull[] = [];
  private i = 0;
  private nutAngle = new Map<number, number>(); // deg turned per bolt (at nutT)
  private nutT = 0;
  private nutBolt = 0;
  private rng: Rng;
  private n: SmoothNoise;
  private finalTarget: number;

  constructor(public prof: TorqueProfile) {
    this.rng = new Rng(prof.seed);
    this.n = new SmoothNoise(this.rng, [0.7, 1.9, 3.1]);
    let t = 1.0;
    for (const target of prof.passes) {
      for (const b of prof.sequence) {
        this.pulls.push({ bolt: b, target, angle: 0, tSeat: t, tStart: t + 0.7, releaseAt: null, peak: 0, angleStart: null, done: false });
        t += 4.5; // provisional; real timing follows the release
      }
    }
    if (prof.angleDeg) for (const b of prof.sequence) this.pulls.push({ bolt: b, target: 0, angle: prof.angleDeg, tSeat: t, tStart: t + 0.7, releaseAt: null, peak: 0, angleStart: null, done: false });
    this.finalTarget = prof.passes[prof.passes.length - 1];
    // generous until the last pull ends (then set exactly)
    this.durationMs = (this.pulls.length * 9 + 5) * 1000;
  }

  private torqueAt(p: Pull, ts: number): number {
    if (ts < p.tStart) return 0;
    const pr = this.prof;
    const u = ts - p.tStart;
    if (p.angle > 0) {
      // angle pull: torque rises to above the final value and holds while the nut turns
      return Math.min(1, u / 0.8) * this.finalTarget * 1.15 * (1 - (p.releaseAt !== null ? smooth((ts - p.releaseAt) / 0.3) : 0));
    }
    const goal = (pr.overshoot ?? 1.1) * p.target;
    // ramp: full rate up to 80 % of target, then slow down (good practice: finish the pull slowly)
    const r = pr.rateNmS;
    const knee = 0.8 * p.target;
    let tau = u * r <= knee ? u * r : knee + (u - knee / r) * r * pr.finalFactor;
    tau = Math.min(goal, tau);
    if (pr.stopEarly) tau = Math.min(tau, pr.stopEarly * p.target);
    if (pr.style === 'jerky') tau *= 1 + 0.22 * Math.max(0, Math.sin(2 * Math.PI * 1.6 * u)) * Math.sign(this.n.at(u) + 1.2);
    if (p.releaseAt !== null && ts >= p.releaseAt) tau *= 1 - smooth((ts - p.releaseAt) / 0.3);
    return Math.max(0, tau + 0.05 * this.n.at(ts * 2));
  }

  private pendingNut: number | null = null;
  private nutDeg(bolt: number) {
    if (this.pendingNut !== null && bolt === this.nutBolt) {
      // commit the angle reached at the previous update before integrating further
      this.nutAngle.set(bolt, this.pendingNut);
      this.pendingNut = null;
    }
    return this.nutAngle.get(bolt) ?? 0;
  }
  /** nut angle at time ts for drawing the wrench pose: continuous between updates */
  private nutAt(bolt: number, ts: number) {
    const base = this.nutAngle.get(bolt) ?? 0;
    if (bolt !== this.nutBolt) return base;
    const target = this.pendingNut ?? base;
    const u = Math.max(0, Math.min(1, (ts - this.nutT) / 0.02));
    return base + (target - base) * u;
  }

  private lastUpd = 0;
  update(fb: PilotFeedback) {
    const ts = fb.tMs / 1000;
    const dt = this.lastUpd ? Math.min(0.1, ts - this.lastUpd) : 0.02;
    this.lastUpd = ts;
    const p = this.pulls[this.i];
    if (!p) return;
    const before = this.nutDeg(p.bolt);
    const tau = this.torqueAt(p, ts);
    if (ts >= p.tStart) {
      if (p.angle > 0) {
        // angle pull: the nut turns (60 deg/s) once the torque exceeds the final torque
        if (p.angleStart === null) p.angleStart = this.nutDeg(p.bolt);
        if (tau > this.finalTarget && p.releaseAt === null) this.nutAngle.set(p.bolt, this.nutDeg(p.bolt) + 60 * dt);
        if (p.releaseAt === null && this.nutDeg(p.bolt) - p.angleStart >= p.angle) p.releaseAt = ts;
      } else if (tau > p.peak) {
        // the nut turns only while the applied torque exceeds what it has already seen
        this.nutAngle.set(p.bolt, this.nutDeg(p.bolt) + ((tau - p.peak) / this.finalTarget) * 40);
        p.peak = tau;
      }
    }
    if (p.releaseAt === null && p.angle === 0) {
      const pr = this.prof;
      const clickedFelt = fb.haptic && ts > p.tStart + 0.2;
      if (pr.overshoot && tau >= pr.overshoot * p.target * 0.999) p.releaseAt = ts + pr.reactionS;
      else if (!pr.overshoot && clickedFelt) p.releaseAt = ts + pr.reactionS;
      else if (pr.stopEarly && tau >= pr.stopEarly * p.target * 0.99) p.releaseAt = ts + 0.4;
      else if (ts > p.tStart + 12) p.releaseAt = ts; // give up
    }
    // the nut angle is continuous in time: state() extrapolates at the rate seen over this update
    const after = this.nutDeg(p.bolt);
    this.nutAngle.set(p.bolt, before);
    this.nutBolt = p.bolt;
    this.nutT = ts;
    this.nutAngle.set(p.bolt, before);
    this.pendingNut = after;
    if (p.releaseAt !== null && ts > p.releaseAt + 0.6) {
      p.done = true;
      this.i++;
      const nx = this.pulls[this.i];
      if (nx) {
        nx.tSeat = ts + 0.9;
        nx.tStart = nx.tSeat + 0.7;
      } else this.durationMs = (ts + 1.5) * 1000;
    }
  }

  state(tMs: number): PhysicalState {
    const ts = tMs / 1000;
    const s = base(Housing.Torque);
    const p = this.pulls[Math.min(this.i, this.pulls.length - 1)];
    const seated = p && !p.done && ts >= p.tSeat;
    const bolt = seated ? p.bolt : 0;
    const tau = seated ? this.torqueAt(p, ts) : 0;
    s.forceN = tau / TORQUE_ARM_M;
    s.bolt = bolt;
    // wrench pose: spanner ring on the bolt, handle outward; clockwise tightening = yaw decreases
    const bp = bolt ? boltPosition(bolt) : [0, 0, 21];
    const nut = bolt ? this.nutAt(bolt, ts) : 0;
    const yaw0 = 200; // handle direction when seated
    const yaw = yaw0 - (nut % 360);
    const q: Q = quatFromTilt(0.6 * this.n.at(ts * 0.5), 0.6 * this.n.at(ts * 0.4 + 3), yaw + 180);
    const handle: V3 = [Math.cos((yaw * Math.PI) / 180) * 120, Math.sin((yaw * Math.PI) / 180) * 120, 60];
    s.p = bolt ? vadd(bp as V3, handle) : [200, 0, 80];
    s.q = q;
    return s;
  }
}

// ================================================================== tester ===
export interface TesterStep {
  a: number;
  b: number;
  press: boolean;
  holdS: number;
}

export class TesterPilot implements Pilot {
  readonly station: StationKind = 'desk';
  readonly durationMs: number;
  private times: { t0: number; t1: number; step: TesterStep }[] = [];
  constructor(steps: TesterStep[]) {
    let t = 1.0;
    for (const st of steps) {
      this.times.push({ t0: t, t1: t + st.holdS, step: st });
      t += st.holdS + 0.8;
    }
    this.durationMs = (t + 1) * 1000;
  }
  state(tMs: number): PhysicalState {
    const ts = tMs / 1000;
    const s = base(Housing.Tester);
    s.p = [0, -120, 120];
    s.q = quatFromTilt(-20, 0, 90);
    for (const w of this.times) {
      if (ts >= w.t0 && ts < w.t1) {
        s.probeA = w.step.a;
        s.probeB = w.step.b;
        // press TEST a moment after both probes are on, release before lifting
        s.housingButton = w.step.press && ts >= w.t0 + 0.25 && ts < w.t1 - 0.15;
      }
    }
    return s;
  }
}

/** Build a tester step list from terminal name pairs. */
export function testerSteps(pairs: [number, number][], holdS = 1.4): TesterStep[] {
  return pairs.map(([a, b]) => ({ a, b, press: true, holdS }));
}
