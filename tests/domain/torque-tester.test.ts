import { describe, expect, it } from 'vitest';
import { TesterEngine, TesterInterpreter, circuitVoltage, makeTesterConfig, type TesterAction } from '../../src/domain/tester/procedure';
import { TorqueEngine, makeTorqueConfig } from '../../src/domain/torque/engine';

/** script of steps: [a, b] test pairs or actions */
function run(cfgOver: Parameters<typeof makeTesterConfig>, steps: ([number, number] | TesterAction)[]) {
  const e = new TesterEngine(makeTesterConfig(...cfgOver));
  let t = 0;
  for (const s of steps) {
    if (typeof s === 'string') e.push({ t: (t += 100), a: 0, b: 0, test: false, action: s });
    else {
      for (let i = 0; i < 25; i++) e.push({ t: (t += 20), a: s[0], b: s[1], test: true });
      e.push({ t: (t += 20), a: 0, b: 0, test: false });
    }
  }
  return e.finish();
}
const P: [number, number] = [1, 2];
const LN: [number, number] = [4, 5],
  LE: [number, number] = [4, 6],
  NE: [number, number] = [5, 6];

describe('safe isolation state machine', () => {
  it('passes prove – L-N, L-E, N-E – prove – declare dead', () => {
    expect(run(['single', 'normal'], ['isolated', P, LN, LE, NE, P, 'declareDead']).verdicts).toEqual(['pass']);
  });
  it('fails each skipped or misplaced step with its own reason', () => {
    expect(run(['single', 'normal'], [P, LN]).fail?.kind).toBe('notIsolated');
    expect(run(['single', 'normal'], ['isolated', LN]).fail?.kind).toBe('notProvedBefore');
    expect(run(['single', 'normal'], ['isolated', P, LE]).fail?.kind).toBe('wrongOrder');
    expect(run(['single', 'normal'], ['isolated', P, LN, LE, 'declareDead']).fail?.kind).toBe('skipped');
    expect(run(['single', 'normal'], ['isolated', P, LN, LE, NE, 'declareDead']).fail?.kind).toBe('notProvedAfter');
  });
  it('a live reading on the isolated side: stopping passes, carrying on fails', () => {
    expect(run(['single', 'wrongCircuit'], ['isolated', P, LN, 'declareLive']).verdicts).toContain('recognisedLive');
    expect(run(['single', 'wrongCircuit'], ['isolated', P, LN, LE]).fail?.kind).toBe('ignoredLive');
    expect(run(['single', 'wrongCircuit'], ['isolated', P, LN, 'declareDead']).fail?.kind).toBe('ignoredLive');
  });
  it('a tester that dies before the re-prove must not be trusted', () => {
    const cfg: Parameters<typeof makeTesterConfig> = ['single', 'testerFails', { failAfter: 3 }];
    expect(run(cfg, ['isolated', P, LN, LE, NE, P, 'testerFaulty']).verdicts).toContain('recognisedFaultyTester');
    expect(run(cfg, ['isolated', P, LN, LE, NE, P, 'declareDead']).fail?.kind).toBe('ignoredFaultyTester');
  });
  it('simulated circuit: supply side always live, load side dead once isolated', () => {
    const c = makeTesterConfig();
    expect(circuitVoltage(1, 2, true, c)).toBe(230);
    expect(circuitVoltage(2, 3, true, c)).toBe(0);
    expect(circuitVoltage(4, 5, true, c)).toBe(0);
    expect(circuitVoltage(4, 5, false, c)).toBe(230);
    expect(circuitVoltage(5, 6, false, c)).toBe(0);
  });
  it('interpreter holds alternating probe readings and drops a probe after 3 empty ticks', () => {
    const it = new TesterInterpreter();
    const f = (contactA: number, contactB: number, i: number) => it.push({ t: i * 20, contactA, contactB, housingButton: true });
    f(4, 0, 0);
    expect(f(4, 5, 1)).toMatchObject({ a: 4, b: 5 });
    expect(f(0, 5, 2)).toMatchObject({ a: 4, b: 5 });
    f(0, 5, 3);
    expect(f(0, 5, 4)).toMatchObject({ a: 0, b: 5 });
  });
});

describe('torque engine', () => {
  const pull = (e: TorqueEngine, t0: number, bolt: number, peak: number) => {
    let t = t0;
    // a steady 3 s pull (a 1 s pull is a "fast finish" by the rule)
    for (let i = 0; i <= 150; i++) e.push({ t: (t += 20), torque: (peak * i) / 150, turn: 0, bolt, clicked: i === 150, button: false });
    for (let i = 0; i < 10; i++) e.push({ t: (t += 20), torque: 0, turn: 0, bolt, clicked: false, button: false });
    return t;
  };
  it('two passes in star order, a new click target sent at the pass change', () => {
    const cfg = makeTorqueConfig('lc-alloy');
    const e = new TorqueEngine(cfg);
    let t = 0;
    for (const b of cfg.sequence) t = pull(e, t, b, cfg.targetNm * 0.5);
    const cmds = e.commands();
    expect(cmds[0]).toEqual({ c: 'Q', nm: cfg.targetNm });
    expect(cmds[1]).toEqual({ c: 'M' });
    for (const b of cfg.sequence) t = pull(e, t, b, cfg.targetNm);
    const r = e.finish();
    expect(r.verdicts).toEqual(['good']);
    expect(r.overall).toBeGreaterThan(90);
  });
  it('over-torque, under-torque and wrong order are each reported with bolt and value', () => {
    const cfg = makeTorqueConfig('lc-alloy', { passFractions: [1] });
    const e = new TorqueEngine(cfg);
    let t = pull(e, 0, 1, cfg.targetNm * 1.3);
    t = pull(e, t, 5, cfg.targetNm * 0.7);
    const r = e.finish();
    expect(r.issues.find((i) => i.kind === 'overTorque')).toMatchObject({ bolt: 1 });
    expect(r.issues.find((i) => i.kind === 'underTorque')).toMatchObject({ bolt: 5 });
    expect(r.issues.find((i) => i.kind === 'wrongOrder')).toMatchObject({ bolt: 5, target: 3 });
    expect(r.topFix.key).toBe('tfix.overTorque');
  });
  it('real specification is scaled to the trainer range (load cell ≈ 38 N·m max)', () => {
    const c = makeTorqueConfig('lc79-steel');
    expect(c.realNm).toBe(209);
    expect(c.targetNm).toBeLessThanOrEqual(38 * 0.9);
  });
});
