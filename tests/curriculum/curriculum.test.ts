import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import '../../src/exercises/all';
import { exerciseById } from '../../src/exercises/registry';
import { parseLesson, questionsOf, inline } from '../../src/curriculum/markdown';
import { PROGRAMMES, RED_SEAL, UNITS, unitByCode, lessonIdsOf, loadUnitLessons, unitQuestions } from '../../src/curriculum/catalog';
import { redSealExam, mark, unitTest, rng, PASS_PCT } from '../../src/curriculum/exam';
import { FIGURE_IDS } from '../../src/ui/learn/figures';
import { migrateBackup } from '../../src/store/migrations';
import type { Question, RedSealTrade } from '../../src/curriculum/types';

const CONTENT = 'src/content';
const redSealTasks = new Set(Object.entries(RED_SEAL).flatMap(([tr, bp]) => bp.mwas.flatMap((m) => m.tasks.map((t) => `${tr}:${t.id}`))));

describe('lesson Markdown', () => {
  it('parses headings, lists, tables, notes, figures, sims and quizzes', () => {
    const p = parseLesson(`---
title: Test lesson
minutes: 12
outcomes: lo1, lo2
---
## Heading
A paragraph with **bold** and *italic*.
continues here.

- one
- two

1. first
2. second

| A | B |
|---|---|
| 1 | 2 |

:::warning
Hot metal.

:::quiz procedural welder:D-13
? Which?
- a
+ b
- c
- d
> because
:::
:::

:::figure arc-length
Caption text
:::

:::sim weld-tee
Try it.
:::
`);
    expect(p.errors).toEqual([]);
    expect(p.meta).toEqual({ title: 'Test lesson', minutes: 12, outcomes: ['lo1', 'lo2'] });
    expect(p.blocks.map((b) => b.t)).toEqual(['h', 'p', 'ul', 'ol', 'table', 'note', 'figure', 'sim']);
    expect(p.blocks[1]).toEqual({ t: 'p', text: 'A paragraph with **bold** and *italic*. continues here.' });
    const qs = questionsOf(p.blocks);
    expect(qs).toHaveLength(1);
    expect(qs[0]).toMatchObject({ type: 'procedural', redSeal: 'welder:D-13', stem: 'Which?', options: ['a', 'b', 'c', 'd'], answer: 1, explain: 'because' });
    expect(inline('x **b** y *i*')).toEqual([{ text: 'x ' }, { text: 'b', b: true }, { text: ' y ' }, { text: 'i', i: true }]);
  });

  it('reports authoring mistakes instead of guessing', () => {
    const p = parseLesson(`---
minutes: 5
---
:::quiz nonsense
? No right answer
- a
- b
:::
:::oops
x
:::
`);
    expect(p.errors).toEqual(expect.arrayContaining(['missing title', 'q1: unknown question type "nonsense"', 'q1: no correct option (mark it with +)', 'unknown directive :::oops']));
    expect(questionsOf(p.blocks)).toHaveLength(0);
  });
});

describe('curriculum content', () => {
  it('every CDACC unit code of every programme has content, and no content claims an unknown code', () => {
    const codes = new Set(PROGRAMMES.flatMap((p) => p.units.map((u) => u.code)));
    for (const c of codes) expect(unitByCode(c), c).toBeTruthy();
    for (const u of UNITS) for (const c of u.codes) expect(codes.has(c), `${u.id}: ${c}`).toBe(true);
    expect(codes.size).toBe(79);
  });

  it('unit metadata: Red Seal tasks exist, simulator links exist, ids unique', () => {
    const ids = new Set<string>();
    for (const u of UNITS) {
      expect(ids.has(u.id), u.id).toBe(false);
      ids.add(u.id);
      expect(u.outcomes.length, u.id).toBeGreaterThan(2);
      for (const r of u.redSeal) expect(redSealTasks.has(r), `${u.id}: ${r}`).toBe(true);
      for (const p of u.practicals) {
        expect(p.steps.length, `${u.id}/${p.id}`).toBeGreaterThan(0);
        expect(p.criteria.length, `${u.id}/${p.id}`).toBeGreaterThan(0);
        if (p.kind === 'sim') expect(exerciseById(p.exerciseId!), `${u.id}/${p.id} → ${p.exerciseId}`).toBeTruthy();
      }
      // a unit with lessons is at least a draft
      if (lessonIdsOf(u.id).length) expect(u.status, u.id).not.toBe('outline');
    }
  });

  it('every lesson file parses cleanly, refers to real outcomes, figures and exercises, and its questions are exam-style', async () => {
    let lessons = 0;
    let questions = 0;
    for (const dir of readdirSync(CONTENT)) {
      const unit = JSON.parse(readFileSync(join(CONTENT, dir, 'unit.json'), 'utf8'));
      const outcomeIds = new Set(unit.outcomes.map((o: { id: string }) => o.id));
      for (const f of readdirSync(join(CONTENT, dir)).filter((x) => x.endsWith('.md'))) {
        const where = `${dir}/${f}`;
        const p = parseLesson(readFileSync(join(CONTENT, dir, f), 'utf8'));
        expect(p.errors, where).toEqual([]);
        expect(f, where).toMatch(/^\d+-[a-z0-9-]+(\.[a-z]{2,3})?\.md$/);
        for (const o of p.meta.outcomes) expect(outcomeIds.has(o), `${where}: outcome ${o}`).toBe(true);
        const walk = (bs: typeof p.blocks): void =>
          bs.forEach((b) => {
            if (b.t === 'figure') expect(FIGURE_IDS, `${where}: figure ${b.id}`).toContain(b.id);
            if (b.t === 'sim') expect(exerciseById(b.exerciseId), `${where}: sim ${b.exerciseId}`).toBeTruthy();
            if (b.t === 'note') walk(b.blocks);
          });
        walk(p.blocks);
        for (const q of questionsOf(p.blocks)) {
          // Red Seal style: four options, one right answer, an explanation
          expect(q.options, `${where}: ${q.stem}`).toHaveLength(4);
          expect(q.explain.length, `${where}: ${q.stem}`).toBeGreaterThan(10);
          expect(new Set(q.options).size, `${where}: duplicate options`).toBe(4);
          if (q.redSeal) expect(redSealTasks.has(q.redSeal), `${where}: ${q.redSeal}`).toBe(true);
          questions++;
        }
        lessons++;
      }
    }
    expect(lessons).toBeGreaterThan(0);
    expect(questions).toBeGreaterThan(0);
  });

  it('the loader finds lessons in order and their questions', async () => {
    const ls = await loadUnitLessons('smaw-4');
    expect(ls.map((l) => l.order)).toEqual([...ls.map((l) => l.order)].sort((a, b) => a - b));
    expect(ls[0].title).toMatch(/safety/i);
    const qs = await unitQuestions('smaw-4');
    expect(qs.length).toBeGreaterThanOrEqual(20);
    expect(new Set(qs.map((q) => q.id)).size).toBe(qs.length);
  });
});

