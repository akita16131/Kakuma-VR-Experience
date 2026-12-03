import { PacketAssembler, type CoreFrame } from '../src/protocol/assembler';
import type { Delivery } from '../src/emulator/core-emulator';

export function framesOf(chunks: Delivery[]): CoreFrame[] {
  const frames: CoreFrame[] = [];
  const asm = new PacketAssembler((f) => frames.push(f));
  for (const c of chunks) asm.push(c.bytes, c.t);
  asm.flush();
  return frames;
}

export const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
export const std = (a: number[]) => {
  const m = mean(a);
  return Math.sqrt(mean(a.map((v) => (v - m) ** 2)));
};
