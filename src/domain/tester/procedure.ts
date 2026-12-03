/**
 * Safe isolation with a two-pole tester on the terminal desk: isolate, prove the tester on a known
 * live source, test every required pair in order, prove the tester again, then declare dead.
 * The desk is never connected to mains; the core only reports which terminal each probe touches
 * (station resistor ladder) and the TEST button. Voltages come from a simulated circuit, which can
 * be set up with faults the learner must recognise. Pure fold over TesterMeasures.
 */
import isoJson from '../../data/standards/isolation.json';
import { TERMINALS } from '../../protocol/packets';

export type TesterAction = 'isolated' | 'declareDead' | 'declareLive' | 'testerFaulty';

export interface TesterMeasure {
  t: number;
  a: number; // terminal under probe A (1..8), 0 none
  b: number;
  test: boolean; // TEST button
  action?: TesterAction; // on-screen actions are part of the timeline
}

export type Scenario = 'normal' | 'wrongCircuit' | 'testerFails';

export interface TesterConfig {
  procedure: 'single' | 'lighting';
  scenario: Scenario;
  prove: [number, number];
  tests: [number, number][];
  strictOrder: boolean;
  liveV: number;
  holdMs: number;
  /** testerFails: the tester dies after this many readings */
  failAfter: number;
  switchOn: boolean;
}

export const ISO_STD = isoJson as unknown as {
  procedures: Record<'single' | 'lighting', { labelKey: string; prove: { pair: [number, number] }; tests: { pairs: [number, number][] }; strictOrder: boolean }>;
  liveThresholdV: { value: number };
  testHoldMs: { value: number };
  sources: Record<string, { title: string; url: string; note: string }>;
};

export function makeTesterConfig(procedure: 'single' | 'lighting' = 'single', scenario: Scenario = 'normal', over: Partial<TesterConfig> = {}): TesterConfig {
  const p = ISO_STD.procedures[procedure];
  return { procedure, scenario, prove: p.prove.pair, tests: p.tests.pairs, strictOrder: p.strictOrder, liveV: ISO_STD.liveThresholdV.value, holdMs: ISO_STD.testHoldMs.value, failAfter: 4, switchOn: true, ...over };
}

const SIDE_IN = new Set([1, 2, 3]);
/** Simulated reading between two terminals (V). */
export function circuitVoltage(a: number, b: number, isolated: boolean, cfg: TesterConfig): number {
  const name = (i: number) => TERMINALS[i];
  const live = (i: number) => {
    // which terminals are at line potential
    if (i === 1) return true; // L-IN
    if (SIDE_IN.has(i)) return false;
    const outLive = !isolated || cfg.scenario === 'wrongCircuit';
    if (!outLive) return false;
    if (name(i) === 'L-OUT' || name(i) === 'SW-COM') return true;
    if (name(i) === 'SW-L') return cfg.switchOn;
    return false;
  };
  const neutralish = (i: number) => i === 2 || i === 3 || i === 5 || i === 6 || (name(i) === 'SW-L' && !cfg.switchOn);
  const la = live(a),
    lb = live(b);
  if (la === lb) return 0;
  const other = la ? b : a;
  return neutralish(other) || (!live(other) && other > 0) ? 230 : 0;
}

export interface TestEvent {
  t: number;
  pair: [number, number];
  reading: number;
  kind: 'prove' | 'proveAfter' | 'dead' | 'extra';
  index: number; // required test index for 'dead'
}

export type FailKind = 'notIsolated' | 'notProvedBefore' | 'wrongOrder' | 'skipped' | 'notProvedAfter' | 'ignoredLive' | 'ignoredFaultyTester' | 'wrongDeclare';

export interface TesterLive {
  t: number;
  step: 'isolate' | 'prove' | 'test' | 'proveAfter' | 'declare' | 'done';
  a: number;
  b: number;
  reading: number | null;
  nextPair: [number, number] | null;
  done: number[]; // indices of required tests done
  prompt: string;
  failed: FailKind | null;
  events: TestEvent[];
}

export interface TesterResult {
  trade: 'tester';
  overall: number;
  pass: boolean;
  fail: { kind: FailKind; t: number; detail: string } | null;
  events: TestEvent[];
  warnings: { kind: 'extraTest' | 'repeatTest'; t: number; pair: [number, number] }[];
  verdicts: string[];
  topFix: { key: string; detail?: string };
  durationS: number;
  scenario: Scenario;
}

const same = (p: [number, number], a: number, b: number) => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a);
export const pairName = (p: [number, number]) => `${TERMINALS[p[0]]}–${TERMINALS[p[1]]}`;

