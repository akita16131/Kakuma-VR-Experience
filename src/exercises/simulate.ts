/**
 * Closed-loop simulation of one attempt: emulator (real packets) → assembler → interpreter →
 * engine, with the engine's commands written back to the emulated core, as a live attempt does.
 * Used by the simulated demo class and by the golden-session recorder.
 */
import { CoreEmulator, defaultLink, type Delivery } from '../emulator/core-emulator';
import { defaultSensorConfig, type Pilot, type SensorConfig } from '../emulator/types';
import { PacketAssembler } from '../protocol/assembler';
import { encodeCommand } from '../protocol/packets';
import type { AnyExercise } from './registry';
import type { Interp } from './attempt';

export function simulateAttempt(def: AnyExercise, cfg: unknown, pilot: Pilot, script: { atMs: number; action: string }[] = [], sensors: SensorConfig = defaultSensorConfig(7)) {
  const emu = new CoreEmulator(pilot, sensors, defaultLink());
  const interp = def.createInterpreter(cfg, {}) as Interp<unknown>;
  const eng = def.createEngine(cfg);
  const measures: unknown[] = [];
  const chunks: Delivery[] = [];
  const pending = [...script].sort((a, b) => a.atMs - b.atMs);
  // commands go out one per 60 ms, like the app's send queue (the firmware has one command slot)
  const outbox: Uint8Array[] = [];
  const asm = new PacketAssembler((f) => {
    while (pending.length && pending[0].atMs <= f.t) interp.act?.(pending.shift()!.action);
    const m = interp(f);
    if (!m) return;
    measures.push(m);
    eng.push(m);
    for (const c of eng.commands?.() ?? []) outbox.push(encodeCommand(c));
  });
  emu.boot();
  for (const c of def.startCommands?.(cfg) ?? []) outbox.push(encodeCommand(c));
  const end = () => pilot.durationMs ?? 60000;
  for (let t = 300; t < end() && t < 600_000; t += 60) {
    // like the app's queue: the next command only after the core's loop() consumed the last one
    if (outbox.length && !emu.fw.pendingCmd) emu.write(outbox.shift()!);
    emu.runUntil(t + 60);
    for (const d of emu.take(emu.nowMs)) {
      chunks.push(d);
      asm.push(d.bytes, d.t);
    }
    if (eng.done()) break;
  }
  asm.flush();
  return { measures, result: eng.finish(), chunks, script, emu };
}
