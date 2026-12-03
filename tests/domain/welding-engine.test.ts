import { describe, expect, it } from 'vitest';
import { WeldingEngine } from '../../src/domain/welding/engine';
import { makeWeldConfig, type WeldMeasure } from '../../src/domain/welding/config';
import { burnRateMmS, effectiveCurrent } from '../../src/domain/welding/arc';
import { DefectTracker, RULES } from '../../src/domain/welding/defects';
import { WELDING_STANDARDS } from '../../src/domain/welding/standards';

/** Synthetic measures: a learner who feeds the rod perfectly, with a scripted virtual gap. */
function script(cfg = makeWeldConfig(), opts: { gapAt: (t: number) => number; speed?: number; work?: number; travel?: number; ms?: number; button?: (t: number) => boolean }) {
  const eng = new WeldingEngine(cfg);
  let rod = cfg.rodStartMm;
  const v = opts.speed ?? 3.5;
  let pos = 0;
  for (let t = 0; t <= (opts.ms ?? 40000); t += 20) {
    const g = opts.gapAt(t);
    const lit = eng.state === 'lit';
    if (lit) rod -= burnRateMmS(cfg.std, cfg.setup, effectiveCurrent(cfg.setup, Math.max(0, g))) * 0.02;
    if (lit) pos += v * 0.02;
    const m: WeldMeasure = {
      t, travelDeg: opts.travel ?? 10, sideDeg: 45, work: opts.work ?? 45,
      gapPhys: g + (rod - 36), speed: lit ? v : 0, pos, lat: 0, flowOk: true, button: opts.button ? opts.button(t) : false,
    };
    eng.push(m);
  }
  return eng;
}

describe('arc state machine (contact strike)', () => {
  it('needs the tip clear of the work before a strike, strikes on touch-and-lift, burns the rod', () => {
    const eng = script(undefined, { gapAt: (t) => (t < 1000 ? 20 : t < 1300 ? -0.2 : 3.2), ms: 20000 });
    expect(eng.events.map((e) => e.kind)).toContain('strike');
    expect(eng.strikes).toBe(1);
    expect(eng.state).toBe('lit');
    expect(eng.rod).toBeLessThan(325 - 50); // ~19 s at ~4 mm/s
    const r = eng.finish();
    expect(r.params.arcLength.mean).toBeCloseTo(3.2, 1);
    expect(r.params.arcLength.inRangePct).toBe(100);
  });
  it('holding the rod on the work sticks it', () => {
    const eng = script(undefined, { gapAt: (t) => (t < 1000 ? 20 : -0.5), ms: 3000 });
    expect(eng.state).toBe('stuck');
    expect(eng.sticks).toBe(1);
  });
  it('pulling away past the break length puts the arc out (counted as a break mid-weld)', () => {
    const eng = script(undefined, { gapAt: (t) => (t < 1000 ? 20 : t < 1300 ? -0.2 : t < 5000 ? 3.2 : t < 5600 ? 12 : t < 6000 ? -0.2 : 3.2), ms: 9000 });
    expect(eng.breaks).toBe(1);
    expect(eng.strikes).toBe(2);
  });
  it('the arc length is the laser gap minus the rod: not feeding down makes it grow', () => {
    const cfg = makeWeldConfig();
    const eng = new WeldingEngine(cfg);
    // learner holds the holder still after the strike: the gap grows by the burn-off
    const hold = 3.2 + (cfg.rodStartMm - 36);
    for (let t = 0; t <= 1800; t += 20) {
      const g = t < 500 ? 20 + (cfg.rodStartMm - 36) : t < 800 ? -0.2 + (cfg.rodStartMm - 36) : hold;
      eng.push({ t, travelDeg: 10, sideDeg: 45, work: 45, gapPhys: g, speed: 0, pos: 0, lat: 0, flowOk: true, button: false });
    }
    const L = eng.live();
    expect(L.arcLength).toBeGreaterThan(3.2 + 3); // ~1 s × ~4 mm/s of burn-off not fed down
    expect(L.prompt).toBe('arcLong');
  });
  it('rod finishes at the stub', () => {
    const eng = script(makeWeldConfig({ rodStartMm: 80 }), { gapAt: (t) => (t < 1000 ? 20 : t < 1300 ? -0.2 : 3.2), ms: 30000 });
    expect(eng.state).toBe('finished');
    expect(eng.events.some((e) => e.kind === 'rodFinished')).toBe(true);
  });
});

