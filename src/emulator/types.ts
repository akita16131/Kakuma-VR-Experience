import type { Housing } from '../protocol/packets';
import type { Q, V3 } from '../math/quat';
import type { StationKind } from './station';

/** What the learner's hands and the bench are doing at one instant (world frame, mm). */
export interface PhysicalState {
  /** housing physically fitted to the core (drives the ID resistor) */
  housing: Housing;
  /** core body origin (electrode axis on the core floor plane) in world mm */
  p: V3;
  /** body → world */
  q: Q;
  coreButton: boolean;
  housingButton: boolean;
  /** torque housing: force at the grip mark, N (positive = tightening) */
  forceN: number;
  /** torque housing: spanner seated on bolt 1..5, 0 = none */
  bolt: number;
  /** tester housing: terminal touched by each probe, 1..8, 0 = none */
  probeA: number;
  probeB: number;
}

/** Feedback a person would feel or see from the core (used by scripted pilots). */
export interface PilotFeedback {
  tMs: number;
  haptic: boolean;
}

export interface Pilot {
  readonly station: StationKind;
  /** sample the physical state; must be a pure function of t between update() calls */
  state(tMs: number): PhysicalState;
  /** called about every 20 ms of simulated time with what the person can feel */
  update?(fb: PilotFeedback): void;
  /** scripted pilots: when the scenario is over */
  readonly durationMs?: number;
}

export interface SensorConfig {
  seed: number;
  /** probability a VL53L1X measurement comes back with a bad range status */
  tofDropout: number;
  tofSigmaMm: number;
  /** gyro bias random walk, deg/s per sqrt(s) */
  gyroBiasWalk: number;
  /** initial gyro bias per axis, deg/s (true sensor) */
  gyroBias: V3;
  /** error of the bias stored in NVS from the last calibration, deg/s */
  storedBiasError: number;
  /** true flow-sensor angular resolution, rad per count (firmware default is 0.0209) */
  kFlowTrue: number;
  /** HX711 output data rate, Hz (10 with RATE tied low, as on most cheap boards) */
  hxRateHz: number;
  hxNoiseCounts: number;
  hxCountsPerNTrue: number;
  hxOffsetTrue: number;
  /** effective torque arm of the learner's grip (m); firmware default 0.195 */
  armTrueM: number;
  adcNoiseMv: number;
  /** battery: start mV and discharge mV per minute */
  batteryStartMv: number;
  batteryDrainMvPerMin: number;
  present: { imu: boolean; tof: boolean; flow: boolean; oled: boolean };
  /** extra low-feature (shiny) stretches along the coupon, world x ranges */
  shinyX: [number, number][];
}

export function defaultSensorConfig(seed = 1): SensorConfig {
  return {
    seed,
    tofDropout: 0.015,
    tofSigmaMm: 1.2,
    gyroBiasWalk: 0.02,
    gyroBias: [1.4, -0.8, 0.6],
    storedBiasError: 0.08,
    kFlowTrue: 0.0205,
    hxRateHz: 10,
    hxNoiseCounts: 60,
    hxCountsPerNTrue: 10900,
    hxOffsetTrue: 84213,
    armTrueM: 0.195,
    adcNoiseMv: 12,
    batteryStartMv: 3980,
    batteryDrainMvPerMin: 1.2,
    present: { imu: true, tof: true, flow: true, oled: true },
    shinyX: [],
  };
}
