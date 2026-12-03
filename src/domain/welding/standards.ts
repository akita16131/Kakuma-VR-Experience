import weldingJson from '../../data/standards/welding.json';

export type ElectrodeType = 'E6013' | 'E7018';
export type Diameter = '2.5' | '3.2' | '4.0';
export type Polarity = 'DCEP' | 'DCEN' | 'AC';

export interface Cited {
  source: string;
  verified: boolean;
  note?: string;
}
export interface Range extends Cited {
  min: number;
  max: number;
  target?: number;
  unit?: string;
}
export interface Value extends Cited {
  value: number;
  unit?: string;
}

export interface SizeData {
  lengthMm: Value;
  currentA: Range;
  arcVoltageV: Value;
  fusionTimeS: Value;
  travelSpeedMmS: Range;
}
export interface ElectrodeData {
  label: string;
  polarity: Cited & { ok: Polarity[] };
  storageMatters: Cited & { value: boolean };
  breakFactor: Value;
  sizes: Record<Diameter, SizeData>;
}
export interface WeldingStandards {
  schema: number;
  sources: Record<string, { title: string; url: string; note: string }>;
  electrodes: Record<ElectrodeType, ElectrodeData>;
  technique: {
    workAngleFilletDeg: Range;
    workAnglePlateDeg: Range;
    travelAngleDragDeg: Range;
    arcLengthFactor: Range;
    lateralOffsetMm: Range;
    beadWidthFactor: Range;
    weaveMaxFactor: Value;
  };
  model: {
    stubLengthMm: Value;
    gripLengthMm: Value;
    physicalStubBelowJawMm: Value;
    arcVoltageSlopeVPerMm: Value;
    depositPerCoreVolume: Cited & Record<ElectrodeType, number>;
    stickContactS: Value;
  };
  scoring: {
    weights: Record<'workAngle' | 'travelAngle' | 'arcLength' | 'travelSpeed' | 'position', number>;
    failFactor: Value;
    penalties: { arcBreak: number; stick: number; strikeOutside: number; defectPerMm: number };
  };
}

export const WELDING_STANDARDS = weldingJson as unknown as WeldingStandards;

/** Deep copy so instructor edits never mutate the bundled defaults. */
export function cloneStandards(s: WeldingStandards = WELDING_STANDARDS): WeldingStandards {
  return JSON.parse(JSON.stringify(s));
}
