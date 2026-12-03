import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { quatFromTilt, sideForWork, tiltFromQuat, upInBody, workAngle, wrap180 } from '../../src/math/angles';
import { qaxis, qdelta, qmul, qnorm, qrot, type Q } from '../../src/math/quat';
import { sampleScore, scoreSeries, weighted } from '../../src/domain/scoring';
import { arcVoltage, breakLength, burnRateMmS, depositRateMm3S, effectiveCurrent, physicalGap, rodEndProtrusion, rodStartProtrusion, virtualGap, laserTiltTerm } from '../../src/domain/welding/arc';
import { WELDING_STANDARDS as STD } from '../../src/domain/welding/standards';
import { defaultSetup } from '../../src/domain/welding/config';
import { DEFAULT_FLOW_CAL, FlowCalibrator, FlowOdometer, slope } from '../../src/domain/welding/travel';

const angle = fc.double({ min: -80, max: 80, noNaN: true });

describe('quaternion → work / travel angle (firmware upB formula)', () => {
  it('level core reads 0/0', () => {
    expect(tiltFromQuat([1, 0, 0, 0])).toEqual({ travelDeg: 0, sideDeg: 0 });
  });
  it('round-trips tilt → quaternion → tilt for any heading', () => {
    fc.assert(
      fc.property(angle, angle, fc.double({ min: -180, max: 180, noNaN: true }), (tr, sd, yaw) => {
        const t = tiltFromQuat(quatFromTilt(tr, sd, yaw));
        expect(t.travelDeg).toBeCloseTo(tr, 6);
        expect(t.sideDeg).toBeCloseTo(sd, 6);
      }),
    );
  });
  it('angles stay in (−180, 180] and the up vector stays unit for any unit quaternion', () => {
    const comp = fc.double({ min: -1, max: 1, noNaN: true });
    fc.assert(
      fc.property(comp, comp, comp, comp, (a, b, c, d) => {
        if (Math.hypot(a, b, c, d) < 1e-3) return;
        const q = qnorm([a, b, c, d]);
        const t = tiltFromQuat(q);
        expect(t.travelDeg).toBeGreaterThan(-180.0001);
        expect(t.travelDeg).toBeLessThanOrEqual(180);
        expect(t.sideDeg).toBeGreaterThan(-180.0001);
        expect(t.sideDeg).toBeLessThanOrEqual(180);
        const u = upInBody(q);
        expect(Math.hypot(...u)).toBeCloseTo(1, 9);
      }),
    );
  });
  it('travel + means the top leans toward the tail (nose up) — firmware comment', () => {
    // nose up = rotate about +Y by a negative angle (X tips toward +Z)
    const q = qaxis([0, 1, 0], (-10 * Math.PI) / 180);
    expect(qrot(q, [1, 0, 0])[2]).toBeGreaterThan(0); // nose raised
    expect(tiltFromQuat(q).travelDeg).toBeCloseTo(10, 6);
  });
  it('side + means the LEFT side is raised, i.e. the top leans RIGHT (DECISIONS D11)', () => {
    const q = qaxis([1, 0, 0], (10 * Math.PI) / 180); // rotate about +X: +Y rises toward +Z
    expect(qrot(q, [0, 1, 0])[2]).toBeGreaterThan(0); // left side up
    expect(qrot(q, [0, 0, 1])[1]).toBeLessThan(0); // top leans to −Y (right)
    expect(tiltFromQuat(q).sideDeg).toBeCloseTo(10, 6);
  });
  it('work angle: fillet with the web on the left is 90 − side; plate is 90 − |side|; inverse holds', () => {
    expect(workAngle(45, 'fillet', 'left')).toBe(45);
    expect(workAngle(-45, 'fillet', 'right')).toBe(45);
    expect(workAngle(-8, 'plate')).toBe(82);
    fc.assert(
      fc.property(fc.double({ min: 0, max: 90, noNaN: true }), (w) => {
        expect(workAngle(sideForWork(w, 'fillet', 'left'), 'fillet', 'left')).toBeCloseTo(w, 9);
      }),
    );
  });
  it('wrap180 and qdelta', () => {
    expect(wrap180(190)).toBe(-170);
    expect(wrap180(-180)).toBe(180);
    const a: Q = quatFromTilt(5, 3, 40);
    const r = qdelta(a, qmul(a, qaxis([0, 0, 1], 0.1)));
    expect(r[2]).toBeCloseTo(0.1, 9);
  });
});

