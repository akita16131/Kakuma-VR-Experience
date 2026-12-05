import { describe, expect, it } from 'vitest';
import { LEVELS, levelStates } from '../../src/academy/levels';
import { lessonIdsOf } from '../../src/curriculum/catalog';

const lesson = (ref: string, unitId = ref.split('/')[0]) => ({ kind: 'lesson' as const, ref, unitId });

describe('academy levels', () => {
  it('every level lesson exists', () => {
    const ids = lessonIdsOf('intro');
    for (const l of LEVELS) if (l.lesson) expect(ids).toContain(l.lesson);
  });
  it('a new learner has the first level open and the rest locked', () => {
    expect(levelStates([])).toEqual(['next', 'locked', 'locked', 'locked', 'locked', 'locked']);
  });
  it('levels open in order; a level read out of order does not skip ahead', () => {
    expect(levelStates([lesson('intro/1-welcome')])).toEqual(['done', 'next', 'locked', 'locked', 'locked', 'locked']);
    expect(levelStates([lesson('intro/1-welcome'), lesson('intro/3-trainer')])).toEqual(['done', 'next', 'locked', 'locked', 'locked', 'locked']);
  });
  it('the last level is done once a course lesson is read', () => {
    const all = LEVELS.filter((l) => l.lesson).map((l) => lesson('intro/' + l.lesson));
    expect(levelStates(all).at(-1)).toBe('next');
    expect(levelStates([...all, lesson('smaw-4/1-safety')])).toEqual(LEVELS.map(() => 'done'));
  });
});
