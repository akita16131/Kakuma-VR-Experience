/**
 * Byte layout of the Kakuma core stream and commands.
 * Transcribed from reference/build-pack/firmware/KakumaTrainerCore/KakumaTrainerCore.ino
 * (sendPackets, handleCommand, CmdCb::onWrite). See docs/protocol.md.
 */

export const PACKET_LEN = 20;
export const TYPE_A = 0xa1;
export const TYPE_B = 0xb2;

export const BLE_SERVICE_UUID = '6e4a0001-7d3c-4b2a-9f00-4b414b554d41';
export const BLE_DATA_UUID = '6e4a0002-7d3c-4b2a-9f00-4b414b554d41';
export const BLE_CMD_UUID = '6e4a0003-7d3c-4b2a-9f00-4b414b554d41';
export const BLE_NAME_PREFIX = 'KAKUMA-CORE-';
export const WIFI_SSID_PREFIX = 'KAKUMA-';

export enum Housing {
  None = 0,
  Weld = 1,
  Torque = 2,
  Tester = 3,
}

export const FLAG_DIST_VALID = 1;
export const FLAG_FLOW_VALID = 2;
export const FLAG_CORE_BUTTON = 4;
export const FLAG_HOUSING_BUTTON = 8;
export const FLAG_BLE_CONNECTED = 16;
export const FLAG_CLICKED = 32;

/** Raw integer fields of packet A, exactly as on the wire. */
export interface PacketA {
  type: typeof TYPE_A;
  seq: number;
  q0: number; // ×10000
  q1: number;
  q2: number;
  q3: number;
  distMm: number; // 0 = invalid
  flowX: number; // counts this tick
  flowY: number;
  wVert10: number; // deg/s ×10
  flags: number;
  housing: number;
}

/** Raw integer fields of packet B, exactly as on the wire. */
export interface PacketB {
  type: typeof TYPE_B;
  seq: number;
  torqueCNm: number; // N·m ×100 (int32)
  turn10: number; // deg ×10
  contactA: number;
  contactB: number;
  vbatMv: number;
  busMv: number;
  speedMmS: number; // integer mm/s
  travel10: number; // deg ×10
  side10: number; // deg ×10
}

export type Packet = PacketA | PacketB;

/** C `(int16_t)constrain(v, -32767, 32767)`: clamp then truncate toward zero. */
export function clamp16(v: number): number {
  if (Number.isNaN(v)) return 0;
  const c = Math.min(32767, Math.max(-32767, v));
  return Math.trunc(c);
}

/** C `(int32_t)v` for values in range: truncate toward zero. */
export function toInt32(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.trunc(Math.max(-2147483648, Math.min(2147483647, v)));
}

/** C `(int16_t)` cast of an integer (wraps modulo 2^16). */
export function wrapInt16(v: number): number {
  return ((Math.trunc(v) << 16) >> 16);
}

function put16(b: Uint8Array, i: number, v: number) {
  b[i] = v & 0xff;
  b[i + 1] = (v >> 8) & 0xff;
}
function get16(b: Uint8Array, i: number): number {
  return ((b[i] | (b[i + 1] << 8)) << 16) >> 16;
}

export function encodeA(p: Omit<PacketA, 'type'>): Uint8Array {
  const a = new Uint8Array(PACKET_LEN);
  a[0] = TYPE_A;
  a[1] = p.seq & 0xff;
  put16(a, 2, p.q0);
  put16(a, 4, p.q1);
  put16(a, 6, p.q2);
  put16(a, 8, p.q3);
  put16(a, 10, p.distMm);
  put16(a, 12, p.flowX);
  put16(a, 14, p.flowY);
  put16(a, 16, p.wVert10);
  a[18] = p.flags & 0xff;
  a[19] = p.housing & 0xff;
  return a;
}

export function encodeB(p: Omit<PacketB, 'type'>): Uint8Array {
  const b = new Uint8Array(PACKET_LEN);
  b[0] = TYPE_B;
  b[1] = p.seq & 0xff;
  new DataView(b.buffer).setInt32(2, p.torqueCNm, true);
  put16(b, 6, p.turn10);
  b[8] = p.contactA & 0xff;
  b[9] = p.contactB & 0xff;
  put16(b, 10, p.vbatMv);
  put16(b, 12, p.busMv);
  put16(b, 14, p.speedMmS);
  put16(b, 16, p.travel10);
  put16(b, 18, p.side10);
  return b;
}

export function decodePacket(b: Uint8Array, offset = 0): Packet | null {
  if (b.length - offset < PACKET_LEN) return null;
  const v = b.subarray(offset, offset + PACKET_LEN);
  if (v[0] === TYPE_A) {
    return {
      type: TYPE_A,
      seq: v[1],
      q0: get16(v, 2),
      q1: get16(v, 4),
      q2: get16(v, 6),
      q3: get16(v, 8),
      distMm: get16(v, 10),
      flowX: get16(v, 12),
      flowY: get16(v, 14),
      wVert10: get16(v, 16),
      flags: v[18],
      housing: v[19],
    };
  }
  if (v[0] === TYPE_B) {
    const dv = new DataView(v.buffer, v.byteOffset, PACKET_LEN);
    return {
      type: TYPE_B,
      seq: v[1],
      torqueCNm: dv.getInt32(2, true),
      turn10: get16(v, 6),
      contactA: v[8],
      contactB: v[9],
      vbatMv: get16(v, 10),
      busMv: get16(v, 12),
      speedMmS: get16(v, 14),
      travel10: get16(v, 16),
      side10: get16(v, 18),
    };
  }
  return null;
}

