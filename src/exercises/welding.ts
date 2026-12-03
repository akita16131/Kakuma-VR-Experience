import { Housing } from '../protocol/packets';
import { WeldInterpreter } from '../domain/welding/interpreter';
import { WeldingEngine, type WeldLive, type WeldResult } from '../domain/welding/engine';
import { makeWeldConfig, resolveBands, type WeldConfig, type WeldMeasure } from '../domain/welding/config';
import { WELDING_STANDARDS, type WeldingStandards } from '../domain/welding/standards';
import { WeldPilot, weldProfile } from '../emulator/pilots';
import { DEFAULT_FLOW_CAL } from '../domain/welding/travel';
import { rodStartProtrusion } from '../domain/welding/arc';
import type { DemoProfile, ExerciseDefinition, ExerciseEngine } from './types';

/** Instructor-edited standards (set by the store at start-up); defaults to the bundled file. */
let currentStd: WeldingStandards = WELDING_STANDARDS;
export function setWeldingStandards(s: WeldingStandards) {
  currentStd = s;
}
export function getWeldingStandards() {
  return currentStd;
}

class WeldEngineAdapter implements ExerciseEngine<WeldMeasure, WeldLive, WeldResult> {
  eng: WeldingEngine;
  constructor(cfg: WeldConfig) {
    this.eng = new WeldingEngine(cfg);
  }
  push(m: WeldMeasure) {
    this.eng.push(m);
  }
  live() {
    return this.eng.live();
  }
  finish() {
    return this.eng.finish();
  }
  done() {
    const e = this.eng;
    return e.state === 'finished' || (e.events.some((x) => x.kind === 'lengthReached') && e.state !== 'lit' && e.state !== 'contact');
  }
}

function weldDef(id: string, joint: 'fillet' | 'plate'): ExerciseDefinition<WeldConfig, WeldMeasure, WeldLive, WeldResult> {
  return {
    id,
    trade: 'welding',
    titleKey: `ex.${id}.title`,
    descKey: `ex.${id}.desc`,
    icon: joint === 'fillet' ? 'tjoint' : 'plate',
    housing: Housing.Weld,
    station: joint === 'fillet' ? 'tcoupon' : 'plate',
    skills: joint === 'fillet' ? ['weld.setup', 'weld.strike', 'weld.arcLength', 'weld.travel', 'weld.angles', 'weld.fillet'] : ['weld.setup', 'weld.strike', 'weld.arcLength', 'weld.travel', 'weld.angles'],
    defaultConfig: () => makeWeldConfig({ joint, std: currentStd }),
    createInterpreter: (cfg, cal) => {
      const it = new WeldInterpreter(cfg.joint, cfg.webSide, cal.flow ?? DEFAULT_FLOW_CAL);
      return (f) => it.push(f);
    },
    createEngine: (cfg) => new WeldEngineAdapter(cfg),
    demoProfiles: ['good', 'fast', 'arcLong', 'angle', 'breaks'],
    demoPilot: (cfg, profile, seed) => {
      const over =
        profile === 'fast'
          ? { speed: 6.8 }
          : profile === 'arcLong'
            ? { arcLen: parseFloat(cfg.setup.diameter) * 1.75 }
            : profile === 'angle'
              ? { work: joint === 'fillet' ? 31 : 72, travel: -8 }
              : profile === 'breaks'
                ? { breaks: [{ atX: 90, durS: 1.2 }, { atX: 130, durS: 1.2 }] }
                : {};
      return new WeldPilot(weldProfile(cfg.std, cfg.setup, { joint, seed, rodStart: cfg.rodStartMm, ...over }));
    },
    revive: (cfg) => {
      const std = currentStd;
      const c = { ...cfg, std };
      // bands are kept as saved (instructor tolerances at the time of the attempt)
      if (!c.bands) c.bands = resolveBands(std, c.setup, c.joint);
      if (!c.rodStartMm) c.rodStartMm = rodStartProtrusion(std, c.setup);
      return c;
    },
  };
}

export const WELD_TEE = weldDef('weld-tee', 'fillet');
export const WELD_PLATE = weldDef('weld-plate', 'plate');

/** Strip the standards object before saving a config (it is large and re-attached on load). */
export function serialiseWeldConfig(cfg: WeldConfig): Omit<WeldConfig, 'std'> {
  const { std: _s, ...rest } = cfg;
  return rest;
}

export type { DemoProfile };
