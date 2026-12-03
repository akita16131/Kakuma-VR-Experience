import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  Housing,
  clamp16,
  decodeChunk,
  decodeCommand,
  decodePacket,
  encodeA,
  encodeB,
  encodeCommand,
  firmwareCommandView,
  housingFromMv,
  ladderIndex,
  type Command,
} from '../../src/protocol/packets';
import { PacketAssembler, type CoreFrame } from '../../src/protocol/assembler';

const hex = (s: string) => Uint8Array.from(s.replace(/\s+/g, '').match(/../g)!.map((h) => parseInt(h, 16)));

/**
 * Fixtures built by hand from the firmware's sendPackets():
 *   a[0]=0xA1 a[1]=seq put16(a,2,q0*1e4) … put16(a,16,wVert*10) a[18]=flags a[19]=housing
 *   b[0]=0xB2 b[1]=seq memcpy(&b[2], &cNm, 4) put16(b,6,turn*10) b[8]=cA b[9]=cB put16(b,10,vbat)
 *   put16(b,12,bus) put16(b,14,speed) put16(b,16,travel*10) put16(b,18,side*10)
 * put16 writes the low byte first.
 */
describe('packet A fixture', () => {
  // seq 7, level core (q = 1,0,0,0 → 10000 = 0x2710), dist 312 mm (0x0138), flow +5 / −3,
  // wVert −12.3 deg/s → −123 = 0xFF85, flags dist|flow|ble = 0x13, housing welding
  const bytes = hex('A1 07 1027 0000 0000 0000 3801 0500 FDFF 85FF 13 01');
  it('decodes', () => {
    const p = decodePacket(bytes)!;
    expect(p).toEqual({ type: 0xa1, seq: 7, q0: 10000, q1: 0, q2: 0, q3: 0, distMm: 312, flowX: 5, flowY: -3, wVert10: -123, flags: 0x13, housing: 1 });
  });
  it('encodes to the same bytes', () => {
    const p = decodePacket(bytes)!;
    expect(encodeA(p as never)).toEqual(bytes);
  });
});

describe('packet B fixture', () => {
  // seq 7, torque 24.57 N·m → 2457 cNm = 0x00000999 (int32 LE), turn −45.0° → −450 = 0xFE3E,
  // contacts 3 and 0, vbat 3912 (0x0F48), bus 819 (0x0333), speed 4 mm/s, travel +10.4° → 104,
  // side −45.2° → −452 = 0xFE3C
  const bytes = hex('B2 07 99090000 3EFE 03 00 480F 3303 0400 6800 3CFE');
  it('decodes', () => {
    expect(decodePacket(bytes)).toEqual({ type: 0xb2, seq: 7, torqueCNm: 2457, turn10: -450, contactA: 3, contactB: 0, vbatMv: 3912, busMv: 819, speedMmS: 4, travel10: 104, side10: -452 });
  });
  it('round-trips', () => {
    expect(encodeB(decodePacket(bytes) as never)).toEqual(bytes);
  });
  it('handles negative torque (int32 two’s complement)', () => {
    const b = encodeB({ seq: 0, torqueCNm: -150000, turn10: 0, contactA: 0, contactB: 0, vbatMv: 0, busMv: 0, speedMmS: 0, travel10: 0, side10: 0 });
    expect(Array.from(b.slice(2, 6))).toEqual([0x10, 0xb6, 0xfd, 0xff]) // -150000 = 0xFFFDB610;
    expect((decodePacket(b) as { torqueCNm: number }).torqueCNm).toBe(-150000);
  });
});

describe('clamp16 matches (int16_t)constrain(v,-32767,32767)', () => {
  it('truncates toward zero', () => {
    expect(clamp16(3.99)).toBe(3);
    expect(clamp16(-3.99)).toBe(-3);
    expect(clamp16(1e9)).toBe(32767);
    expect(clamp16(-1e9)).toBe(-32767);
    expect(clamp16(NaN)).toBe(0);
  });
});

describe('round trip property', () => {
  const i16 = fc.integer({ min: -32768, max: 32767 });
  const u8 = fc.integer({ min: 0, max: 255 });
  it('A packets', () => {
    fc.assert(
      fc.property(u8, i16, i16, i16, i16, i16, i16, i16, i16, u8, u8, (seq, q0, q1, q2, q3, d, fx, fy, w, fl, h) => {
        const p = { seq, q0, q1, q2, q3, distMm: d, flowX: fx, flowY: fy, wVert10: w, flags: fl, housing: h };
        expect(decodePacket(encodeA(p))).toEqual({ type: 0xa1, ...p });
      }),
    );
  });
  it('B packets', () => {
    fc.assert(
      fc.property(u8, fc.integer({ min: -2147483648, max: 2147483647 }), i16, u8, u8, i16, i16, i16, i16, i16, (seq, tq, tu, ca, cb, vb, bus, sp, tr, si) => {
        const p = { seq, torqueCNm: tq, turn10: tu, contactA: ca, contactB: cb, vbatMv: vb, busMv: bus, speedMmS: sp, travel10: tr, side10: si };
        expect(decodePacket(encodeB(p))).toEqual({ type: 0xb2, ...p });
      }),
    );
  });
});

