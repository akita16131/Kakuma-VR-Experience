import { describe, expect, it } from 'vitest';
import { EmulatorSource, ReplaySource } from '../../src/input/sources';
import { packRecording, unpackRecording } from '../../src/input/types';
import { IdlePilot } from '../../src/emulator/pilots';
import { defaultSensorConfig } from '../../src/emulator/types';
import { Housing } from '../../src/protocol/packets';
import type { CoreFrame } from '../../src/protocol/assembler';

describe('EmulatorSource → ReplaySource', () => {
  it('records real packets, replays them into identical frames, and takes commands', async () => {
    const src = new EmulatorSource(new IdlePilot([{ atMs: 0, housing: Housing.Torque }], 'hub'), defaultSensorConfig(3));
    const live: CoreFrame[] = [];
    src.onFrame((f) => live.push(f));
    await src.connect();
    src.startRecording();
    src.advance(2000);
    expect(await src.send({ c: 'Q', nm: 12.5 })).toBe(true);
    src.advance(1000);
    const rec = src.stopRecording();
    await src.disconnect();
    expect(src.emu.fw.targetNm).toBeCloseTo(12.5, 5);
    expect(live.length).toBeGreaterThan(130);
    expect(live.every((f) => f.housing === Housing.Torque)).toBe(true);

    const back = unpackRecording(packRecording(rec));
    expect(back.length).toBe(rec.length);
    const rep = new ReplaySource(back, true);
    const replayed: CoreFrame[] = [];
    rep.onFrame((f) => replayed.push(f));
    rep.drain();
    // compare complete A+B ticks (the replay also flushes a final A still waiting for its B)
    const full = (a: CoreFrame[]) => a.filter((f) => f.hasA && f.hasB).map((f) => f.seq);
    const r = full(replayed);
    expect(r.length).toBeGreaterThan(100);
    expect(full(live).slice(-r.length)).toEqual(r);
    expect(await rep.send({ c: 'Z' })).toBe(false);
  });
});