/** Split a transport chunk (BLE: 20 bytes, WebSocket: 40 bytes, or any multiple) into packets. */
export function decodeChunk(chunk: Uint8Array): { packets: Packet[]; badBytes: number } {
  const packets: Packet[] = [];
  let bad = 0;
  for (let i = 0; i + PACKET_LEN <= chunk.length; i += PACKET_LEN) {
    const p = decodePacket(chunk, i);
    if (p) packets.push(p);
    else bad += PACKET_LEN;
  }
  bad += chunk.length % PACKET_LEN;
  return { packets, badBytes: bad };
}

// ------------------------------------------------------------------ commands ---

export type CommandLetter = 'Z' | 'T' | 'C' | 'A' | 'Q' | 'M' | 'K' | 'k' | 'S' | 'H';

export type Command =
  | { c: 'Z' } // gyro calibration (hold still ~2 s)
  | { c: 'T' } // tare load cell
  | { c: 'C'; kg: number } // span calibration with known mass at the grip
  | { c: 'A'; m: number } // torque arm length (m)
  | { c: 'Q'; nm: number } // click target (N·m), 0 = off
  | { c: 'M' } // zero turn angle
  | { c: 'K' } // start travel calibration
  | { c: 'k'; mm: number } // stop travel calibration with true distance
  | { c: 'S'; invertX: boolean; invertY: boolean } // flow sign
  | { c: 'H'; ms: number }; // haptic buzz

function f32le(v: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setFloat32(0, v, true);
  return b;
}

/** Bytes written to the command characteristic (or sent as a WebSocket binary message). */
export function encodeCommand(cmd: Command): Uint8Array {
  const letter = cmd.c.charCodeAt(0);
  switch (cmd.c) {
    case 'C':
      return Uint8Array.of(letter, ...f32le(cmd.kg));
    case 'A':
      return Uint8Array.of(letter, ...f32le(cmd.m));
    case 'Q':
      return Uint8Array.of(letter, ...f32le(cmd.nm));
    case 'k':
      return Uint8Array.of(letter, ...f32le(cmd.mm));
    case 'S':
      return Uint8Array.of(letter, (cmd.invertX ? 1 : 0) | (cmd.invertY ? 2 : 0));
    case 'H': {
      const ms = Math.max(0, Math.min(65535, Math.round(cmd.ms)));
      return Uint8Array.of(letter, ms & 0xff, (ms >> 8) & 0xff);
    }
    default:
      return Uint8Array.of(letter);
  }
}

/**
 * What the firmware sees: CmdCb::onWrite copies value[1..4] into a 4-byte buffer (missing bytes = 0)
 * and the letter into pendingCmd. Returned in the same shape for the emulator.
 */
export function firmwareCommandView(bytes: Uint8Array): { c: string; arg: Uint8Array } | null {
  if (bytes.length < 1) return null;
  const arg = new Uint8Array(4);
  for (let i = 0; i < 4; i++) arg[i] = bytes.length > i + 1 ? bytes[i + 1] : 0;
  return { c: String.fromCharCode(bytes[0]), arg };
}

export function argF32(arg: Uint8Array): number {
  return new DataView(arg.buffer, arg.byteOffset, 4).getFloat32(0, true);
}

/** Inverse of encodeCommand, used by tests and the emulator's command log. */
export function decodeCommand(bytes: Uint8Array): Command | null {
  const v = firmwareCommandView(bytes);
  if (!v) return null;
  switch (v.c) {
    case 'Z':
    case 'T':
    case 'M':
    case 'K':
      return { c: v.c };
    case 'C':
      return { c: 'C', kg: argF32(v.arg) };
    case 'A':
      return { c: 'A', m: argF32(v.arg) };
    case 'Q':
      return { c: 'Q', nm: argF32(v.arg) };
    case 'k':
      return { c: 'k', mm: argF32(v.arg) };
    case 'S':
      return { c: 'S', invertX: (v.arg[0] & 1) !== 0, invertY: (v.arg[0] & 2) !== 0 };
    case 'H':
      return { c: 'H', ms: v.arg[0] | (v.arg[1] << 8) };
    default:
      return null;
  }
}

// ------------------------------------------------------------------ ladders ---

/** Station ladder expected mV, index 1..8 (firmware LADDER_MV). */
export const LADDER_MV = [0, 300, 595, 819, 1055, 1336, 1650, 1980, 2269] as const;
export const LADDER_TOL = 110;
export const LADDER_OHMS = [0, 1000, 2200, 3300, 4700, 6800, 10000, 15000, 22000] as const;
export const ID_MV = { weld: 595, torque: 1650, tester: 2269 } as const;
export const ID_TOL = 200;

/** firmware ladderIndex() */
export function ladderIndex(mv: number): number {
  for (let i = 1; i <= 8; i++) if (Math.abs(mv - LADDER_MV[i]) <= LADDER_TOL) return i;
  return 0;
}

/** firmware detectHousing() */
export function housingFromMv(mv: number): Housing {
  if (Math.abs(mv - ID_MV.weld) < ID_TOL) return Housing.Weld;
  if (Math.abs(mv - ID_MV.torque) < ID_TOL) return Housing.Torque;
  if (Math.abs(mv - ID_MV.tester) < ID_TOL) return Housing.Tester;
  return Housing.None;
}

export const TERMINALS = ['', 'L-IN', 'N-IN', 'E-IN', 'L-OUT', 'N-OUT', 'E-OUT', 'SW-COM', 'SW-L'] as const;
export type TerminalName = Exclude<(typeof TERMINALS)[number], ''>;