describe('cursor mode (button strike)', () => {
  const cfg = makeWeldConfig({ strikeMode: 'button' });
  it('hold the button to strike and keep the arc; releasing ends it without a break penalty', () => {
    const eng = script(cfg, { gapAt: () => 3, button: (t) => t > 500 && t < 8000, ms: 9000 });
    expect(eng.strikes).toBe(1);
    expect(eng.breaks).toBe(0);
    expect(eng.events.some((e) => e.kind === 'break')).toBe(true);
  });
  it('arc too long for the electrode goes out even while the button is held', () => {
    const eng = script(cfg, { gapAt: (t) => (t < 3000 ? 3 : 12), button: () => true, ms: 5000 });
    expect(eng.breaks).toBe(1);
  });
});

describe('defects point to the parameter that caused them', () => {
  it('slow travel at low current gives overlap with travel speed as the cause', () => {
    const eng = script(makeWeldConfig({ setup: { electrode: 'E7018', diameter: '3.2', currentA: 100, polarity: 'DCEP', dryStorage: true } }), {
      gapAt: (t) => (t < 1000 ? 20 : t < 1300 ? -0.2 : 3.2),
      speed: 1.2,
      ms: 20000,
    });
    const r = eng.finish();
    const ov = r.defects.find((d) => d.kind === 'overlap');
    expect(ov).toBeDefined();
    expect(ov!.cause.param).toBe('travelSpeed');
    expect(ov!.cause.dir).toBe('low');
    expect(ov!.cause.value).toBeCloseTo(1.2, 0); // 6 s speed estimate
    expect(ov!.tStart).toBeGreaterThan(1000);
    expect(r.verdicts).toContain('tooSlow');
  });
  it('push angle with E7018: slag inclusion and porosity blamed on the travel angle', () => {
    const r = script(undefined, { gapAt: (t) => (t < 1000 ? 20 : t < 1300 ? -0.2 : 3.2), travel: -12, ms: 15000 }).finish();
    expect(r.defects.find((d) => d.kind === 'slagInclusion')?.cause.param).toBe('travelAngle');
    expect(r.topFix.param).toBe('travelAngle');
  });
  it('wrong polarity is reported as a setup cause', () => {
    const cfg = makeWeldConfig({ setup: { electrode: 'E7018', diameter: '3.2', currentA: 120, polarity: 'DCEN', dryStorage: true } });
    const r = script(cfg, { gapAt: (t) => (t < 1000 ? 20 : t < 1300 ? -0.2 : 3.2), ms: 15000 }).finish();
    expect(r.defects.some((d) => d.cause.param === 'polarity')).toBe(true);
    expect(r.topFix.key).toBe('fix.polarity');
  });
  it('tracker drops blips shorter than 300 ms and 2 mm', () => {
    const tr = new DefectTracker();
    const s = { t: 0, pos: 0, lat: 0, arc: 9, current: 120, speed: 3.5, work: 45, travel: 10, width: 8, weave: 0 };
    const cfg = makeWeldConfig();
    tr.push('spatter', s, RULES.spatter(s, cfg, { polarityOk: true }));
    tr.push('spatter', { ...s, t: 100, pos: 0.4 }, RULES.spatter({ ...s, t: 100 }, cfg, { polarityOk: true }));
    tr.closeAll();
    expect(tr.defects).toHaveLength(0);
  });
  it('bands come from the cited standards file', () => {
    const c = makeWeldConfig();
    expect(c.bands.current).toEqual({ lo: 90, hi: 140 });
    expect(c.bands.workAngle).toEqual({ lo: 35, hi: 55 });
    expect(WELDING_STANDARDS.electrodes.E7018.sizes['3.2'].currentA.verified).toBe(true);
    expect(WELDING_STANDARDS.electrodes.E6013.sizes['3.2'].currentA.verified).toBe(false);
  });
});