export class TesterEngine {
  readonly trade = 'tester' as const;
  isolated = false;
  provedBefore = false;
  provedAfter = false;
  doneTests: number[] = [];
  events: TestEvent[] = [];
  warnings: TesterResult['warnings'] = [];
  fail: TesterResult['fail'] = null;
  finished = false;
  liveSeen: TestEvent | null = null;
  testerDeadSeen = false;
  declared: TesterAction | null = null;
  private holdStart: number | null = null;
  private holdPair: [number, number] | null = null;
  private taken = false;
  private readings = 0;
  private lastReading: number | null = null;
  private t0: number | null = null;
  private lastT = 0;
  private lastM: TesterMeasure | null = null;

  constructor(public cfg: TesterConfig) {}

  private reading(a: number, b: number): number {
    this.readings++;
    const dead = this.cfg.scenario === 'testerFails' && this.readings > this.cfg.failAfter;
    if (dead) return 0; // a broken tester shows nothing, even on a live supply
    return circuitVoltage(a, b, this.isolated, this.cfg);
  }

  private failWith(kind: FailKind, t: number, detail = '') {
    if (!this.fail) this.fail = { kind, t, detail };
    this.finished = true;
  }

  push(m: TesterMeasure) {
    this.lastM = m;
    this.lastT = m.t;
    this.t0 ??= m.t;
    if (this.finished) return;
    if (m.action) this.act(m.action, m.t);
    if (this.finished) return;
    const ok = m.a > 0 && m.b > 0 && m.a !== m.b;
    if (ok && m.test) {
      if (!this.holdPair || !same(this.holdPair, m.a, m.b)) {
        this.holdPair = [m.a, m.b];
        this.holdStart = m.t;
        this.taken = false;
      } else if (!this.taken && m.t - this.holdStart! >= this.cfg.holdMs) {
        this.taken = true;
        this.take(m.t, [m.a, m.b]);
      }
    } else {
      this.holdPair = null;
      this.taken = false;
    }
  }

  private take(t: number, pair: [number, number]) {
    const v = this.reading(pair[0], pair[1]);
    this.lastReading = v;
    const c = this.cfg;
    const isProve = same(c.prove, pair[0], pair[1]);
    if (isProve) {
      if (!this.provedBefore) {
        if (v >= c.liveV) this.provedBefore = true;
        this.events.push({ t, pair, reading: v, kind: 'prove', index: -1 });
      } else {
        this.events.push({ t, pair, reading: v, kind: 'proveAfter', index: -1 });
        if (this.doneTests.length === c.tests.length) {
          if (v >= c.liveV) this.provedAfter = true;
          else this.testerDeadSeen = true; // the learner must not trust the dead readings
        }
      }
      return;
    }
    const idx = c.tests.findIndex((p) => same(p, pair[0], pair[1]));
    if (idx < 0) {
      this.events.push({ t, pair, reading: v, kind: 'extra', index: -1 });
      this.warnings.push({ kind: 'extraTest', t, pair });
      return;
    }
    if (!this.isolated) return this.failWith('notIsolated', t, pairName(pair));
    if (!this.provedBefore) return this.failWith('notProvedBefore', t, pairName(pair));
    if (this.liveSeen) return this.failWith('ignoredLive', t, pairName(this.liveSeen.pair));
    if (this.doneTests.includes(idx)) {
      this.warnings.push({ kind: 'repeatTest', t, pair });
      this.events.push({ t, pair, reading: v, kind: 'dead', index: idx });
      return;
    }
    const expectedIdx = c.tests.findIndex((_, i) => !this.doneTests.includes(i));
    if (c.strictOrder && idx !== expectedIdx) return this.failWith('wrongOrder', t, `${pairName(pair)} / ${pairName(c.tests[expectedIdx])}`);
    this.doneTests.push(idx);
    const ev: TestEvent = { t, pair, reading: v, kind: 'dead', index: idx };
    this.events.push(ev);
    if (v >= c.liveV) this.liveSeen = ev;
  }

  private act(a: TesterAction, t: number) {
    const c = this.cfg;
    if (a === 'isolated') {
      this.isolated = true;
      return;
    }
    this.declared = a;
    if (a === 'declareLive') {
      if (this.liveSeen) this.finished = true; // correct: stop and report
      else this.failWith('wrongDeclare', t, 'live');
      return;
    }
    if (a === 'testerFaulty') {
      if (this.testerDeadSeen) this.finished = true; // correct: tester failed its re-prove
      else this.failWith('wrongDeclare', t, 'tester');
      return;
    }
    // declare dead
    if (this.liveSeen) return this.failWith('ignoredLive', t, pairName(this.liveSeen.pair));
    if (this.testerDeadSeen) return this.failWith('ignoredFaultyTester', t);
    if (!this.provedBefore) return this.failWith('notProvedBefore', t);
    const missing = c.tests.filter((_, i) => !this.doneTests.includes(i));
    if (missing.length) return this.failWith('skipped', t, missing.map(pairName).join(', '));
    if (!this.provedAfter) return this.failWith('notProvedAfter', t);
    this.finished = true;
  }

