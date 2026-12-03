/**
 * Arc length, electrode burn-off and the electrical model of the virtual stick electrode.
 * Pure functions; every constant comes from src/data/standards/welding.json.
 */
import { PHYS_STUB_BELOW_JAW, LASER_BODY } from '../geometry';
import type { V3 } from '../../math/quat';
import type { Diameter, ElectrodeType, Polarity, WeldingStandards } from './standards';

export interface MachineSetup {
  electrode: ElectrodeType;
  diameter: Diameter;
  currentA: number;
  polarity: Polarity;
  /** low-hydrogen rods kept in a rod oven (true) or left in the open (false) */
  dryStorage: boolean;
}

export const diaMm = (d: Diameter) => parseFloat(d);

export function sizeData(std: WeldingStandards, s: Pick<MachineSetup, 'electrode' | 'diameter'>) {
  return std.electrodes[s.electrode].sizes[s.diameter];
}

/** Rod protrusion below the jaw for a new electrode, mm. */
export function rodStartProtrusion(std: WeldingStandards, s: MachineSetup): number {
  return sizeData(std, s).lengthMm.value - std.model.gripLengthMm.value;
}

/**
 * Shortest usable protrusion: the electrode is finished at the stub length, and on the trainer
 * it must also stay longer than the printed stub (36 mm) or the real stub would hit the work
 * before the virtual tip.
 */
export function rodEndProtrusion(std: WeldingStandards): number {
  const stub = std.model.stubLengthMm.value - std.model.gripLengthMm.value;
  return Math.max(stub, std.model.physicalStubBelowJawMm.value + 4);
}

/**
 * Burn-off rate (mm/s) at a given arc current. Reference: the data-sheet fusion time of one
 * electrode at 90 % of the maximum current, over the length actually consumed
 * (length − stub − grip). Scales linearly with current (melting rate of a coated electrode is
 * close to proportional to current over its working range).
 */
export function burnRateMmS(std: WeldingStandards, s: MachineSetup, currentA: number): number {
  const sz = sizeData(std, s);
  const consumed = sz.lengthMm.value - std.model.stubLengthMm.value - std.model.gripLengthMm.value;
  const iRef = 0.9 * sz.currentA.max;
  const rateRef = consumed / sz.fusionTimeS.value;
  return Math.max(0, (rateRef * currentA) / iRef);
}

/** Weld metal volume deposited per second (mm³/s). */
export function depositRateMm3S(std: WeldingStandards, s: MachineSetup, currentA: number): number {
  const d = diaMm(s.diameter);
  return ((Math.PI * d * d) / 4) * burnRateMmS(std, s, currentA) * std.model.depositPerCoreVolume[s.electrode];
}

/** Arc voltage, anchored to the data-sheet voltage at an arc length of one core diameter. */
export function arcVoltage(std: WeldingStandards, s: MachineSetup, arcLenMm: number): number {
  const v0 = sizeData(std, s).arcVoltageV.value;
  return v0 + std.model.arcVoltageSlopeVPerMm.value * (arcLenMm - diaMm(s.diameter));
}

/**
 * Stick welders are constant-current sources with a drooping characteristic: a longer arc
 * (higher voltage) draws a little less current. 1 % per mm of arc length beyond one diameter.
 */
export function effectiveCurrent(s: MachineSetup, arcLenMm: number): number {
  const d = diaMm(s.diameter);
  return s.currentA * Math.max(0.8, Math.min(1.08, 1 - 0.01 * (arcLenMm - d)));
}

/** Arc length beyond which the arc goes out. */
export function breakLength(std: WeldingStandards, s: MachineSetup): number {
  return std.electrodes[s.electrode].breakFactor.value * diaMm(s.diameter);
}

export function polarityOk(std: WeldingStandards, s: MachineSetup): boolean {
  return std.electrodes[s.electrode].polarity.ok.includes(s.polarity);
}

// ----------------------------------------------------------------- stand-off ---

/** Laser geometry term for a flat work surface: how far along the laser ray the core floor
 *  sits from the electrode-axis foot, given the tilt. 0 when level. */
export function laserTiltTerm(up: V3): number {
  return (LASER_BODY[0] * up[0] + LASER_BODY[1] * up[1]) / Math.max(0.2, up[2]);
}

export interface TouchOff {
  /** laser distance (mm) read with the printed stub tip touching the work */
  distMm: number;
  /** laserTiltTerm at that moment */
  tiltTerm: number;
}

/**
 * Gap between the printed stub tip and the work along the electrode axis, from the laser.
 * Exact for a flat surface (tilt-compensated through the laser's offset from the electrode axis).
 * It also covers the T-fillet: the weld root lies on the base plane, and with the web on the
 * correct side the laser (offset away from the web) lands on that same base plane, so the axial
 * distance from the tip to the base plane through the root is the gap to the root.
 * Touch-off (stub tip on the start mark) removes the build's offset in one reading.
 */
export function physicalGap(distMm: number, up: V3, touch: TouchOff): number {
  return distMm - laserTiltTerm(up) - (touch.distMm - touch.tiltTerm);
}

/** Virtual electrode tip gap = physical stub gap minus how far the virtual rod reaches past the stub. */
export function virtualGap(physGapMm: number, rodProtrusionMm: number, stubBelowJaw = PHYS_STUB_BELOW_JAW): number {
  return physGapMm - (rodProtrusionMm - stubBelowJaw);
}

/** Default touch-off values from the CAD geometry, used until the learner touches off. */
export function defaultTouchOff(joint: 'fillet' | 'plate'): TouchOff {
  // plate, level: laser 51 mm above the plate when the stub touches.
  // fillet at 45°: the laser ray is 14.5 mm to the side of the bisector, so it meets the base
  // 14.5 mm sooner than the corner (tilt term −14.5·tan 45°).
  return joint === 'plate' ? { distMm: 51, tiltTerm: 0 } : { distMm: 51 - 14.5, tiltTerm: -14.5 };
}
