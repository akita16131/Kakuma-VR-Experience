import { Housing } from '../protocol/packets';
import { TesterEngine, TesterInterpreter, makeTesterConfig, type TesterAction, type TesterConfig, type TesterLive, type TesterMeasure, type TesterResult } from '../domain/tester/procedure';
import { TesterPilot, testerSteps } from '../emulator/pilots';
import type { DemoProfile, ExerciseDefinition } from './types';
import { registerExercise } from './registry';
import type { Interp } from './attempt';

/** pairs the simulated learner tests, by profile */
function plan(cfg: TesterConfig, profile: DemoProfile): [number, number][] {
  const t = cfg.tests;
  if (profile === 'wrongOrder') return [cfg.prove, t[1], t[0], ...t.slice(2), cfg.prove];
  if (profile === 'skipStep') return [cfg.prove, ...t.slice(0, -1), cfg.prove];
  return [cfg.prove, ...t, cfg.prove];
}

function testerDef(id: string, procedure: 'single' | 'lighting', scenario: TesterConfig['scenario']): ExerciseDefinition<TesterConfig, TesterMeasure, TesterLive, TesterResult> {
  return {
    id,
    trade: 'tester',
    titleKey: `ex.${id}.title`,
    descKey: `ex.${id}.desc`,
    icon: 'tester',
    housing: Housing.Tester,
    station: 'desk',
    skills: scenario === 'normal' ? ['elec.prove', 'elec.isolation'] : ['elec.prove', 'elec.isolation', 'elec.recognise'],
    defaultConfig: () => makeTesterConfig(procedure, scenario),
    createInterpreter: () => {
      const it = new TesterInterpreter();
      const fn = ((f) => it.push(f)) as Interp<TesterMeasure>;
      fn.act = (a) => (it.pendingAction = a as TesterAction);
      return fn;
    },
    createEngine: (cfg) => new TesterEngine(cfg),
    demoProfiles: ['good', 'wrongOrder', 'skipStep'],
    demoPilot: (cfg, profile) => new TesterPilot(testerSteps(plan(cfg, profile))),
    demoScript: (cfg, profile, pilot) => {
      const end = (pilot.durationMs ?? 10000) - 600;
      // a wrong-circuit scenario: the first dead test reads 230 V; the right response is to stop
      if (cfg.scenario === 'wrongCircuit' && profile === 'good') return [{ atMs: 400, action: 'isolated' }, { atMs: 1000 + 2 * 2200 + 300, action: 'declareLive' }];
      return [
        { atMs: 400, action: 'isolated' },
        { atMs: end, action: 'declareDead' },
      ];
    },
  };
}

export const TESTER_SINGLE = testerDef('iso-single', 'single', 'normal');
export const TESTER_LIGHTING = testerDef('iso-lighting', 'lighting', 'normal');
export const TESTER_FAULT = testerDef('iso-fault', 'single', 'wrongCircuit');
registerExercise(TESTER_SINGLE);
registerExercise(TESTER_LIGHTING);
registerExercise(TESTER_FAULT);
