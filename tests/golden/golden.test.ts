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

const DIR = join(__dirname, 'fixtures');
const record = process.env.RECORD_GOLDEN === '1';

function fixture(s: GoldenScenario): RecordedChunk[] {
  const f = join(DIR, `${s.name}.kkr.gz`);
  if (record || !existsSync(f)) {
    const { chunks } = recordSession(s.pilot(), defaultSensorConfig(s.seed), defaultLink());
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
      expect(frames.length).toBeGreaterThan(200);
      let verdicts: string[];
      if (s.trade === 'welding') {
        const cfg = s.weldCfg!();
        const interp = new WeldInterpreter(cfg.joint, cfg.webSide);
        const eng = new WeldingEngine(cfg);
        for (const f of frames) eng.push(interp.push(f));
        verdicts = eng.finish().verdicts;
      } else {
        verdicts = runTradeScenario(s, frames);
      }
      for (const v of s.expect) expect(verdicts).toContain(v);
      for (const v of s.absent ?? []) expect(verdicts).not.toContain(v);
    });
  }
});
