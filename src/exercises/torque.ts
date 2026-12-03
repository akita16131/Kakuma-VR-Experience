import { Housing } from '../protocol/packets';
import { TorqueEngine, makeTorqueConfig, torqueMeasure, type TorqueConfig, type TorqueLive, type TorqueMeasure, type TorqueResult } from '../domain/torque/engine';
import { TorquePilot, torqueProfile } from '../emulator/pilots';
import type { ExerciseDefinition } from './types';
import { registerExercise } from './registry';

function torqueDef(id: string, jobId: string): ExerciseDefinition<TorqueConfig, TorqueMeasure, TorqueLive, TorqueResult> {
  return {
    id,
    trade: 'torque',
    titleKey: `ex.${id}.title`,
    descKey: `ex.${id}.desc`,
    icon: 'hub',
    housing: Housing.Torque,
    station: 'hub',
    skills: jobId === 'angle' ? ['torque.sequence', 'torque.value', 'torque.technique', 'torque.angle'] : ['torque.sequence', 'torque.value', 'torque.technique'],
    defaultConfig: () => makeTorqueConfig(jobId),
    createInterpreter: () => (f) => torqueMeasure(f),
    createEngine: (cfg) => new TorqueEngine(cfg),
    // first-pass click target and a zeroed turn angle
    startCommands: (cfg) => [{ c: 'Q', nm: cfg.targetNm * cfg.passFractions[0] }, { c: 'M' }],
    demoProfiles: ['good', 'overTorque', 'jerky', 'wrongOrder'],
    demoPilot: (cfg, profile, seed) =>
      new TorquePilot(
        torqueProfile({
          seed,
          passes: cfg.passFractions.map((f) => cfg.targetNm * f),
          angleDeg: cfg.angleDeg || undefined,
          rateNmS: cfg.targetNm * 0.4,
          ...(profile === 'overTorque' ? { overshoot: 1.3 } : {}),
          ...(profile === 'jerky' ? { style: 'jerky' as const, rateNmS: cfg.targetNm * 1.2, finalFactor: 0.9 } : {}),
          ...(profile === 'wrongOrder' ? { sequence: [1, 2, 3, 4, 5] } : {}),
        }),
      ),
  };
}

export const TORQUE_WHEEL = torqueDef('torque-wheel', 'lc-alloy');
export const TORQUE_ANGLE = torqueDef('torque-angle', 'angle');
registerExercise(TORQUE_WHEEL);
registerExercise(TORQUE_ANGLE);
