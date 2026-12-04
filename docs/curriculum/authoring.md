# Writing and correcting lessons

Lessons are plain text files that any instructor can edit in a text editor, on GitHub, or on a
computer, without programming. After editing, run the checks (below) or let CI run them.

## Where things are

```
src/content/<unit>/unit.json          the unit: CDACC codes, title, outcomes, Red Seal tasks, practical tasks
src/content/<unit>/1-<name>.md        lesson 1 (English)
src/content/<unit>/1-<name>.sw.md     the same lesson in Kiswahili (optional; fr, ar, tuv likewise)
src/data/curriculum/programmes.json   the CDACC programmes and their unit codes (from CDACC's timetable)
src/data/curriculum/redseal.json      Red Seal exam blueprints (from red-seal.ca)
```

A translated lesson is used when the learner's language is set to it; otherwise the English file is
shown with a note. File numbers set the order: `1-safety.md`, `2-machine.md`, …

## A lesson file

```markdown
---
title: Striking the arc and holding the arc length
minutes: 25
outcomes: lo4
---
## A heading

A paragraph. **Bold** and *italic* work.

- a bullet list
- another item

1. a numbered list
2. another step

| Column | Column |
|---|---|
| cell | cell |

:::warning
A safety box (also :::tip, :::key, :::example).
:::

:::figure arc-length
A built-in diagram; this line is its caption.
:::

:::sim weld-plate
A button that opens a trainer exercise; this line is its text.
:::

:::quiz procedural welder:D-13
? The question.
- a wrong answer
+ the right answer (exactly one, marked with +)
- a wrong answer
- a wrong answer
> The explanation, shown after the learner answers.
:::
```

`outcomes` names the unit's learning outcomes (`lo1`, `lo2`, … from `unit.json`) the lesson
teaches. Question types are `knowledge`, `procedural` or `critical` (the three Red Seal question
types); the optional tag (`welder:D-13`, `ast:F-19`, `ce:A-1`) links the question to a Red Seal task
so it can appear in practice exams. Task numbers are in `redseal.json`.

Built-in figures: `arc-length`, `angles`, `fillet-parts`, `star-pattern`, `safe-isolation`,
`electrode-code`, `ppe`, `orthographic`, `weld-symbol`. New figures are added in
`src/ui/learn/figures.tsx`.

## Rules the checks enforce

`npm test` (and CI) fails if a lesson has: no title, a question without exactly one right answer,
a question without four different options or without an explanation, an unknown question type,
figure, trainer exercise, learning outcome or Red Seal task, or a file name that is not
`<number>-<name>.md`. It also checks that every CDACC unit code of every programme has content.

## Reviewing a unit

1. Compare `unit.json` outcomes with the institute's copy of the CDACC curriculum; correct them.
2. Read each lesson; correct facts and adapt examples to Kakuma's workshop.
3. Answer every question yourself; fix any you disagree with.
4. Set `"verified": true` and `"status": "reviewed"` in `unit.json`, and note who reviewed it in
   the commit message.

Lesson text written for this app is a draft until an instructor has done this.
