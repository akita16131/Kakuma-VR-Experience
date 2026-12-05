/**
 * The academy: a short introduction path. Each level opens when the one before is finished, as in
 * commercial simulators; the last level sends the learner to choose a course.
 */
import type { LearningRecord } from '../store/types';

export interface Level {
  id: string;
  icon: string;
  /** intro lesson id (src/content/intro/<lesson>.md); absent for the final "choose a course" level */
  lesson?: string;
}

export const LEVELS: Level[] = [
  { id: 'welcome', icon: 'flag', lesson: '1-welcome' },
  { id: 'safety', icon: 'shield', lesson: '2-safety' },
  { id: 'trainer', icon: 'chip', lesson: '3-trainer' },
  { id: 'station', icon: 'station', lesson: '4-station' },
  { id: 'first-weld', icon: 'weld', lesson: '5-first-weld' },
  { id: 'path', icon: 'path' },
];

export type LevelState = 'done' | 'next' | 'locked';

/** state of every level for one learner's records: done levels, then the next one, then locked */
export function levelStates(learning: Pick<LearningRecord, 'kind' | 'ref' | 'unitId'>[]): LevelState[] {
  const read = new Set(learning.filter((r) => r.kind === 'lesson').map((r) => r.ref));
  const startedCourse = learning.some((r) => r.unitId && r.unitId !== 'intro');
  const done = LEVELS.map((l) => (l.lesson ? read.has('intro/' + l.lesson) : startedCourse));
  let open = true;
  return done.map((d) => {
    if (d && open) return 'done';
    if (open) {
      open = false;
      return 'next';
    }
    return 'locked';
  });
}

export const levelHref = (l: Level) => (l.lesson ? '#/learn/l/intro/' + l.lesson : '#/learn');
