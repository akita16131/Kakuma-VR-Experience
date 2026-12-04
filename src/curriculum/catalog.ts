/**
 * The curriculum catalogue. Programme and unit metadata are bundled (small); lesson Markdown is
 * split into separate chunks and loaded when a unit is opened (low data, and the core's LittleFS
 * stays within its partition).
 */
import programmesJson from '../data/curriculum/programmes.json';
import redSealJson from '../data/curriculum/redseal.json';
import { parseLesson, questionsOf } from './markdown';
import type { Lesson, LessonIndexEntry, Programme, Question, RedSealTrade, UnitContent } from './types';

export const PROGRAMMES = (programmesJson as unknown as { programmes: Programme[] }).programmes;

export interface RedSealBlueprint {
  name: string;
  url: string;
  totalQuestions: number;
  questionTypesPct: Record<'knowledge' | 'procedural' | 'critical', [number, number]>;
  mwas: { id: string; title: string; questions: number; tasks: { id: string; title: string; questions: number }[] }[];
}
export const RED_SEAL = (redSealJson as unknown as { trades: Record<RedSealTrade, RedSealBlueprint> }).trades;

const unitModules = import.meta.glob<UnitContent>('../content/*/unit.json', { eager: true, import: 'default' });
const lessonLoaders = import.meta.glob<string>('../content/*/*.md', { query: '?raw', import: 'default' });

export const UNITS: UnitContent[] = Object.values(unitModules);
const byId = new Map(UNITS.map((u) => [u.id, u]));
const byCode = new Map<string, UnitContent>();
for (const u of UNITS) for (const c of u.codes) byCode.set(c, u);

export const unitById = (id: string) => byId.get(id);
export const unitByCode = (code: string) => byCode.get(code);
export const programmeById = (id: string) => PROGRAMMES.find((p) => p.id === id);

/** programmes that include a unit (shared basic and common units appear in several) */
export function programmesOfUnit(u: UnitContent): Programme[] {
  return PROGRAMMES.filter((p) => p.units.some((r) => u.codes.includes(r.code)));
}

interface LessonFile {
  unitId: string;
  order: number;
  slug: string;
  lang: string;
  path: string;
}
const LESSON_FILES: LessonFile[] = Object.keys(lessonLoaders)
  .map((path) => {
    const m = /\/content\/([^/]+)\/(\d+)-([^/.]+)(?:\.([a-z]{2,3}))?\.md$/.exec(path);
    return m ? { unitId: m[1], order: Number(m[2]), slug: m[3], lang: m[4] ?? 'en', path } : null;
  })
  .filter((x): x is LessonFile => !!x)
  .sort((a, b) => a.order - b.order);

/** English lesson ids of a unit, in order, without loading them */
export function lessonIdsOf(unitId: string): string[] {
  return LESSON_FILES.filter((f) => f.unitId === unitId && f.lang === 'en').map((f) => `${f.order}-${f.slug}`);
}

export async function loadLesson(unitId: string, lessonId: string, lang = 'en'): Promise<Lesson | null> {
  const [order, ...rest] = lessonId.split('-');
  const slug = rest.join('-');
  const pick = (l: string) => LESSON_FILES.find((f) => f.unitId === unitId && f.order === Number(order) && f.slug === slug && f.lang === l);
  const f = pick(lang) ?? pick('en');
  if (!f) return null;
  const src = await lessonLoaders[f.path]();
  const p = parseLesson(src, `${unitId}/${lessonId}#`);
  return { id: lessonId, unitId, order: f.order, title: p.meta.title, minutes: p.meta.minutes, outcomes: p.meta.outcomes, blocks: p.blocks, lang: f.lang };
}

export async function loadUnitLessons(unitId: string, lang = 'en'): Promise<Lesson[]> {
  const ls = await Promise.all(lessonIdsOf(unitId).map((id) => loadLesson(unitId, id, lang)));
  return ls.filter((l): l is Lesson => !!l);
}

export function indexOf(lessons: Lesson[]): LessonIndexEntry[] {
  return lessons.map((l) => ({ id: l.id, unitId: l.unitId, order: l.order, title: l.title, minutes: l.minutes, questions: questionsOf(l.blocks).length }));
}

/** every question of a unit (English: question ids are language-independent) */
export async function unitQuestions(unitId: string): Promise<Question[]> {
  return (await loadUnitLessons(unitId, 'en')).flatMap((l) => questionsOf(l.blocks));
}

/** units (with content) that a programme lists, in programme order */
export function unitsOfProgramme(p: Programme): { ref: Programme['units'][number]; unit: UnitContent | undefined }[] {
  return p.units.map((ref) => ({ ref, unit: unitByCode(ref.code) }));
}

/** the trainer exercises that give evidence for a unit */
export function exercisesOfUnit(u: UnitContent): string[] {
  return u.practicals.filter((p) => p.kind === 'sim' && p.exerciseId).map((p) => p.exerciseId!);
}
