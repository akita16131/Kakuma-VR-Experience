import type { BaseResult, AppCalibration, TradeId } from '../exercises/types';
import type { InputKind } from '../input/types';

export const SCHEMA = 1;

export interface Learner {
  id: string;
  /** name or ID only — no other personal data is stored */
  name: string;
  createdAt: number;
  /** demo learners created by the app are labelled simulated */
  simulated: boolean;
  archived?: boolean;
}

export interface AttemptRecord {
  id: string;
  learnerId: string;
  exerciseId: string;
  trade: TradeId;
  /** serialised exercise config (bands and setup as they were for this attempt) */
  config: unknown;
  inputKind: InputKind | 'pointer';
  inputClass: 'hardware' | 'cursor';
  simulated: boolean;
  deviceName: string;
  startedAt: number;
  endedAt: number | null;
  /** the timeline: every measure the engine saw */
  measures: unknown[];
  result: BaseResult | null;
  appVersion: string;
  schema: number;
}

export interface Assignment {
  id: string;
  exerciseId: string;
  learnerIds: string[] | 'all';
  /** tolerance overrides (welding: band name → {lo, hi}; torque: per-job targets; tester: steps) */
  overrides: Record<string, unknown>;
  note: string;
  createdAt: number;
}

export interface DeviceRecord {
  name: string;
  cal: AppCalibration;
  updatedAt: number;
}

export interface ActiveAttempt {
  key: 'current';
  exerciseId: string;
  learnerId: string;
  config: unknown;
  meta: { inputKind: string; inputClass: 'hardware' | 'cursor'; simulated: boolean; deviceName: string };
  startedAt: number;
  measures: unknown[];
  savedAt: number;
}

export interface BackupFile {
  format: 'kakuma-trainer-backup';
  schema: number;
  appVersion: string;
  exportedAt: string;
  /** true if any record in the file is simulated */
  containsSimulated: boolean;
  learners: Learner[];
  attempts: AttemptRecord[];
  assignments: Assignment[];
  standards: { trade: string; data: unknown; editedAt: number }[];
  devices: DeviceRecord[];
  settings: { key: string; value: unknown }[];
}

export type { TradeId };
