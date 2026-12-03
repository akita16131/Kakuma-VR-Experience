import { describe, expect, it } from 'vitest';
import { runWeld } from '../weldrun';
import type { WeldProfile } from '../../src/emulator/pilots';

/**
 * The same faults, four emulated learners and cores each (different hand noise and sensor noise):
 * the verdict and the one thing to fix must name the fault every time. Golden sessions pin one
 * recording each; this checks the diagnosis is not an accident of one noise realisation.
 */
const CASES: { name: string; over: Partial<WeldProfile>; verdict: string; fix: RegExp; not?: string[] }[] = [
  { name: 'good', over: {}, verdict: 'good', fix: /./, not: ['fix.weave.high', 'fix.arcLength.low', 'fix.arcLength.high'] },
  { name: 'arc too long', over: { arcLen: 5.6 }, verdict: 'arcTooLong', fix: /^fix\.arcLength\.high$/ },
  { name: 'too fast', over: { speed: 6.8 }, verdict: 'tooFast', fix: /^fix\.travelSpeed\.high$/ },
  { name: 'wrong angle', over: { work: 31, travel: -8 }, verdict: 'wrongAngle', fix: /^fix\.(travelAngle|workAngle)\./ },
  { name: 'arc breaks', over: { breaks: [{ atX: 90, durS: 1.2 }, { atX: 130, durS: 1.2 }] }, verdict: 'arcBreaks', fix: /^fix\.arcBreaks$/, not: ['strikeOutside'] },
  { name: 'wide weave on a stringer bead', over: { weaveAmp: 8, weaveHz: 1 }, verdict: '', fix: /^fix\.weave\.high$/ },
];

describe('diagnosis is stable across learners and cores (DECISIONS D32–D35)', () => {
  for (const c of CASES) {
    it(c.name, () => {
      for (const s of [1, 2, 3, 4]) {
        const r = runWeld({ ...c.over, seed: s * 13 }, undefined, s * 7).result;
        if (c.verdict) expect(r.verdicts, `seed ${s}`).toContain(c.verdict);
        expect(r.topFix.key, `seed ${s}`).toMatch(c.fix);
        for (const n of c.not ?? []) {
          expect(r.verdicts, `seed ${s}`).not.toContain(n);
          expect(r.topFix.key, `seed ${s}`).not.toBe(n);
        }
      }
    });
  }
});
