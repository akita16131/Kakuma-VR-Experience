/**
 * The Exercise framework: every trade is a plug-in with the same shape (setup, live phase,
 * scoring, report, replay). A fourth trade adds one ExerciseDefinition (domain) and one TradeUi
 * (src/ui/trades); the attempt runner, storage, replay, reports and progress stay unchanged.
 */
import type { CoreFrame } from '../protocol/assembler';
import type { Command, Housing } from '../protocol/packets';
import type { Pilot } from '../emulator/types';
import type { StationKind } from '../emulator/station';

export type TradeId = 'welding' | 'torque' | 'tester';

export interface BaseResult {
  trade: TradeId;
  /** 0–100 */
  overall: number;
  /** short machine-checkable verdicts, e.g. 'good', 'tooFast', 'wrongOrder' */
  verdicts: string[];
  topFix: { key: string };
}

export interface ExerciseEngine<M, L, R extends BaseResult> {
  push(m: M): void;
  live(): L;
  finish(): R;
  /** true once the exercise has reached its natural end (rod finished, sequence complete) */
  done(): boolean;
  /** commands the engine wants sent to the core now (e.g. a new click target for the next pass) */
  commands?(): Command[];
}

/** Device-specific app-side calibration (kept per core in IndexedDB). */
export interface AppCalibration {
  flow?: { k: number; axis: [number, number]; source: 'default' | 'calibrated' };
}

export type DemoProfile = 'good' | 'fast' | 'arcLong' | 'angle' | 'breaks' | 'overTorque' | 'jerky' | 'wrongOrder' | 'skipStep';

export interface ExerciseDefinition<C = unknown, M = unknown, L = unknown, R extends BaseResult = BaseResult> {
  id: string;
  trade: TradeId;
  titleKey: string;
  descKey: string;
  icon: string;
  housing: Housing;
  station: StationKind;
  /** competency ids this exercise can evidence (see src/exercises/competencies.ts) */
  skills: string[];
  defaultConfig(): C;
  /** CoreFrame → Measure for core-backed sources (BLE, Wi-Fi, emulator, byte replay) */
  createInterpreter(cfg: C, cal: AppCalibration): (f: CoreFrame) => M | null;
  createEngine(cfg: C): ExerciseEngine<M, L, R>;
  /** commands to send when the attempt starts (e.g. Q with the click torque) */
  startCommands?(cfg: C): Command[];
  /** scripted emulator learners for demos */
  demoPilot?(cfg: C, profile: DemoProfile, seed: number): Pilot;
  /** on-screen actions the scripted learner takes (ms after the start), e.g. "declare dead" */
  demoScript?(cfg: C, profile: DemoProfile, pilot: Pilot): { atMs: number; action: string }[];
  demoProfiles?: DemoProfile[];
  /** config is JSON-serialisable; this rebuilds derived fields after loading */
  revive?(cfg: C): C;
}
