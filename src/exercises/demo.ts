/**
 * Simulated demo class: runs scripted learners through the emulator (real packets, real parser,
 * real engines) and stores the attempts, every one labelled simulated. For showing the dashboards
 * before any learner has used the trainer. Never mixed with real data without the label.
 */
import { recordSession, defaultLink } from '../emulator/core-emulator';
import { defaultSensorConfig } from '../emulator/types';
import { PacketAssembler } from '../protocol/assembler';
import { encodeCommand } from '../protocol/packets';
import { exercises } from './registry';
import type { DemoProfile } from './types';
import { db, uid } from '../store/db';
import { SCHEMA, type AttemptRecord, type Learner } from '../store/types';
import { tradeUi } from '../ui/trades';
import { compact } from '../ui/pages/train';

const PEOPLE: { name: string; skill: DemoProfile[] }[] = [
  { name: 'Demo A (simulated)', skill: ['fast', 'good', 'good'] },
  { name: 'Demo B (simulated)', skill: ['arcLong', 'angle', 'good'] },
  { name: 'Demo C (simulated)', skill: ['breaks', 'arcLong', 'fast'] },
];

export async function createDemoClass(onProgress?: (done: number, total: number) => void) {
  const defs = exercises().filter((d) => d.demoPilot && d.demoProfiles);
  const total = PEOPLE.length * defs.length * 3;
  let done = 0;
  for (const p of PEOPLE) {
    const learner: Learner = { id: uid(), name: p.name, createdAt: Date.now(), simulated: true };
    await db.saveLearner(learner);
    for (const def of defs) {
      for (let i = 0; i < p.skill.length; i++) {
        const prof = def.demoProfiles!.includes(p.skill[i]) ? p.skill[i] : def.demoProfiles![i % def.demoProfiles!.length];
        const cfg = def.defaultConfig();
        const pilot = def.demoPilot!(cfg, prof, 1000 + done * 7);
        const cmds = (def.startCommands?.(cfg) ?? []).map((c) => ({ atMs: 600, bytes: encodeCommand(c) }));
        const { chunks } = recordSession(pilot, defaultSensorConfig(50 + done), defaultLink(), undefined, cmds);
        const interp = def.createInterpreter(cfg, {});
        const eng = def.createEngine(cfg);
        const measures: unknown[] = [];
        const asm = new PacketAssembler((f) => {
          const m = interp(f);
          if (m) {
            measures.push(m);
            eng.push(m);
          }
        });
        for (const c of chunks) asm.push(c.bytes, c.t);
        asm.flush();
        const start = Date.now() - (p.skill.length - i) * 86400000 - Math.floor(Math.random() * 3600000);
        const rec: AttemptRecord = {
          id: uid(),
          learnerId: learner.id,
          exerciseId: def.id,
          trade: def.trade,
          config: tradeUi(def.trade).serialise(cfg),
          inputKind: 'emulator',
          inputClass: 'hardware',
          simulated: true,
          deviceName: 'KAKUMA-CORE-EMU1',
          startedAt: start,
          endedAt: start + (pilot.durationMs ?? 60000),
          measures: compact(measures),
          result: eng.finish(),
          appVersion: __APP_VERSION__,
          schema: SCHEMA,
        };
        await db.saveAttempt(rec);
        onProgress?.(++done, total);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  }
}
