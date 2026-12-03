import { describe, expect, it } from 'vitest';
import { CoreEmulator, defaultLink, recordSession } from '../../src/emulator/core-emulator';
import { IdlePilot, WeldPilot, weldProfile } from '../../src/emulator/pilots';
import { defaultSensorConfig, type PhysicalState, type Pilot } from '../../src/emulator/types';
import { Housing, encodeCommand } from '../../src/protocol/packets';
import { tiltFromQuat } from '../../src/math/angles';
import { quatFromTilt } from '../../src/math/angles';
import { FlowOdometer, FlowCalibrator, DEFAULT_FLOW_CAL } from '../../src/domain/welding/travel';
import { WELDING_STANDARDS } from '../../src/domain/welding/standards';
import type { MachineSetup } from '../../src/domain/welding/arc';
import { framesOf, mean } from '../helpers';

const setup: MachineSetup = { electrode: 'E7018', diameter: '3.2', currentA: 120, polarity: 'DCEP', dryStorage: true };

describe('emulated core: timing and stream', () => {
  const { chunks } = recordSession(new IdlePilot([{ atMs: 0, housing: Housing.Weld }], 'tcoupon', true), defaultSensorConfig(2), defaultLink(), 10000);
  const frames = framesOf(chunks);

  it('streams just under 50 Hz with jitter (tSend = now after ≥ 20 ms)', () => {
    const ticks = frames.length + frames.reduce((s, f) => s + f.lost, 0);
    const hz = ticks / 9.7; // ~0.3 s boot
    expect(hz).toBeGreaterThan(46);
    expect(hz).toBeLessThan(50.1);
  });
  it('20-byte BLE chunks, A then B, same sequence number', () => {
    expect(chunks.every((c) => c.bytes.length === 20)).toBe(true);
    expect(frames.filter((f) => f.hasA && f.hasB).length / frames.length).toBeGreaterThan(0.98);
  });
  it('reports the welding housing, BLE connected and a full battery', () => {
    const last = frames[frames.length - 1];
    expect(last.housing).toBe(Housing.Weld);
    expect(last.bleConnected).toBe(true);
    expect(last.vbatMv).toBeGreaterThan(3900);
  });
  it('packet B angles agree with the packet A quaternion (same upB formula)', () => {
    for (const f of frames.slice(50).filter((x) => x.hasA && x.hasB)) {
      const t = tiltFromQuat(f.quat);
      expect(Math.abs(t.travelDeg - f.travelDeg)).toBeLessThan(0.25);
      expect(Math.abs(t.sideDeg - f.sideDeg)).toBeLessThan(0.25);
    }
  });
});

/** A pilot that holds a fixed pose, with optional force and button schedules. */
class HoldPilot implements Pilot {
  station = 'tcoupon' as const;
  constructor(private f: (t: number) => Partial<PhysicalState>) {}
  state(t: number): PhysicalState {
    return { housing: Housing.Weld, p: [100, 24, 60], q: quatFromTilt(0, 0, 180), coreButton: false, housingButton: false, forceN: 0, bolt: 0, probeA: 0, probeB: 0, ...this.f(t) };
  }
}

