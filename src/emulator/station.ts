/**
 * Station geometry in the emulator's world frame (mm, Z up), taken from the build-pack CAD
 * (trainer_cad.py): T-coupon 200 × 100 × 4 mm base with a 4 mm web 46 mm tall, wheel hub
 * R 90 mm with five bolts on a 114.3 mm PCD, terminal desk.
 *
 * Welding world frame: the joint root runs along +X at y = 0, z = 0. The coupon's base top is
 * z = 0 for 0 ≤ y ≤ 48 (the side being welded) and the web face is y = 0 for 0 ≤ z ≤ 46
 * (web material occupies −4 ≤ y ≤ 0). The bench top is z = −4.
 */
import type { V3 } from '../math/quat';

export type StationKind = 'tcoupon' | 'plate' | 'hub' | 'desk';

interface Rect {
  axis: 0 | 1 | 2; // plane normal axis
  at: number; // plane coordinate
  lo: [number, number]; // bounds on the other two axes (in increasing axis order)
  hi: [number, number];
  speckle: boolean; // covered by the printed speckle sheet
  shiny?: boolean;
}

const BENCH: Rect = { axis: 2, at: -4, lo: [-2000, -2000], hi: [2000, 2000], speckle: false };

/** Speckle sheet coverage along the coupon (A4 sheet cut to fit, 5 mm margin each end). */
export const SPECKLE_X: [number, number] = [5, 195];

export function stationRects(kind: StationKind): Rect[] {
  switch (kind) {
    case 'tcoupon':
      return [
        // base top, welded side and far side
        { axis: 2, at: 0, lo: [0, 0], hi: [200, 48], speckle: true },
        { axis: 2, at: 0, lo: [0, -52], hi: [200, -4], speckle: true },
        // web faces and top
        { axis: 1, at: 0, lo: [0, 0], hi: [200, 46], speckle: true },
        { axis: 1, at: -4, lo: [0, 0], hi: [200, 46], speckle: true },
        { axis: 2, at: 46, lo: [0, -4], hi: [200, 0], speckle: false, shiny: true },
        BENCH,
      ];
    case 'plate':
      // bead on plate: the learner runs along the coupon base, well away from the web
      return [{ axis: 2, at: 0, lo: [0, -60], hi: [200, 60], speckle: true }, BENCH];
    case 'hub':
      return [{ axis: 2, at: 20, lo: [-90, -90], hi: [90, 90], speckle: false }, BENCH];
    case 'desk':
      return [{ axis: 2, at: 40, lo: [-85, -35], hi: [85, 35], speckle: false }, BENCH];
  }
}

export interface Hit {
  t: number;
  point: V3;
  normal: V3;
  speckle: boolean;
  shiny: boolean;
}

const OTHER: Record<0 | 1 | 2, [number, number]> = { 0: [1, 2], 1: [0, 2], 2: [0, 1] };

/** Nearest intersection of a ray with the station surfaces (both faces of each rectangle). */
export function raycast(kind: StationKind, origin: V3, dir: V3): Hit | null {
  let best: Hit | null = null;
  for (const r of stationRects(kind)) {
    const d = dir[r.axis];
    if (Math.abs(d) < 1e-9) continue;
    const t = (r.at - origin[r.axis]) / d;
    if (t <= 0.01 || (best && t >= best.t)) continue;
    const [a, b] = OTHER[r.axis];
    const pa = origin[a] + dir[a] * t;
    const pb = origin[b] + dir[b] * t;
    if (pa < r.lo[0] || pa > r.hi[0] || pb < r.lo[1] || pb > r.hi[1]) continue;
    const p: V3 = [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t];
    const n: V3 = [0, 0, 0];
    n[r.axis] = d < 0 ? 1 : -1;
    const speckle = r.speckle && p[0] >= SPECKLE_X[0] && p[0] <= SPECKLE_X[1];
    best = { t, point: p, normal: n, speckle, shiny: !!r.shiny || (!speckle && r !== BENCH) };
  }
  return best;
}

// --------------------------------------------------------------- wheel hub ---
export const HUB_PCD = 114.3;
/** Bolt i (1..5) position: angle 90° + 72°·(i−1), as in trainer_cad.py wheel_hub(). */
export function boltPosition(i: number): V3 {
  const a = ((90 + 72 * (i - 1)) * Math.PI) / 180;
  return [(HUB_PCD / 2) * Math.cos(a), (HUB_PCD / 2) * Math.sin(a), 21];
}

// ------------------------------------------------------------ terminal desk ---
/** Terminal i (1..8) position on the 30° desk (8-way strip, 15 mm pitch). */
export function terminalPosition(i: number): V3 {
  return [-52.5 + 15 * (i - 1), 0, 40];
}
