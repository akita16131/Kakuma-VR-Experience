import type { BaseResult, AppCalibration, TradeId } from '../exercises/types';
import type { InputKind } from '../input/types';

/** 1: first release. 2: learning progress and practical logbook (curriculum). */
export const SCHEMA = 2;

export interface Learner {
  id: string;
  /** name or ID only — no other personal data is stored */
  name: string;
  createdAt: number;
  /** demo learners created by the app are labelled simulated */
  simulated: boolean;
  archived?: boolean;
  /** a learner who joined an online class (id = their server account id) */
  remote?: boolean;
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

/** Lesson read, unit test or practice exam taken (one record per learner and item; latest wins). */
export interface LearningRecord {
  /** `${learnerId}|${kind}|${ref}` */
  id: string;
  learnerId: string;
  kind: 'lesson' | 'quiz' | 'exam';
  /** lesson: unitId/lessonId; quiz: unitId; exam: e.g. redseal:welder */
  ref: string;
  unitId?: string;
  score?: number;
  max?: number;
  /** best percentage so far (quizzes and exams) */
  best?: number;
  attempts: number;
  at: number;
  updatedAt: number;
}

/** Evidence of a real (workshop) or simulated practical task, for the Portfolio of Evidence. */
export interface LogbookEntry {
  id: string;
  learnerId: string;
  unitId: string;
  practicalId: string;
  note: string;
  /** small JPEG data URLs (resized on the phone before saving) */
  photos: string[];
  status: 'submitted' | 'signed' | 'returned';
  instructorNote?: string;
  signedBy?: string;
  signedAt?: number;
  createdAt: number;
  updatedAt: number;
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
  learning: LearningRecord[];
  logbook: LogbookEntry[];
}

export type { TradeId };
