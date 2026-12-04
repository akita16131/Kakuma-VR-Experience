/**
 * Practice exams. A Red Seal-style exam draws questions in the official proportions per task
 * (src/data/curriculum/redseal.json); a unit test draws from one unit. Pure functions, seeded, so a
 * learner's exam can be re-created from its seed for review.
 */
import type { Question, RedSealTrade } from './types';
import type { RedSealBlueprint } from './catalog';

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(a: T[], r: () => number): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

export interface ExamPlan {
  questions: Question[];
  /** per task: official weight, questions available, questions drawn */
  coverage: { task: string; title: string; official: number; available: number; drawn: number }[];
  /** share of the official exam's questions that the pool could fill */
  coveredShare: number;
  size: number;
}

/**
 * Draws up to `size` questions: each task gets its official share of `size` (largest remainder),
 * capped by what the pool has for it; tasks without questions are reported, not padded.
 */
export function redSealExam(trade: RedSealTrade, bp: RedSealBlueprint, pool: Question[], size: number, seed: number): ExamPlan {
  const r = rng(seed);
  const tasks = bp.mwas.flatMap((m) => m.tasks).filter((t) => t.questions > 0);
  const total = tasks.reduce((s, t) => s + t.questions, 0);
  const byTask = new Map<string, Question[]>();
  for (const q of pool) {
    if (!q.redSeal?.startsWith(trade + ':')) continue;
    const id = q.redSeal.slice(trade.length + 1);
    byTask.set(id, [...(byTask.get(id) ?? []), q]);
  }
  // largest-remainder apportionment of `size` over the official weights
  const exact = tasks.map((t) => (t.questions / total) * size);
  const want = exact.map(Math.floor);
  let left = size - want.reduce((s, x) => s + x, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    want[i]++;
    left--;
  }
  const questions: Question[] = [];
  const coverage = tasks.map((t, i) => {
    const avail = byTask.get(t.id) ?? [];
    const drawn = shuffle(avail, r).slice(0, want[i]);
    questions.push(...drawn);
    return { task: t.id, title: t.title, official: t.questions, available: avail.length, drawn: drawn.length };
  });
  const coveredShare = tasks.reduce((s, t) => s + ((byTask.get(t.id)?.length ?? 0) > 0 ? t.questions : 0), 0) / total;
  return { questions: shuffle(questions, r), coverage, coveredShare, size };
}

/** A unit test: every question once, in a seeded order, options shuffled. */
export function unitTest(pool: Question[], seed: number, max = 30): Question[] {
  const r = rng(seed);
  return shuffle(pool, r).slice(0, max).map((q) => shuffleOptions(q, r));
}

/** Shuffle a question's options, keeping track of the right one. */
export function shuffleOptions(q: Question, r: () => number): Question {
  const idx = shuffle(q.options.map((_, i) => i), r);
  return { ...q, options: idx.map((i) => q.options[i]), answer: idx.indexOf(q.answer) };
}

export interface Marked {
  score: number;
  max: number;
  pct: number;
  byType: Record<string, { right: number; of: number }>;
  wrong: { q: Question; chosen: number }[];
}

export function mark(questions: Question[], answers: (number | null)[]): Marked {
  let score = 0;
  const byType: Marked['byType'] = {};
  const wrong: Marked['wrong'] = [];
  questions.forEach((q, i) => {
    const bt = (byType[q.type] ??= { right: 0, of: 0 });
    bt.of++;
    if (answers[i] === q.answer) {
      score++;
      bt.right++;
    } else wrong.push({ q, chosen: answers[i] ?? -1 });
  });
  return { score, max: questions.length, pct: questions.length ? (100 * score) / questions.length : 0, byType, wrong };
}

/** "The Red Seal Exam has a pass mark of 70%" (Red Seal Exam Preparation Guide); the app uses it for every practice test. */
export const PASS_PCT = 70;