describe('scoring properties', () => {
  const band = { lo: 2.4, hi: 4.0 };
  it('a sample scores 1 in the band and never increases as the error grows', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 50, noNaN: true }), fc.double({ min: 0, max: 50, noNaN: true }), (e1, e2) => {
        const [a, b] = e1 < e2 ? [e1, e2] : [e2, e1];
        const s1 = sampleScore(band.hi + a, band);
        const s2 = sampleScore(band.hi + b, band);
        expect(s1).toBeGreaterThanOrEqual(s2);
        expect(sampleScore(band.lo - a, band)).toBeGreaterThanOrEqual(sampleScore(band.lo - b, band));
        expect(s2).toBeGreaterThanOrEqual(0);
        expect(s1).toBeLessThanOrEqual(1);
      }),
    );
  });
  it('series score is monotonic when every error is scaled up', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: -10, max: 10, noNaN: true }), { minLength: 1, maxLength: 60 }), fc.double({ min: 1, max: 5, noNaN: true }), (errs, k) => {
        const mid = 3.2;
        const a = scoreSeries(errs.map((e) => mid + e), band).score;
        const b = scoreSeries(errs.map((e) => mid + e * k), band).score;
        expect(b).toBeLessThanOrEqual(a + 1e-9);
        expect(a).toBeGreaterThanOrEqual(0);
        expect(a).toBeLessThanOrEqual(100);
      }),
    );
  });
  it('in-range percentage and weighting', () => {
    const s = scoreSeries([3, 3, 3, 5], band);
    expect(s.inRangePct).toBe(75);
    expect(s.tendency).toBe('ok');
    expect(weighted({ a: 100, b: 0 }, { a: 1, b: 3 })).toBe(25);
    expect(weighted({ a: 100 }, { a: 1, b: 3 })).toBe(100); // missing keys renormalise
  });
});

describe('arc length and burn-off (from ESAB OK 48.00 data)', () => {
  const s = defaultSetup(); // E7018 3.2 mm, 120 A
  it('burn-off reproduces the data-sheet fusion time at 90 % of max current', () => {
    const iRef = 0.9 * 140;
    const consumed = 350 - 50 - 25;
    expect(burnRateMmS(STD, s, iRef) * 68).toBeCloseTo(consumed, 6);
  });
  it('burn rate rises with current and falls with diameter', () => {
    expect(burnRateMmS(STD, s, 140)).toBeGreaterThan(burnRateMmS(STD, s, 100));
    const big = { ...s, diameter: '4.0' as const };
    expect(depositRateMm3S(STD, big, 160)).toBeGreaterThan(depositRateMm3S(STD, s, 120));
  });
  it('arc voltage anchored to the data sheet at one diameter, rising with arc length', () => {
    expect(arcVoltage(STD, s, 3.2)).toBeCloseTo(23, 9);
    expect(arcVoltage(STD, s, 6.4)).toBeGreaterThan(arcVoltage(STD, s, 3.2));
    expect(effectiveCurrent(s, 8)).toBeLessThan(effectiveCurrent(s, 3.2));
  });
  it('rod protrusion limits: new rod minus grip; never shorter than the printed stub', () => {
    expect(rodStartProtrusion(STD, s)).toBe(325);
    expect(rodEndProtrusion(STD)).toBeGreaterThan(36);
    expect(breakLength(STD, s)).toBeCloseTo(8, 6);
    expect(breakLength(STD, { ...s, electrode: 'E6013' })).toBeGreaterThan(breakLength(STD, s));
  });
  it('virtual gap = laser gap minus the virtual rod beyond the printed stub', () => {
    const touch = { distMm: 51, tiltTerm: 0 };
    expect(physicalGap(51, [0, 0, 1], touch)).toBe(0);
    expect(virtualGap(physicalGap(51 + 300, [0, 0, 1], touch), 300)).toBeCloseTo(36, 9);
    // tilt compensation: the laser sits 34 mm ahead of the electrode
    const up: [number, number, number] = [Math.sin(0.2), 0, Math.cos(0.2)];
    expect(laserTiltTerm(up)).toBeCloseTo(34 * Math.tan(0.2), 9);
  });
});

describe('travel speed maths', () => {
  it('least-squares slope of a staircase is close to the true speed', () => {
    const h: { t: number; pos: number }[] = [];
    for (let t = 0; t <= 3000; t += 20) h.push({ t, pos: Math.floor((3.5 * t) / 1000 / 7) * 7 });
    expect(slope(h)).toBeGreaterThan(2);
    expect(slope(h)).toBeLessThan(5);
    expect(slope([{ t: 0, pos: 0 }])).toBe(0);
  });
  it('odometer: pure translation along body −X at known range gives exact distance', () => {
    const odo = new FlowOdometer({ ...DEFAULT_FLOW_CAL, k: 0.02 });
    const q: Q = [1, 0, 0, 0];
    // 1 count per tick backwards (−X) at 200 mm: 0.02 × 200 = 4 mm per tick
    for (let i = 0; i <= 50; i++) odo.push(i * 20, q, -1, 0, 200, true);
    expect(odo.pos).toBeCloseTo(4 * 51, 6); // 51 ticks, each with one count
    expect(odo.speed).toBeCloseTo(200, 0);
  });
  it('calibrator: k from |Σc| and the drag direction', () => {
    const c = new FlowCalibrator();
    for (let i = 0; i < 100; i++) c.push([1, 0, 0, 0], -1, i % 2 ? 1 : -1, 150, true);
    const cal = c.finish(150 * 0.0209 * 100)!;
    expect(cal.k).toBeCloseTo(0.0209, 6);
    expect(cal.axis[0]).toBeCloseTo(-1, 6);
    expect(new FlowCalibrator().finish(150)).toBeNull();
  });
});
