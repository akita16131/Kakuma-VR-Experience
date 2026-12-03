/**
 * Bead geometry from the recorded parameters. A teaching model, not metallurgy: deposited
 * cross-section from the data-sheet deposition rate and travel speed; width-to-height ratio from
 * arc length and current; ripple spacing from travel speed; colour from heat input.
 */
import { arcVoltage, depositRateMm3S, diaMm, effectiveCurrent, type MachineSetup } from './arc';
import type { WeldingStandards } from './standards';

export type DefectKind =
  | 'undercut'
  | 'overlap'
  | 'porosity'
  | 'slagInclusion'
  | 'lackOfFusion'
  | 'spatter'
  | 'tooNarrow'
  | 'tooWide'
  | 'strikeOutside';

export const DEFECT_KINDS: DefectKind[] = ['undercut', 'overlap', 'porosity', 'slagInclusion', 'lackOfFusion', 'spatter', 'tooNarrow', 'tooWide', 'strikeOutside'];

/** One millimetre of bead. */
export interface BeadBin {
  i: number; // mm from the start point
  area: number; // mm² cross-section (deposited volume in this mm)
  width: number;
  height: number;
  heat: number; // J/mm heat input (mean)
  lat: number; // mean lateral offset (mm)
  ripple: number; // ripple spacing (mm)
  flags: number; // bit per DefectKind index
}

export function beadShape(std: WeldingStandards, s: MachineSetup, arcLen: number, speed: number, weaveAmp: number) {
  const d = diaMm(s.diameter);
  const i = effectiveCurrent(s, arcLen);
  const v = Math.max(0.4, speed);
  const area = depositRateMm3S(std, s, i) / v;
  const iNom = 0.75 * std.electrodes[s.electrode].sizes[s.diameter].currentA.max;
  // flatter (wider, lower) with a longer arc and more current; taller and narrower when cold
  const ratio = 3.0 * (1 + 0.12 * (arcLen / d - 1)) * Math.sqrt(Math.max(0.3, i / iNom));
  let width = Math.sqrt(1.5 * area * Math.max(1.2, ratio));
  if (weaveAmp > 0.5) width = Math.max(width, 2 * weaveAmp + 0.6 * width);
  const height = (1.5 * area) / Math.max(0.5, width);
  const heat = (0.8 * arcVoltage(std, s, arcLen) * i) / v; // J/mm, arc efficiency 0.8
  const ripple = Math.max(0.5, Math.min(4, v * 0.35));
  return { area, width, height, heat, ripple, current: i, voltage: arcVoltage(std, s, arcLen) };
}

/** Accumulates bead bins as the arc moves along the joint. */
export class BeadBuilder {
  bins = new Map<number, BeadBin & { wsum: number }>();
  add(pos: number, dt: number, speed: number, shape: ReturnType<typeof beadShape>, lat: number) {
    // deposited volume this tick goes into the bin under the arc
    const i = Math.round(pos);
    const vol = shape.area * Math.max(0.4, speed) * dt; // mm³
    let b = this.bins.get(i);
    if (!b) {
      b = { i, area: 0, width: 0, height: 0, heat: 0, lat: 0, ripple: 0, flags: 0, wsum: 0 };
      this.bins.set(i, b);
    }
    const w = vol;
    b.area += vol; // per 1 mm bin: volume = area
    b.width = (b.width * b.wsum + shape.width * w) / (b.wsum + w);
    b.heat = (b.heat * b.wsum + shape.heat * w) / (b.wsum + w);
    b.lat = (b.lat * b.wsum + lat * w) / (b.wsum + w);
    b.ripple = (b.ripple * b.wsum + shape.ripple * w) / (b.wsum + w);
    b.wsum += w;
    // height follows from the accumulated area and the width
    b.height = (1.5 * b.area) / Math.max(0.5, b.width);
  }
  flag(pos0: number, pos1: number, kind: DefectKind) {
    const bit = 1 << DEFECT_KINDS.indexOf(kind);
    const a = Math.round(Math.min(pos0, pos1));
    const z = Math.round(Math.max(pos0, pos1));
    for (let i = a; i <= z; i++) {
      const b = this.bins.get(i);
      if (b) b.flags |= bit;
    }
  }
  list(): BeadBin[] {
    return [...this.bins.values()].sort((a, b) => a.i - b.i).map(({ wsum: _w, ...b }) => b);
  }
}

/** Reference bead for the same setup at the middle of every target band (for the side-by-side view). */
export function referenceBead(std: WeldingStandards, s: MachineSetup, lengthMm: number, arcLen: number, speed: number): BeadBin[] {
  const sh = beadShape(std, s, arcLen, speed, 0);
  const out: BeadBin[] = [];
  for (let i = 0; i <= lengthMm; i++) out.push({ i, area: sh.area, width: sh.width, height: sh.height, heat: sh.heat, lat: 0, ripple: sh.ripple, flags: 0 });
  return out;
}