describe('emulated core: sensors', () => {
  it('tracks a held tilt through the Madgwick filter', () => {
    const pilot = new HoldPilot(() => ({ q: quatFromTilt(12, -30, 180) }));
    const { chunks } = recordSession(pilot, defaultSensorConfig(4), defaultLink(), 6000);
    const f = framesOf(chunks).slice(-50);
    expect(mean(f.map((x) => x.travelDeg))).toBeCloseTo(12, 0);
    expect(mean(f.map((x) => x.sideDeg))).toBeCloseTo(-30, 0);
  });

  it('laser reads the plate distance; distance 0 marks invalid readings (dropouts happen)', () => {
    const pilot = new HoldPilot(() => ({ p: [100, 24, 250] }));
    const cfg = { ...defaultSensorConfig(5), tofDropout: 0.2 };
    const f = framesOf(recordSession(pilot, cfg, defaultLink(), 5000).chunks).slice(10);
    const valid = f.filter((x) => x.distValid);
    expect(Math.abs(mean(valid.map((x) => x.distMm)) - 250)).toBeLessThan(2);
    // firmware keeps the last valid reading for 200 ms, so a 20 % dropout rarely invalidates a tick
    expect(f.every((x) => (x.distValid ? x.distMm > 0 : x.distMm === 0))).toBe(true);
  });

  it('out-of-range distance (core lifted above 1.3 m) is invalid', () => {
    const pilot = new HoldPilot(() => ({ p: [100, 24, 1500] }));
    const f = framesOf(recordSession(pilot, defaultSensorConfig(6), defaultLink(), 3000).chunks).slice(20);
    expect(f.every((x) => !x.distValid && x.distMm === 0)).toBe(true);
  });

  it('Z command recalibrates the gyro (loop blocks ~2 s, stores gbias close to the true bias)', () => {
    const emu = new CoreEmulator(new HoldPilot(() => ({})), defaultSensorConfig(7));
    emu.runUntil(2000);
    emu.take();
    emu.write(encodeCommand({ c: 'Z' }));
    emu.runUntil(6000);
    const f = framesOf(emu.take());
    expect(f[0].t).toBeGreaterThan(3900); // nothing streamed while calibrateGyro() blocked
    const tb = emu.hal.trueBias();
    const gb = emu.fw.prefs.gbias!;
    for (let i = 0; i < 3; i++) expect(Math.abs(gb[i] - tb[i])).toBeLessThan(0.15);
  });

  it('housing hot-swap: weld → none → torque is reported within one second', () => {
    const pilot = new IdlePilot([
      { atMs: 0, housing: Housing.Weld },
      { atMs: 3000, housing: Housing.None },
      { atMs: 4500, housing: Housing.Torque },
    ]);
    const f = framesOf(recordSession(pilot, defaultSensorConfig(8), defaultLink(), 7000).chunks);
    const at = (t: number) => f.find((x) => x.t >= t)!.housing;
    expect(at(2500)).toBe(Housing.Weld);
    expect(at(4300)).toBe(Housing.None);
    expect(at(6000)).toBe(Housing.Torque);
  });

  it('low battery is visible in packet B', () => {
    const cfg = { ...defaultSensorConfig(9), batteryStartMv: 3420 };
    const f = framesOf(recordSession(new HoldPilot(() => ({})), cfg, defaultLink(), 3000).chunks);
    expect(Math.abs(f[f.length - 1].vbatMv - 3420)).toBeLessThan(30);
  });

  it('link outage: no packets during it, then reconnection with a sequence gap', () => {
    const link = defaultLink({ outages: [[3000, 1500]] });
    const { chunks, emu } = recordSession(new HoldPilot(() => ({})), defaultSensorConfig(10), link, 7000);
    const f = framesOf(chunks);
    expect(f.some((x) => x.t > 3100 && x.t < 4400)).toBe(false);
    const after = f.find((x) => x.t > 4500)!;
    expect(after.lost).toBeGreaterThan(60);
    expect(emu.isConnected).toBe(true);
  });

  it('random packet loss is counted from sequence gaps', () => {
    const link = defaultLink({ loss: 0.05 });
    const f = framesOf(recordSession(new HoldPilot(() => ({})), defaultSensorConfig(11), link, 10000).chunks);
    const lost = f.reduce((s, x) => s + x.lost, 0) + f.filter((x) => !x.hasA || !x.hasB).length;
    expect(lost).toBeGreaterThan(20);
  });
});

describe('emulated core: load cell commands', () => {
  it('T tares, C with a 5 kg mass calibrates counts per newton, Q latches the click', () => {
    let force = 0;
    const pilot = new HoldPilot(() => ({ housing: Housing.Torque, forceN: force }));
    const emu = new CoreEmulator(pilot, defaultSensorConfig(12), defaultLink(), {}); // factory NVS: uncalibrated
    emu.runUntil(2000);
    expect(emu.fw.haveScale).toBe(true);
    expect(emu.fw.hxCountsPerN).toBe(0);
    emu.write(encodeCommand({ c: 'T' }));
    emu.runUntil(4000);
    force = 5 * 9.81;
    emu.runUntil(5000);
    emu.write(encodeCommand({ c: 'C', kg: 5 }));
    emu.runUntil(9000);
    expect(emu.fw.hxCountsPerN / emu.cfg.hxCountsPerNTrue).toBeCloseTo(1, 2);
    // torque = force × arm
    expect(emu.fw.torqueNm).toBeCloseTo(5 * 9.81 * 0.195, 0);
    emu.write(encodeCommand({ c: 'Q', nm: 8 }));
    emu.runUntil(9500);
    expect(emu.fw.clicked).toBe(true);
    force = 0;
    emu.runUntil(10500);
    expect(emu.fw.clicked).toBe(false); // released below 30 % of target
  });
});

