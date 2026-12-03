/**
 * Travel speed and position along the joint from the PMW3901 counts in packet A.
 *
 * The firmware computes its own travel speed (packet B, integer mm/s: too coarse for stick
 * welding, see DECISIONS D3), so the app repeats the firmware's maths on the raw counts:
 *   1. remove the image motion caused by tilting the tool (the firmware uses the gyro; the app
 *      uses the change of the quaternion between ticks, which is the integral of the same gyro),
 *   2. scale counts to mm with k (rad/count) × height above the work,
 *   3. project onto the welding direction learned during calibration, so the sign and mounting
 *      of the sensor do not matter.
 */
import { qdelta, vcross, type Q, type V3 } from '../../math/quat';
import { FLOW_BODY } from '../geometry';
import { upInBody } from '../../math/angles';

export interface FlowCalibration {
  /** rad per count */
  k: number;
  /** unit vector in the core's floor plane (body X, Y) that points along the welding direction */
  axis: [number, number];
  source: 'default' | 'calibrated';
}

/** Firmware default kFlow; default direction = tail-first travel (body −X). */
export const DEFAULT_FLOW_CAL: FlowCalibration = { k: 0.0209, axis: [-1, 0], source: 'default' };

/**
 * Displacement of the electrode tip over one tick, in the core's body frame (mm), from the flow
 * counts of that tick.
 *
 * 1. Tilt compensation, as in the firmware: cx = dx − θy/k, cy = dy + θx/k (θ = rotation over
 *    the tick, from the quaternion change). The signs imply the firmware assumes sensor X along
 *    body X and sensor Y along body −Y; the app uses the same convention.
 * 2. Scale: the image moves by (sensor motion across the ray) / (range along the ray), so
 *    counts × k × slant range = sensor motion in the floor plane. The firmware multiplies by
 *    dist × upB.z (vertical height), which under-reads by cos(tilt) on a tilted tool: −29 % at a
 *    45° fillet work angle (DECISIONS D12). The laser measures the slant range along the same
 *    direction, so the app uses it.
 * 3. Lever arm: the tip is ~range below the sensor, so rocking the angle swings the holder while
 *    the tip stays put (or the reverse). Tip motion = sensor motion + θ × (tip − sensor).
 * 4. Motion along the joint lies in the floor plane tilted by the travel angle: divide by
 *    cos(travel) when projecting onto the travel direction (done by the caller).
 */
export function flowStep(prevQ: Q, q: Q, flowX: number, flowY: number, k: number, distMm: number) {
  const th0 = qdelta(prevQ, q); // body-frame rotation over the tick, rad
  // 5. Drop the rotation about world vertical: with no magnetometer, that component is mostly
  //    uncorrected gyro bias (yaw drift), which would otherwise be "compensated" away as travel.
  const upV = upInBody(q);
  const yawPart = th0[0] * upV[0] + th0[1] * upV[1] + th0[2] * upV[2];
  const th: V3 = [th0[0] - yawPart * upV[0], th0[1] - yawPart * upV[1], th0[2] - yawPart * upV[2]];
  const cx = flowX - th[1] / k;
  const cy = flowY + th[0] / k;
  const r = distMm;
  const sx = cx * k * r;
  const sy = -cy * k * r;
  // tip relative to the flow sensor, body frame
  const rv: V3 = [-FLOW_BODY[0], -FLOW_BODY[1], -r];
  const lever = vcross(th, rv);
  const cosTravel = Math.max(0.5, upV[2] / (Math.hypot(upV[0], upV[2]) || 1));
  return { cx, cy, h: r, cosTravel, bx: sx + lever[0], by: sy + lever[1] };
}

/**
 * Odometry along and across the joint. Speed is the least-squares slope of position over a 3 s
 * sliding window (a whole count arrives only every 1.5–2 s, so the slope of the staircase is a
 * far better estimate than its end points):
 * at stick-welding speeds and 100–400 mm height one flow count is 2–8 mm of travel, so counts
 * arrive only every 0.5–2 s and a per-tick speed (as in the firmware's EMA) is mostly spikes.
 * See DECISIONS D10 and docs/limitations.md.
 */