describe('chunks', () => {
  it('splits a 40-byte WebSocket message into A and B', () => {
    const a = encodeA({ seq: 1, q0: 10000, q1: 0, q2: 0, q3: 0, distMm: 0, flowX: 0, flowY: 0, wVert10: 0, flags: 0, housing: 0 });
    const b = encodeB({ seq: 1, torqueCNm: 0, turn10: 0, contactA: 0, contactB: 0, vbatMv: 4000, busMv: 3300, speedMmS: 0, travel10: 0, side10: 0 });
    const ab = new Uint8Array(40);
    ab.set(a);
    ab.set(b, 20);
    const r = decodeChunk(ab);
    expect(r.packets.map((p) => p.type)).toEqual([0xa1, 0xb2]);
    expect(r.badBytes).toBe(0);
  });
  it('rejects unknown types and stray bytes', () => {
    const junk = new Uint8Array(45);
    junk[0] = 0x55;
    expect(decodeChunk(junk)).toEqual({ packets: [], badBytes: 45 });
  });
});

describe('commands (CmdCb::onWrite view)', () => {
  it('Q 25.0 is "Q" + float32 LE', () => {
    // 25.0f = 0x41C80000 → bytes 00 00 C8 41
    expect(Array.from(encodeCommand({ c: 'Q', nm: 25 }))).toEqual([0x51, 0x00, 0x00, 0xc8, 0x41]);
  });
  it('k 150 mm', () => {
    expect(Array.from(encodeCommand({ c: 'k', mm: 150 }))).toEqual([0x6b, 0x00, 0x00, 0x16, 0x43]);
  });
  it('H is uint16 LE, S is a bit mask, bare letters have no argument', () => {
    expect(Array.from(encodeCommand({ c: 'H', ms: 300 }))).toEqual([0x48, 0x2c, 0x01]);
    expect(Array.from(encodeCommand({ c: 'S', invertX: true, invertY: false }))).toEqual([0x53, 1]);
    expect(Array.from(encodeCommand({ c: 'Z' }))).toEqual([0x5a]);
  });
  it('the firmware sees missing argument bytes as zero', () => {
    const v = firmwareCommandView(Uint8Array.of(0x48, 0x2c))!;
    expect(v.c).toBe('H');
    expect(Array.from(v.arg)).toEqual([0x2c, 0, 0, 0]);
  });
  it('round-trips every command', () => {
    const cmds: Command[] = [
      { c: 'Z' }, { c: 'T' }, { c: 'C', kg: 5 }, { c: 'A', m: 0.195 }, { c: 'Q', nm: 24.5 }, { c: 'M' }, { c: 'K' }, { c: 'k', mm: 150 },
      { c: 'S', invertX: false, invertY: true }, { c: 'H', ms: 1200 },
    ];
    for (const c of cmds) {
      const back = decodeCommand(encodeCommand(c))!;
      expect(back.c).toBe(c.c);
      if ('kg' in c) expect((back as { kg: number }).kg).toBeCloseTo(c.kg, 5);
      if ('m' in c) expect((back as { m: number }).m).toBeCloseTo(c.m, 5);
    }
  });
});

describe('ladders (firmware ladderIndex / detectHousing)', () => {
  it('maps schematic voltages to indices', () => {
    expect([300, 595, 819, 1055, 1336, 1650, 1980, 2269].map(ladderIndex)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(ladderIndex(3300)).toBe(0);
    expect(ladderIndex(410)).toBe(1); // within ±110
    expect(ladderIndex(450)).toBe(0); // between rungs
  });
  it('identifies housings', () => {
    expect(housingFromMv(595)).toBe(Housing.Weld);
    expect(housingFromMv(1650)).toBe(Housing.Torque);
    expect(housingFromMv(2269)).toBe(Housing.Tester);
    expect(housingFromMv(3150)).toBe(Housing.None);
  });
});

describe('PacketAssembler', () => {
  const A = (seq: number) => encodeA({ seq, q0: 10000, q1: 0, q2: 0, q3: 0, distMm: 100, flowX: 2, flowY: 0, wVert10: 0, flags: 1, housing: 1 });
  const B = (seq: number) => encodeB({ seq, torqueCNm: 100, turn10: 0, contactA: 0, contactB: 0, vbatMv: 3900, busMv: 3300, speedMmS: 3, travel10: 0, side10: 0 });
  it('pairs A and B, counts sequence gaps and partial ticks, wraps at 256', () => {
    const frames: CoreFrame[] = [];
    const asm = new PacketAssembler((f) => frames.push(f));
    asm.push(A(254), 0);
    asm.push(B(254), 0);
    asm.push(A(255), 20);
    asm.push(B(255), 20);
    // tick 0 lost entirely, tick 1: B lost
    asm.push(A(1), 60);
    asm.push(A(2), 80);
    asm.push(B(2), 80);
    asm.flush();
    expect(frames.map((f) => f.seq)).toEqual([254, 255, 1, 2]);
    expect(frames.map((f) => f.lost)).toEqual([0, 0, 1, 0]);
    expect(frames[2].hasB).toBe(false);
    expect(frames[2].torqueNm).toBe(1); // carried over from the previous B
    expect(asm.stats.lostTicks).toBe(1);
    expect(asm.stats.partial).toBe(1);
  });
  it('a B without its A gives zero flow for that tick', () => {
    const frames: CoreFrame[] = [];
    const asm = new PacketAssembler((f) => frames.push(f));
    asm.push(A(1), 0);
    asm.push(B(1), 0);
    asm.push(B(2), 20);
    expect(frames[1].hasA).toBe(false);
    expect(frames[1].flowX).toBe(0);
  });
});