describe('emulated core: optical flow during a weld', () => {
  const prof = weldProfile(WELDING_STANDARDS, setup, { speed: 3.5, seed: 21 });
  const pilot = new WeldPilot(prof);
  const { chunks } = recordSession(pilot, defaultSensorConfig(13), defaultLink());
  const frames = framesOf(chunks);
  const travel = frames.filter((f) => f.t / 1000 > pilot.phases.travel + 1.5 && f.t / 1000 < pilot.phases.end - 0.5);

  it('the firmware per-tick integer speed is unusable at welding speeds (DECISIONS D3, D10, D12)', () => {
    const v = travel.map((f) => f.speedMmS);
    // gyro-compensation residue and whole-count steps dominate: values far from 3.5 mm/s
    expect(Math.max(...v)).toBeGreaterThan(15);
  });
  it('the app recomputes speed from raw flow counts (8 emulated learners and cores, DECISIONS D10)', () => {
    const uc: number[] = [];
    const cc: number[] = [];
    for (let s = 1; s <= 8; s++) {
      const p = new WeldPilot(weldProfile(WELDING_STANDARDS, setup, { speed: 3.5, seed: 21 + s }));
      const fr = framesOf(recordSession(p, defaultSensorConfig(13 + s), defaultLink()).chunks);
      const inTravel = new Set(fr.filter((f) => f.t / 1000 > p.phases.travel + 1.5 && f.t / 1000 < p.phases.end - 0.5));
      const run = (cal: typeof DEFAULT_FLOW_CAL) => {
        const odo = new FlowOdometer({ ...cal });
        const v: number[] = [];
        for (const f of fr) {
          odo.push(f.t, f.quat, f.flowX, f.flowY, f.distMm, f.distValid && f.flowValid);
          if (inTravel.has(f)) v.push(odo.speed);
        }
        return mean(v);
      };
      // calibration drag at welding posture over the speckle ruler (separate emulated session)
      const calPilot = new WeldPilot(weldProfile(WELDING_STANDARDS, setup, { speed: 5, startX: 40, endX: 190, seed: 77 + s }));
      const calFrames = framesOf(recordSession(calPilot, defaultSensorConfig(13 + s), defaultLink()).chunks);
      const c = new FlowCalibrator();
      for (const f of calFrames) {
        const ts = f.t / 1000;
        if (ts >= calPilot.phases.travel && ts <= calPilot.phases.end) c.push(f.quat, f.flowX, f.flowY, f.distMm, f.distValid && f.flowValid);
      }
      const cal = c.finish(calPilot.prof.endX - calPilot.prof.startX)!;
      expect(cal).not.toBeNull();
      expect(cal.axis[0]).toBeLessThan(-0.9); // tail-first travel = body −X
      uc.push(run(DEFAULT_FLOW_CAL) / 3.5);
      cc.push(run(cal) / 3.5);
    }
    const sd = (a: number[]) => Math.sqrt(mean(a.map((x) => (x - mean(a)) ** 2)));
    // measured: uncalibrated 3.56 ± 0.24 mm/s, after one drag 3.69 ± 0.38 mm/s (true 3.5)
    expect(Math.abs(mean(uc) - 1)).toBeLessThan(0.06);
    expect(sd(uc)).toBeLessThan(0.1);
    expect(Math.abs(mean(cc) - 1)).toBeLessThan(0.1);
    for (const r of [...uc, ...cc]) expect(Math.abs(r - 1)).toBeLessThan(0.3);
  });
});