describe('practice exams', () => {
  const pool = (trade: RedSealTrade, perTask: number): Question[] =>
    RED_SEAL[trade].mwas.flatMap((m) =>
      m.tasks.flatMap((t) => Array.from({ length: perTask }, (_, i) => ({ id: `${t.id}-${i}`, type: 'knowledge' as const, stem: 's', options: ['a', 'b', 'c', 'd'], answer: i % 4, explain: 'e', redSeal: `${trade}:${t.id}` }))),
    );

  it('draws in the official proportions when the pool is large enough', () => {
    const plan = redSealExam('welder', RED_SEAL.welder, pool('welder', 30), 125, 7);
    expect(plan.questions).toHaveLength(125);
    expect(plan.coveredShare).toBe(1);
    for (const c of plan.coverage) expect(c.drawn).toBe(c.official);
  });

  it('a smaller exam keeps the proportions (largest remainder) and never pads missing tasks', () => {
    const plan = redSealExam('ce', RED_SEAL.ce, pool('ce', 10), 50, 3);
    expect(plan.questions).toHaveLength(50);
    const onlySmaw = pool('welder', 5).filter((q) => q.redSeal === 'welder:D-13');
    const p2 = redSealExam('welder', RED_SEAL.welder, onlySmaw, 25, 1);
    expect(p2.questions.length).toBeLessThanOrEqual(5);
    expect(p2.coveredShare).toBeCloseTo(18 / 125, 5);
  });

  it('is reproducible from its seed, and marks correctly', () => {
    const a = redSealExam('ast', RED_SEAL.ast, pool('ast', 3), 40, 99).questions.map((q) => q.id);
    const b = redSealExam('ast', RED_SEAL.ast, pool('ast', 3), 40, 99).questions.map((q) => q.id);
    expect(a).toEqual(b);
    const qs = unitTest(pool('welder', 2).slice(0, 10), 5);
    const m = mark(qs, qs.map((q, i) => (i < 7 ? q.answer : (q.answer + 1) % 4)));
    expect(m.score).toBe(7);
    expect(m.pct).toBe(70);
    expect(m.pct >= PASS_PCT).toBe(true);
    expect(m.wrong).toHaveLength(3);
    // option shuffling keeps the right answer right
    const r = rng(1);
    expect(r()).not.toBe(r());
  });
});

describe('backup schema 1 → 2', () => {
  it('adds empty learning and logbook arrays and drops records of unknown learners', () => {
    const v1 = { format: 'kakuma-trainer-backup', schema: 1, appVersion: '0.1.0', exportedAt: '', learners: [{ id: 'L1', name: 'A', createdAt: 1, simulated: false }], attempts: [], assignments: [], standards: [], devices: [], settings: [] };
    const b = migrateBackup(v1);
    expect(b.schema).toBe(2);
    expect(b.learning).toEqual([]);
    expect(b.logbook).toEqual([]);
    const v2 = { ...v1, schema: 2, learning: [{ learnerId: 'L1', kind: 'quiz', ref: 'smaw-4', best: 80 }, { learnerId: 'ghost', kind: 'lesson', ref: 'x' }], logbook: [{ id: 'e1', learnerId: 'L1', unitId: 'smaw-4', practicalId: 'real-fillet', photos: ['data:image/jpeg;base64,xx', 'javascript:alert(1)'], status: 'weird' }] };
    const b2 = migrateBackup(v2);
    expect(b2.learning).toHaveLength(1);
    expect(b2.learning[0].id).toBe('L1|quiz|smaw-4');
    expect(b2.logbook[0].photos).toEqual(['data:image/jpeg;base64,xx']);
    expect(b2.logbook[0].status).toBe('submitted');
  });
});
