import { DEG, qaxis, qmul, qnorm, type Q, type V3 } from './quat';

/**
 * World "up" expressed in the core's body frame: third row of the rotation matrix of q.
 * Same formula as the firmware's madgwick(): upB = [2(q1q3 − q0q2), 2(q0q1 + q2q3), q0² − q1² − q2² + q3²].
 */
export function upInBody(q: Q): V3 {
  const [q0, q1, q2, q3] = q;
  return [2 * (q1 * q3 - q0 * q2), 2 * (q0 * q1 + q2 * q3), q0 * q0 - q1 * q1 - q2 * q2 + q3 * q3];
}

export interface ToolTilt {
  /** firmware "travel": + = top of the tool leans back toward the tail (drag when travelling tail-first) */
  travelDeg: number;
  /**
   * firmware "side" = atan2(upB.y, upB.z). Positive means world-up has a +Y (left) body component,
   * i.e. the core's LEFT side is raised and the top leans RIGHT. The firmware comment says
   * "+ = top of tool leans to the left"; the arithmetic says the opposite (DECISIONS D11).
   */
  sideDeg: number;
}

/** Same as packet B's travel/side fields (before ×10 truncation). Range (−180, 180]. */
export function tiltFromQuat(q: Q): ToolTilt {
  const u = upInBody(q);
  return { travelDeg: Math.atan2(u[0], u[2]) / DEG, sideDeg: Math.atan2(u[1], u[2]) / DEG };
}

export type JointKind = 'fillet' | 'plate';
export type WebSide = 'left' | 'right';

/**
 * Work angle measured from the base plate in the plane across the weld (90° = electrode square
 * to the plate). For a T-fillet the top of the electrode must lean away from the web: with the
 * web on the core's left (+Y), that is leaning right, which is a POSITIVE side angle
 * (see ToolTilt.sideDeg), so work = 90 − side.
 * For bead on plate, any sideways lean reduces the work angle: work = 90 − |side|.
 */
export function workAngle(sideDeg: number, joint: JointKind, webSide: WebSide = 'left'): number {
  if (joint === 'plate') return 90 - Math.abs(sideDeg);
  return webSide === 'left' ? 90 - sideDeg : 90 + sideDeg;
}

/** Inverse of workAngle for a given joint: the side angle that gives `work`. */
export function sideForWork(work: number, joint: JointKind, webSide: WebSide = 'left', plateSign = 1): number {
  if (joint === 'plate') return plateSign * (90 - work);
  return webSide === 'left' ? 90 - work : work - 90;
}

/**
 * Orientation (body → world) whose firmware travel/side angles are the given ones, with the core's
 * nose pointing along world heading `yawDeg` before tilting. Valid for |travel|, |side| < 90°.
 */
export function quatFromTilt(travelDeg: number, sideDeg: number, yawDeg = 0): Q {
  const u: V3 = [Math.tan(travelDeg * DEG), Math.tan(sideDeg * DEG), 1];
  const n = Math.hypot(u[0], u[1], u[2]);
  const ub: V3 = [u[0] / n, u[1] / n, u[2] / n];
  // minimal rotation taking body vector ub onto world z
  const axis: V3 = [ub[1], -ub[0], 0]; // ub × z
  // atan2 keeps precision for tiny tilts, where acos(≈1) rounds to 0
  const ang = Math.atan2(Math.hypot(ub[0], ub[1]), ub[2]);
  const qmin = qaxis(axis, ang);
  return qnorm(qmul(qaxis([0, 0, 1], yawDeg * DEG), qmin));
}

/** Heading (deg) of the body X axis projected on the world horizontal plane. */
export function headingDeg(q: Q): number {
  const [w, x, y, z] = q;
  const fx = 1 - 2 * (y * y + z * z);
  const fy = 2 * (x * y + w * z);
  return Math.atan2(fy, fx) / DEG;
}

/** Wrap to (−180, 180]. */
export function wrap180(a: number): number {
  let r = ((a + 180) % 360 + 360) % 360 - 180;
  if (r === -180) r = 180;
  return r;
}
