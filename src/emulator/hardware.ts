/**
 * Physical model of the core's sensors and wiring, implementing the firmware's Hal.
 * Everything is sampled from the pilot's PhysicalState at the simulated time.
 */
import { Housing, LADDER_OHMS } from '../protocol/packets';
import { qdelta, qrot, qrotInv, vadd, vsub, type Q, type V3 } from '../math/quat';
import { FLOW_BODY, LASER_BODY } from '../domain/geometry';
import { PIN, type Hal } from './firmware';
import { Rng } from './rng';
import { raycast, type StationKind } from './station';
import type { PhysicalState, Pilot, SensorConfig } from './types';

const ID_OHMS: Record<number, number> = { [Housing.Weld]: 2200, [Housing.Torque]: 10000, [Housing.Tester]: 22000 };
const PULLUP = 10000;
const VCC = 3300;
const ADC_MAX = 3150; // ESP32 analogReadMilliVolts saturates a little below 3.3 V
const PROBE_R = 220;

export class PhysicalHal implements Hal {
  nowUs = 0;
  rng: Rng;
  private bias: V3;
  private lastBiasUs = 0;
  private nextTofUs = 0;
  private lastFlowUs = -1;
  private flowFrac: [number, number] = [0, 0];
  /** sum of true (unquantised) counts, for tests */
  flowTrue: [number, number] = [0, 0];
  private hxNextUs = 0;
  private hxReady = false;
  private probe: 'A' | 'B' | null = null;
  hapticOn = false;
  hapticOnUs = 0;
  private cache: { t: number; s: PhysicalState } | null = null;
  readonly station: StationKind;
  present: Hal['present'];
  /** outputs */
  onNotify: (bytes: Uint8Array, tMs: number) => void = () => {};
  onWs?: (bytes: Uint8Array, tMs: number) => void;
  /** set by the link model */
  i2cFail = false;

  constructor(
    public pilot: Pilot,
    public cfg: SensorConfig,
  ) {
    this.rng = new Rng(cfg.seed * 7919 + 13);
    this.bias = [...cfg.gyroBias];
    this.station = pilot.station;
    this.present = { ...cfg.present };
  }

  state(tUs = this.nowUs): PhysicalState {
    if (this.cache && this.cache.t === tUs) return this.cache.s;
    const s = this.pilot.state(tUs / 1000);
    this.cache = { t: tUs, s };
    return s;
  }

  micros() {
    return Math.floor(this.nowUs);
  }
  millis() {
    return Math.floor(this.nowUs / 1000);
  }
  delay(ms: number) {
    this.nowUs += ms * 1000;
  }
  delayMicroseconds(us: number) {
    this.nowUs += us;
  }
  advance(us: number) {
    this.nowUs += us;
  }

