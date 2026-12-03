import type { Band } from '../scoring';
import type { JointKind, WebSide } from '../../math/angles';
import type { Q } from '../../math/quat';
import { diaMm, rodStartProtrusion, sizeData, type MachineSetup } from './arc';
import { WELDING_STANDARDS, type WeldingStandards } from './standards';

/** One welding tick as the engine sees it, from the core (interpreter) or the cursor. */
export interface WeldMeasure {
  t: number; // ms
  travelDeg: number; // + = drag
  sideDeg: number;
  work: number; // deg from the base plate
  /** printed-stub-tip gap to the work along the electrode axis (mm); null = laser invalid */
  gapPhys: number | null;
  speed: number; // mm/s along the joint
  pos: number; // mm along the joint from the start point
  lat: number; // mm across the joint (+ toward the core's left)
  /** hardware: size of one flow count across the joint (mm); weave smaller than this cannot be seen */
  latRes?: number;
  flowOk: boolean;
  /** hardware: core button; cursor: the "arc" button */
  button: boolean;
  /** set on the tick the learner touched off (stub on the start mark + core button) */
  touchOff?: boolean;
  q?: Q;
}

export type ParamKey = 'workAngle' | 'travelAngle' | 'arcLength' | 'travelSpeed' | 'position';
export const PARAM_KEYS: ParamKey[] = ['arcLength', 'travelSpeed', 'workAngle', 'travelAngle', 'position'];
export const PARAM_UNIT: Record<ParamKey | 'current' | 'beadWidth' | 'weave' | 'polarity' | 'storage' | 'strikePosition', string> = {
  workAngle: '°',
  travelAngle: '°',
  arcLength: 'mm',
  travelSpeed: 'mm/s',
  position: 'mm',
  current: 'A',
  beadWidth: 'mm',
  weave: 'mm',
  polarity: '',
  storage: '',
  strikePosition: 'mm',
};

export interface WeldConfig {
  joint: JointKind;
  webSide: WebSide;
  setup: MachineSetup;
  std: WeldingStandards;
  rodStartMm: number;
  /** length of weld asked for (mm) */
  requiredLengthMm: number;
  /** where the start mark is on the coupon ruler (mm), for display only */
  startMarkMm: number;
  /** hardware: strike by touching the work; cursor: hold the arc button */
  strikeMode: 'contact' | 'button';
  /** stringer (no weave) or weave exercise */
  weaveAllowed: boolean;
  bands: Record<ParamKey | 'current' | 'beadWidth', Band>;
}

/** Target bands for a setup, from the (possibly instructor-edited) standards. */
export function resolveBands(std: WeldingStandards, setup: MachineSetup, joint: JointKind): WeldConfig['bands'] {
  const sz = sizeData(std, setup);
  const d = diaMm(setup.diameter);
  const t = std.technique;
  const wa = joint === 'fillet' ? t.workAngleFilletDeg : t.workAnglePlateDeg;
  return {
    workAngle: { lo: wa.min, hi: wa.max },
    travelAngle: { lo: t.travelAngleDragDeg.min, hi: t.travelAngleDragDeg.max },
    arcLength: { lo: t.arcLengthFactor.min * d, hi: t.arcLengthFactor.max * d },
    travelSpeed: { lo: sz.travelSpeedMmS.min, hi: sz.travelSpeedMmS.max },
    position: { lo: t.lateralOffsetMm.min, hi: t.lateralOffsetMm.max },
    current: { lo: sz.currentA.min, hi: sz.currentA.max },
    beadWidth: { lo: t.beadWidthFactor.min * d, hi: t.beadWidthFactor.max * d },
  };
}

export function defaultSetup(): MachineSetup {
  return { electrode: 'E7018', diameter: '3.2', currentA: 120, polarity: 'DCEP', dryStorage: true };
}

export function makeWeldConfig(over: Partial<Omit<WeldConfig, 'bands'>> & { bandsOverride?: Partial<WeldConfig['bands']> } = {}): WeldConfig {
  const std = over.std ?? WELDING_STANDARDS;
  const setup = over.setup ?? defaultSetup();
  const joint = over.joint ?? 'fillet';
  const bands = { ...resolveBands(std, setup, joint), ...(over.bandsOverride ?? {}) };
  return {
    joint,
    webSide: over.webSide ?? 'left',
    setup,
    std,
    rodStartMm: over.rodStartMm ?? rodStartProtrusion(std, setup),
    requiredLengthMm: over.requiredLengthMm ?? 120,
    startMarkMm: over.startMarkMm ?? 50,
    strikeMode: over.strikeMode ?? 'contact',
    weaveAllowed: over.weaveAllowed ?? false,
    bands,
  };
}
