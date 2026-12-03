/**
 * CoreFrame → WeldMeasure. Touch-off: with the printed stub resting on the start mark, the learner
 * presses the core button; that zeroes position and records the laser distance at contact
 * (absorbing build tolerances and coupon placement). See docs/calibration.md.
 */
import type { CoreFrame } from '../../protocol/assembler';
import { tiltFromQuat, upInBody, workAngle, type JointKind, type WebSide } from '../../math/angles';
import { defaultTouchOff, laserTiltTerm, physicalGap, type TouchOff } from './arc';
import { DEFAULT_FLOW_CAL, FlowOdometer, type FlowCalibration } from './travel';
import type { WeldMeasure } from './config';

/**
 * Alpha-beta tracker for the laser distance. The VL53L1X's 1σ noise (≈ 1–2 mm at 100–400 mm,
 * emulator assumption: 0.8 mm + 0.3 % of range; to confirm on hardware) is larger than the
 * ±0.8 mm arc-length band, so raw readings would flicker through "touching" and "arc out".
 * α = 0.3, β = 0.03 cuts the noise to ≈ 40 % while following feed-down at welding rates without lag.
 */
export class DistanceTracker {
  x = NaN;
  v = 0;
  private t = 0;
  constructor(
    private a = 0.3,
    private b = 0.03,
    private jumpMm = 25,
  ) {}
  push(t: number, z: number): number {
    if (Number.isNaN(this.x) || t - this.t > 300) {
      this.x = z;
      this.v = 0;
      this.t = t;
      return z;
    }
    const dt = Math.max(0.005, (t - this.t) / 1000);
    this.t = t;
    const pred = this.x + this.v * dt;
    const r = z - pred;
    if (Math.abs(r) > this.jumpMm) {
      // a different surface (or a knock): restart the tracker
      this.x = z;
      this.v = 0;
      return z;
    }
    this.x = pred + this.a * r;
    this.v += (this.b * r) / dt;
    return this.x;
  }
}

export class WeldInterpreter {
  dist = new DistanceTracker();
  odo: FlowOdometer;
  touch: TouchOff;
  touched = false;
  private lastButton = false;
  private lastDist: { mm: number; t: number } | null = null;
  /** raw laser readings and attitude of the last 300 ms, for the touch-off average */
  private recent: { t: number; mm: number; up: [number, number, number] }[] = [];

  constructor(
    private joint: JointKind,
    private webSide: WebSide,
    flowCal: FlowCalibration = DEFAULT_FLOW_CAL,
  ) {
    this.odo = new FlowOdometer({ ...flowCal });
    this.touch = defaultTouchOff(joint);
  }

  push(f: CoreFrame): WeldMeasure {
    // B packet angles when present (firmware upB); otherwise from the quaternion
    const tilt = f.hasB ? { travelDeg: f.travelDeg, sideDeg: f.sideDeg } : tiltFromQuat(f.quat);
    const up = upInBody(f.quat);
    const dF = f.distValid ? this.dist.push(f.t, f.distMm) : NaN;
    if (f.distValid) {
      this.lastDist = { mm: dF, t: f.t };
      this.recent.push({ t: f.t, mm: f.distMm, up });
    }
    while (this.recent.length && f.t - this.recent[0].t > 300) this.recent.shift();
    const flowOk = this.odo.push(f.t, f.quat, f.flowX, f.flowY, f.distMm, f.distValid && f.flowValid);
    let touchOff = false;
    if (f.coreButton && !this.lastButton && this.lastDist && f.t - this.lastDist.t < 200 && this.lastDist.mm < 120) {
      // only a touch-off if the stub is near the work (laser < 120 mm)
      // the stub is resting on the mark: average the raw readings of the last 300 ms rather than
      // trusting one moment (the laser's noise is larger than the arc-length band; DECISIONS D32)
      const ref = this.touchAverage() ?? { mm: this.lastDist.mm, up };
      this.touch = { distMm: ref.mm, tiltTerm: laserTiltTerm(ref.up) };
      this.touched = true;
      this.odo.reset();
      touchOff = true;
    }
    this.lastButton = f.coreButton;
    const gapPhys = f.distValid ? physicalGap(dF, up, this.touch) : null;
    return {
      t: f.t,
      travelDeg: tilt.travelDeg,
      sideDeg: tilt.sideDeg,
      work: workAngle(tilt.sideDeg, this.joint, this.webSide),
      gapPhys,
      speed: this.odo.speed,
      pos: this.odo.pos,
      // across the joint the work surface is tilted by the side angle relative to the core's floor
      // plane: part of a sideways move runs along the rod (seen only by the laser)
      lat: this.odo.lat / Math.max(0.5, Math.cos((tilt.sideDeg * Math.PI) / 180)),
      latRes: this.odo.res / Math.max(0.5, Math.cos((tilt.sideDeg * Math.PI) / 180)),
      flowOk,
      button: f.coreButton,
      touchOff: touchOff || undefined,
      q: f.quat,
    };
  }

  /** Mean of the recent raw readings that agree with their median (the tool is still). */
  private touchAverage(): { mm: number; up: [number, number, number] } | null {
    if (this.recent.length < 5) return null;
    const sorted = this.recent.map((r) => r.mm).sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    const still = this.recent.filter((r) => Math.abs(r.mm - med) < 4);
    if (still.length < 5) return null;
    const mm = still.reduce((a, r) => a + r.mm, 0) / still.length;
    const u = still.reduce<[number, number, number]>((a, r) => [a[0] + r.up[0], a[1] + r.up[1], a[2] + r.up[2]], [0, 0, 0]);
    const n = Math.hypot(u[0], u[1], u[2]);
    return { mm, up: [u[0] / n, u[1] / n, u[2] / n] };
  }
}
