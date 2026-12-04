/**
 * Curriculum model. Programmes and unit codes come from TVET CDACC (src/data/curriculum/
 * programmes.json, verified against CDACC's published assessment timetable). Content lives in
 * src/content/<unit>/: unit.json (outcomes, mappings, practical tasks) and Markdown lessons with
 * embedded quiz questions. See docs/curriculum/authoring.md.
 */
import type { TradeId } from '../exercises/types';

export type UnitKind = 'basic' | 'common' | 'core';
export type ContentStatus = 'outline' | 'draft' | 'reviewed';
export type QuestionType = 'knowledge' | 'procedural' | 'critical';
export type RedSealTrade = 'welder' | 'ast' | 'ce';

export interface UnitRef {
  code: string;
  title: string;
  kind: UnitKind;
  note?: string;
}

export interface Programme {
  id: string;
  trade: 'welding' | 'motor' | 'electrical';
  level: number;
  title: string;
  cdaccName: string;
  nitaComparable: string;
  redSeal: RedSealTrade;
  units: UnitRef[];
}

export interface Outcome {
  id: string;
  text: string;
}

/** A hands-on task: in the trainer, on screen, or on real equipment (logged and signed off). */
export interface Practical {
  id: string;
  title: string;
  /** sim: a trainer exercise (exerciseId); workshop: real equipment, evidence in the logbook */
  kind: 'sim' | 'workshop';
  exerciseId?: string;
  /** what to do, in order */
  steps: string[];
  /** what the instructor checks before signing off */
  criteria: string[];
  /** evidence the learner attaches */
  evidence: ('photo' | 'video' | 'note' | 'signoff' | 'sim-report')[];
  safety?: string;
}

export interface UnitContent {
  id: string;
  /** every CDACC unit code this content teaches (shared basic/common units list several) */
  codes: string[];
  title: string;
  level: number;
  status: ContentStatus;
  summary: string;
  outcomes: Outcome[];
  /** Red Seal tasks this unit prepares for, e.g. "welder:D-13" */
  redSeal: string[];
  practicals: Practical[];
  /** outcomes and mappings are the app's own until an instructor checks them */
  verified: boolean;
}

export interface Question {
  id: string;
  type: QuestionType;
  stem: string;
  options: string[];
  answer: number;
  explain: string;
  /** Red Seal task, e.g. "welder:D-13", for weighted practice exams */
  redSeal?: string;
}

export type Block =
  | { t: 'h'; level: 2 | 3; text: string }
  | { t: 'p'; text: string }
  | { t: 'ul'; items: string[] }
  | { t: 'ol'; items: string[] }
  | { t: 'note'; kind: 'warning' | 'tip' | 'key' | 'example'; blocks: Block[] }
  | { t: 'table'; head: string[]; rows: string[][] }
  | { t: 'quiz'; q: Question }
  | { t: 'figure'; id: string; caption: string }
  | { t: 'sim'; exerciseId: string; text: string };

export interface Lesson {
  id: string;
  unitId: string;
  order: number;
  title: string;
  minutes: number;
  outcomes: string[];
  blocks: Block[];
  /** language of the file actually loaded (falls back to English) */
  lang: string;
}

export interface LessonIndexEntry {
  id: string;
  unitId: string;
  order: number;
  title: string;
  minutes: number;
  questions: number;
}

export type { TradeId };