  done() {
    return this.finished;
  }

  step(): TesterLive['step'] {
    if (this.finished) return 'done';
    if (!this.isolated) return 'isolate';
    if (!this.provedBefore) return 'prove';
    if (this.doneTests.length < this.cfg.tests.length && !this.liveSeen) return 'test';
    if (!this.provedAfter && !this.liveSeen && !this.testerDeadSeen) return 'proveAfter';
    return 'declare';
  }

  live(): TesterLive {
    const s = this.step();
    const nextIdx = this.cfg.tests.findIndex((_, i) => !this.doneTests.includes(i));
    const nextPair: [number, number] | null = s === 'prove' || s === 'proveAfter' ? this.cfg.prove : s === 'test' && nextIdx >= 0 ? this.cfg.tests[nextIdx] : null;
    const prompt = this.fail ? 'failed' : s === 'declare' ? (this.liveSeen ? 'liveFound' : this.testerDeadSeen ? 'testerDead' : 'declare') : s;
    return {
      t: this.lastT,
      step: s,
      a: this.lastM?.a ?? 0,
      b: this.lastM?.b ?? 0,
      reading: this.lastM?.test && this.lastM.a && this.lastM.b ? this.lastReading : null,
      nextPair,
      done: [...this.doneTests],
      prompt,
      failed: this.fail?.kind ?? null,
      events: this.events,
    };
  }

  finish(): TesterResult {
    if (!this.finished && !this.fail) {
      // stopped without declaring: what was left undone
      const missing = this.cfg.tests.filter((_, i) => !this.doneTests.includes(i));
      if (!this.isolated) this.fail = { kind: 'notIsolated', t: this.lastT, detail: '' };
      else if (!this.provedBefore) this.fail = { kind: 'notProvedBefore', t: this.lastT, detail: '' };
      else if (missing.length && !this.liveSeen) this.fail = { kind: 'skipped', t: this.lastT, detail: missing.map(pairName).join(', ') };
      else if (!this.provedAfter && !this.liveSeen && !this.testerDeadSeen) this.fail = { kind: 'notProvedAfter', t: this.lastT, detail: '' };
      else this.fail = { kind: 'skipped', t: this.lastT, detail: 'declare' };
    }
    const pass = !this.fail;
    const steps = (this.isolated ? 1 : 0) + (this.provedBefore ? 1 : 0) + this.doneTests.length + (this.provedAfter ? 1 : 0);
    const overall = pass ? Math.max(60, 100 - 5 * this.warnings.length) : Math.min(40, 6 * steps);
    const verdicts: string[] = [pass ? 'pass' : 'fail'];
    if (this.fail) verdicts.push(this.fail.kind);
    if (pass && this.declared === 'declareLive') verdicts.push('recognisedLive');
    if (pass && this.declared === 'testerFaulty') verdicts.push('recognisedFaultyTester');
    return {
      trade: 'tester',
      overall,
      pass,
      fail: this.fail,
      events: this.events,
      warnings: this.warnings,
      verdicts,
      topFix: this.fail ? { key: 'ifix.' + this.fail.kind, detail: this.fail.detail } : this.warnings.length ? { key: 'ifix.extra' } : { key: 'ifix.none' },
      durationS: (this.lastT - (this.t0 ?? this.lastT)) / 1000,
      scenario: this.cfg.scenario,
    };
  }
}

/**
 * CoreFrame → TesterMeasure. The firmware reads probe A and probe B on alternate ticks; each keeps
 * its last value. A contact that reads 0 for 3 ticks in a row counts as lifted (DECISIONS D4).
 */
export class TesterInterpreter {
  private a = 0;
  private b = 0;
  private zeroA = 0;
  private zeroB = 0;
  pendingAction: TesterAction | undefined;
  push(f: { t: number; contactA: number; contactB: number; housingButton: boolean }): TesterMeasure {
    if (f.contactA) {
      this.a = f.contactA;
      this.zeroA = 0;
    } else if (++this.zeroA >= 3) this.a = 0;
    if (f.contactB) {
      this.b = f.contactB;
      this.zeroB = 0;
    } else if (++this.zeroB >= 3) this.b = 0;
    const m: TesterMeasure = { t: f.t, a: this.a, b: this.b, test: f.housingButton };
    if (this.pendingAction) {
      m.action = this.pendingAction;
      this.pendingAction = undefined;
    }
    return m;
  }
}