export class FlowOdometer {
  pos = 0;
  lat = 0;
  speed = 0;
  /** mm of motion per flow count at the current range: below this, sideways motion is unmeasurable */
  res = 0;
  private prevQ: Q | null = null;
  private prevT = 0;
  private hist: { t: number; pos: number }[] = [];
  constructor(
    public cal: FlowCalibration,
    /** speed window, s (least-squares slope of position over this window) */
    private windowS = 3,
  ) {}
  reset() {
    this.pos = 0;
    this.lat = 0;
    this.speed = 0;
    this.hist = [];
  }
  /** returns false if the tick could not be used (flow invalid or too close) */
  push(t: number, q: Q, flowX: number, flowY: number, distMm: number, valid: boolean): boolean {
    const prevQ = this.prevQ ?? q;
    this.prevQ = q;
    this.prevT = t;
    let used = false;
    if (valid && distMm >= 80) {
      const s = flowStep(prevQ, q, flowX, flowY, this.cal.k, distMm);
      this.res = this.cal.k * s.h;
      const [ax, ay] = this.cal.axis;
      this.pos += (s.bx * ax + s.by * ay) / s.cosTravel;
      // lateral: positive toward the core's left (+Y) when travelling along the axis
      this.lat += -s.bx * ay + s.by * ax;
      used = true;
    }
    this.hist.push({ t, pos: this.pos });
    const w = this.windowS * 1000;
    while (this.hist.length > 2 && this.hist[1].t <= t - w) this.hist.shift();
    this.speed = slope(this.hist);
    return used;
  }
  get lastT() {
    return this.prevT;
  }
}

/** least-squares slope (mm/s) of {t ms, pos mm} points */
export function slope(h: { t: number; pos: number }[]): number {
  const n = h.length;
  if (n < 3) return 0;
  const span = (h[n - 1].t - h[0].t) / 1000;
  if (span < 0.3) return 0;
  let st = 0,
    sp = 0;
  for (const p of h) {
    st += p.t;
    sp += p.pos;
  }
  const mt = st / n,
    mp = sp / n;
  let num = 0,
    den = 0;
  for (const p of h) {
    const dt = (p.t - mt) / 1000;
    num += dt * (p.pos - mp);
    den += dt * dt;
  }
  return den > 0 ? num / den : 0;
}

/**
 * Travel-speed calibration over the speckle-sheet ruler ("drag 150 mm along the ruler"). The
 * app sends K, accumulates the same sum the firmware does (|compensated counts| × height), and on
 * stop sends k with the true distance. The app keeps its own k and the drag direction.
 */
export class FlowCalibrator {
  private sumMag = 0;
  private sx = 0;
  private sy = 0;
  private prevQ: Q | null = null;
  ticks = 0;
  push(q: Q, flowX: number, flowY: number, distMm: number, valid: boolean) {
    const prevQ = this.prevQ ?? q;
    this.prevQ = q;
    if (!valid || distMm < 80) return;
    // the tilt compensation needs a k; the firmware default is close enough for a correction term
    const s2 = flowStep(prevQ, q, flowX, flowY, DEFAULT_FLOW_CAL.k, distMm);
    // sums in "k = 1" units: bx/k etc., so that k = trueMm / sumMag as in the firmware
    const k0 = DEFAULT_FLOW_CAL.k;
    const bx = s2.bx / k0 / s2.cosTravel;
    const by = s2.by / k0 / s2.cosTravel;
    this.sumMag += Math.hypot(bx, by);
    this.sx += bx;
    this.sy += by;
    this.ticks++;
  }
  /**
   * True distance dragged (mm). The firmware computes kFlow = mm / Σ|c|·h. At drag speeds the
   * sensor produces a whole count only every few ticks, so each tick's vector is mostly
   * zero-mean compensation jitter and Σ|c| over-counts (the firmware's own kFlow comes out low;
   * DECISIONS D13). The drag is a straight line along the ruler, so the app uses |Σc| instead,
   * in which the jitter cancels. Same guards as the firmware (sum > 1, mm > 10).
   */
  finish(trueMm: number): FlowCalibration | null {
    const n = Math.hypot(this.sx, this.sy);
    if (n <= 1 || trueMm <= 10) return null;
    return { k: trueMm / n, axis: [this.sx / n, this.sy / n], source: 'calibrated' };
  }
  straightness(): number {
    return this.sumMag > 0 ? Math.hypot(this.sx, this.sy) / this.sumMag : 0;
  }
}
