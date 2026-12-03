import '../../src/exercises/all';
import type { CoreFrame } from '../../src/protocol/assembler';
import { exerciseById } from '../../src/exercises/registry';
import type { Interp } from '../../src/exercises/attempt';
import { WELD_SCENARIOS, type GoldenScenario } from './scenarios';
import type { DemoProfile } from '../../src/exercises/types';

/** torque and isolation scenarios run closed-loop (the app's commands go back to the core) */
const trade = (name: string, exerciseId: string, profile: DemoProfile, expectV: string[], absent: string[] = []): GoldenScenario => {
  const def = exerciseById(exerciseId)!;
  return {
    name,
    trade: def.trade as 'torque' | 'tester',
    seed: 7,
    pilot: () => def.demoPilot!(def.defaultConfig(), profile, 5),
    expect: expectV,
    absent,
    extra: { exerciseId, profile },
  };
};

export const TRADE_SCENARIOS: GoldenScenario[] = [
  trade('torque-good', 'torque-wheel', 'good', ['good'], ['overTorque', 'wrongOrder', 'jerky']),
  trade('torque-over', 'torque-wheel', 'overTorque', ['overTorque'], ['good']),
  trade('torque-jerky', 'torque-wheel', 'jerky', ['jerky'], ['good']),
  trade('torque-wrong-order', 'torque-wheel', 'wrongOrder', ['wrongOrder'], ['good']),
  trade('torque-angle-good', 'torque-angle', 'good', ['good'], ['angleShort', 'angleOver']),
  trade('iso-good', 'iso-single', 'good', ['pass'], ['fail']),
  trade('iso-wrong-order', 'iso-single', 'wrongOrder', ['fail', 'wrongOrder'], ['pass']),
  trade('iso-skipped', 'iso-single', 'skipStep', ['fail', 'skipped'], ['pass']),
  trade('iso-live-found', 'iso-fault', 'good', ['pass', 'recognisedLive']),
];

export const ALL_SCENARIOS: GoldenScenario[] = [...WELD_SCENARIOS, ...TRADE_SCENARIOS];

/** Replay recorded frames through the trade's interpreter and engine; on-screen actions replayed from the script. */
export function runTradeScenario(s: GoldenScenario, frames: CoreFrame[], script: { atMs: number; action: string }[] = []): string[] {
  const def = exerciseById((s.extra as { exerciseId: string }).exerciseId)!;
  const cfg = def.defaultConfig();
  const interp = def.createInterpreter(cfg, {}) as Interp<unknown>;
  const eng = def.createEngine(cfg);
  const pending = [...script];
  for (const f of frames) {
    while (pending.length && pending[0].atMs <= f.t) interp.act?.(pending.shift()!.action);
    const m = interp(f);
    if (m) eng.push(m);
  }
  return eng.finish().verdicts;
}
