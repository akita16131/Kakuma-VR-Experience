import { recordSession, defaultLink } from '../src/emulator/core-emulator';
import { WeldPilot, weldProfile, type WeldProfile } from '../src/emulator/pilots';
import { defaultSensorConfig } from '../src/emulator/types';
import { WELDING_STANDARDS } from '../src/domain/welding/standards';
import { WeldInterpreter } from '../src/domain/welding/interpreter';
import { WeldingEngine } from '../src/domain/welding/engine';
import { makeWeldConfig, defaultSetup } from '../src/domain/welding/config';
import type { MachineSetup } from '../src/domain/welding/arc';
import { framesOf } from './helpers';

export function runWeld(over: Partial<WeldProfile> = {}, setup: MachineSetup = defaultSetup(), seed = 31, cfgOver: Parameters<typeof makeWeldConfig>[0] = {}) {
  const prof = weldProfile(WELDING_STANDARDS, setup, over);
  const pilot = new WeldPilot(prof);
  const { chunks } = recordSession(pilot, defaultSensorConfig(seed), defaultLink());
  const cfg = makeWeldConfig({ setup, joint: prof.joint, ...cfgOver });
  const interp = new WeldInterpreter(cfg.joint, cfg.webSide);
  const eng = new WeldingEngine(cfg);
  for (const f of framesOf(chunks)) eng.push(interp.push(f));
  return { result: eng.finish(), eng, chunks, pilot, cfg };
}