  // ------------------------------------------------------------- MPU-6050 ---
  mpuRaw() {
    if (!this.present.imu || this.i2cFail) return null;
    const t = this.nowUs;
    const h = 2000; // µs
    const sA = this.pilot.state((t - h) / 1000);
    const sB = this.pilot.state((t + h) / 1000);
    const s = this.state(t);
    // angular velocity in the body frame (deg/s)
    const r = qdelta(sA.q, sB.q);
    const dt = (2 * h) / 1e6;
    const wDeg: V3 = [(r[0] / dt) * 57.29578, (r[1] / dt) * 57.29578, (r[2] / dt) * 57.29578];
    // linear acceleration in world (mm/s²) by central difference
    const aW: V3 = [0, 0, 0];
    for (let i = 0; i < 3; i++) aW[i] = (sB.p[i] - 2 * s.p[i] + sA.p[i]) / (dt / 2) ** 2;
    const fW: V3 = [aW[0] / 9810, aW[1] / 9810, aW[2] / 9810 + 1];
    const fB = qrotInv(s.q, fW);
    // gyro bias random walk
    const dts = Math.max(0, (t - this.lastBiasUs) / 1e6);
    this.lastBiasUs = t;
    const walk = this.cfg.gyroBiasWalk * Math.sqrt(dts);
    for (let i = 0; i < 3; i++) this.bias[i] += this.rng.gauss(walk);
    const q16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));
    return {
      acc: [q16((fB[0] + this.rng.gauss(0.004)) * 8192), q16((fB[1] + this.rng.gauss(0.004)) * 8192), q16((fB[2] + this.rng.gauss(0.004)) * 8192)] as [number, number, number],
      gyr: [
        q16((wDeg[0] + this.bias[0] + this.rng.gauss(0.035)) * 65.5),
        q16((wDeg[1] + this.bias[1] + this.rng.gauss(0.035)) * 65.5),
        q16((wDeg[2] + this.bias[2] + this.rng.gauss(0.035)) * 65.5),
      ] as [number, number, number],
    };
  }
  /** true gyro bias (for tests) */
  trueBias(): V3 {
    return [...this.bias];
  }

  // ------------------------------------------------------------- VL53L1X ----
  tofDataReady() {
    return this.present.tof && this.nowUs >= this.nextTofUs;
  }
  tofRead() {
    // continuous mode, 20 ms inter-measurement period
    this.nextTofUs = Math.max(this.nextTofUs + 20000, this.nowUs + 1000);
    const s = this.state();
    const o = vadd(s.p, qrot(s.q, LASER_BODY));
    const dir = qrot(s.q, [0, 0, -1]);
    const hit = raycast(this.station, o, dir);
    if (!hit) return { mm: 0, valid: false };
    const cosInc = Math.abs(dir[0] * hit.normal[0] + dir[1] * hit.normal[1] + dir[2] * hit.normal[2]);
    let pDrop = this.cfg.tofDropout + (cosInc < 0.5 ? 0.25 : 0) + (hit.shiny ? 0.04 : 0);
    if (hit.t > 1200) pDrop += 0.3;
    const sigma = this.cfg.tofSigmaMm + 0.003 * hit.t;
    const mm = Math.max(0, Math.round(hit.t + this.rng.gauss(sigma)));
    return { mm, valid: !this.rng.chance(pDrop) };
  }

  // ------------------------------------------------------------- PMW3901 ----
  flowReadMotionCount() {
    const t = this.nowUs;
    if (this.lastFlowUs < 0) {
      this.lastFlowUs = t;
      return { dx: 0, dy: 0 };
    }
    const s0 = this.pilot.state(this.lastFlowUs / 1000);
    const s1 = this.state(t);
    this.lastFlowUs = t;
    const p0 = vadd(s0.p, qrot(s0.q, FLOW_BODY));
    const p1 = vadd(s1.p, qrot(s1.q, FLOW_BODY));
    const dB = qrotInv(s0.q, vsub(p1, p0)); // sensor displacement, body frame at start
    const rot = qdelta(s0.q, s1.q);
    const hit = raycast(this.station, p1, qrot(s1.q, [0, 0, -1]));
    const k = this.cfg.kFlowTrue;
    let qual = 0;
    let hh = 1000;
    if (hit) {
      hh = hit.t;
      qual = hit.speckle ? 1 : hit.shiny ? 0.04 : 0.5;
      for (const [a, b] of this.cfg.shinyX) if (hit.point[0] >= a && hit.point[0] <= b) qual = Math.min(qual, 0.04);
      if (hh < 80) qual *= 0.3; // below the PMW3901's 80 mm focus limit
      if (hh > 2000) qual = 0;
    }
    // sensor X = body X, sensor Y = −body Y (mounting): see docs/protocol.md and DECISIONS D2
    // The sensor keeps sub-count motion internally and reports whole counts (1 count ≈ 1 pixel
    // ≈ 0.0205 rad). Tracking noise grows with image motion; a still image gives ~no counts.
    const tx = qual * (dB[0] / (hh * k) + rot[1] / k);
    const ty = qual * (-dB[1] / (hh * k) - rot[0] / k);
    this.flowTrue[0] += tx;
    this.flowTrue[1] += ty;
    const fx = tx + this.rng.gauss(0.004 + 0.06 * Math.abs(tx));
    const fy = ty + this.rng.gauss(0.004 + 0.06 * Math.abs(ty));
    this.flowFrac[0] += fx;
    this.flowFrac[1] += fy;
    const dx = Math.round(this.flowFrac[0]);
    const dy = Math.round(this.flowFrac[1]);
    this.flowFrac[0] -= dx;
    this.flowFrac[1] -= dy;
    return { dx: Math.max(-32768, Math.min(32767, dx)), dy: Math.max(-32768, Math.min(32767, dy)) };
  }

  // -------------------------------------------------------------- HX711 -----
  scaleBegin() {
    this.hxNextUs = this.nowUs + 1e6 / this.cfg.hxRateHz;
    this.hxReady = false;
  }
  private hxTick() {
    if (this.nowUs >= this.hxNextUs) {
      this.hxReady = true;
      const period = 1e6 / this.cfg.hxRateHz;
      this.hxNextUs += period * Math.max(1, Math.floor((this.nowUs - this.hxNextUs) / period) + 1);
    }
  }
  scaleIsReady() {
    if (this.state().housing !== Housing.Torque) return false;
    this.hxTick();
    return this.hxReady;
  }
  scaleRead() {
    this.hxTick();
    this.hxReady = false;
    const s = this.state();
    return Math.round(this.cfg.hxOffsetTrue + this.cfg.hxCountsPerNTrue * s.forceN + this.rng.gauss(this.cfg.hxNoiseCounts));
  }

  // ------------------------------------------------------------ ADC, I/O ----
  private adc(mv: number) {
    const v = mv + this.rng.gauss(this.cfg.adcNoiseMv / Math.sqrt(8));
    return Math.round(Math.max(0, Math.min(ADC_MAX, v)));
  }
  readMv(pin: number) {
    const s = this.state();
    if (pin === PIN.ID) {
      const r = ID_OHMS[s.housing];
      return this.adc(r ? (VCC * r) / (r + PULLUP) : VCC);
    }
    if (pin === PIN.VBAT) {
      const mv = this.cfg.batteryStartMv - (this.cfg.batteryDrainMvPerMin * this.nowUs) / 60e6;
      return this.adc(Math.max(3000, mv) / 2);
    }
    if (pin === PIN.BUS) {
      if (s.housing === Housing.Torque && s.bolt >= 1 && s.bolt <= 5) {
        const r = LADDER_OHMS[s.bolt];
        return this.adc((VCC * r) / (r + PULLUP));
      }
      if (s.housing === Housing.Tester && this.probe) {
        const term = this.probe === 'A' ? s.probeA : s.probeB;
        if (term >= 1 && term <= 8) {
          const r = LADDER_OHMS[term] + PROBE_R;
          return this.adc((VCC * r) / (r + PULLUP));
        }
      }
      return this.adc(VCC);
    }
    return this.adc(0);
  }
  digitalRead(pin: number): 0 | 1 {
    const s = this.state();
    if (pin === PIN.BTN) return s.coreButton ? 0 : 1;
    if (pin === PIN.D4) return s.housingButton && (s.housing === Housing.Torque || s.housing === Housing.Tester) ? 0 : 1;
    return 1;
  }
  driveProbe(which: 'A' | 'B' | null) {
    this.probe = which;
  }
  haptic(on: boolean) {
    if (on && !this.hapticOn) this.hapticOnUs = this.nowUs;
    this.hapticOn = on;
  }
  notify(bytes: Uint8Array) {
    this.onNotify(bytes, this.nowUs / 1000);
  }
  wsBroadcast = (bytes: Uint8Array) => {
    this.onWs?.(bytes, this.nowUs / 1000);
  };
}

export type { Q };
