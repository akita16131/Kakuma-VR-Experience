import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { recordSession, defaultLink } from '../../src/emulator/core-emulator';
import { defaultSensorConfig } from '../../src/emulator/types';
import { packRecording, unpackRecording, type RecordedChunk } from '../../src/input/types';
import { ReplaySource } from '../../src/input/sources';
import { WeldInterpreter } from '../../src/domain/welding/interpreter';
import { WeldingEngine } from '../../src/domain/welding/engine';
import type { CoreFrame } from '../../src/protocol/assembler';
import { ALL_SCENARIOS, runTradeScenario } from './runners';
import type { GoldenScenario } from './scenarios';
import { exerciseById } from '../../src/exercises/registry';
import { simulateAttempt } from '../../src/exercises/simulate';
import type { DemoProfile } from '../../src/exercises/types';

const DIR = join(__dirname, 'fixtures');
const record = process.env.RECORD_GOLDEN === '1';

/** on-screen actions of a scripted session (tester), stored next to the bytes */
function scriptOf(s: GoldenScenario): { atMs: number; action: string }[] {
  const f = join(DIR, `${s.name}.script.json`);
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : [];
}

function fixture(s: GoldenScenario): RecordedChunk[] {
  const f = join(DIR, `${s.name}.kkr.gz`);
  if (record || !existsSync(f)) {
    let chunks;
    if (s.trade === 'welding') chunks = recordSession(s.pilot(), defaultSensorConfig(s.seed), defaultLink()).chunks;
    else {
      // closed loop: the app's commands (click targets) go back to the emulated core
      const { exerciseId, profile } = s.extra as { exerciseId: string; profile: DemoProfile };
      const def = exerciseById(exerciseId)!;
      const cfg = def.defaultConfig();
      const pilot = s.pilot();
      const script = def.demoScript?.(cfg, profile, pilot) ?? [];
      const r = simulateAttempt(def, cfg, pilot, script, defaultSensorConfig(s.seed));
      chunks = r.chunks;
      // actions are stored relative to the session clock of the recording
      writeFileSync(join(DIR, `${s.name}.script.json`), JSON.stringify(script));
    }
    writeFileSync(f, gzipSync(packRecording(chunks), { level: 9 }));
  }
  return unpackRecording(new Uint8Array(gunzipSync(readFileSync(f))));
}

export function framesFromFixture(s: GoldenScenario): CoreFrame[] {
  const rep = new ReplaySource(fixture(s), true);
  const frames: CoreFrame[] = [];
  rep.onFrame((f) => frames.push(f));
  rep.drain();
  return frames;
}

describe('golden sessions (recorded emulator bytes → parser → interpreter → engine)', () => {
  for (const s of ALL_SCENARIOS) {
    it(`${s.name}: ${s.expect.join(', ')}`, () => {
      const frames = framesFromFixture(s);
      expect(frames.length).toBeGreaterThan(100); // a failed procedure can end after a few seconds
      let verdicts: string[];
      if (s.trade === 'welding') {
        const cfg = s.weldCfg!();
        const interp = new WeldInterpreter(cfg.joint, cfg.webSide);
        const eng = new WeldingEngine(cfg);
        for (const f of frames) eng.push(interp.push(f));
        verdicts = eng.finish().verdicts;
      } else {
        verdicts = runTradeScenario(s, frames, scriptOf(s));
      }
      for (const v of s.expect) expect(verdicts).toContain(v);
      for (const v of s.absent ?? []) expect(verdicts).not.toContain(v);
    });
  }
});
