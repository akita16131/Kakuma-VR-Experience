/**
 * Lesson Markdown → blocks. A deliberately small dialect an instructor can edit in any text editor
 * (docs/curriculum/authoring.md):
 *
 *   ---                         front matter: title, minutes, outcomes (comma list)
 *   ## Heading / ### Heading
 *   paragraphs, - bullet lists, 1. numbered lists, | tables |, **bold**, *italic*
 *   :::warning / :::tip / :::key / :::example ... :::     boxed notes
 *   :::quiz knowledge welder:D-13                          a question (type, optional Red Seal task)
 *   ? stem
 *   - wrong option
 *   + right option
 *   > explanation
 *   :::
 *   :::figure id                                            a built-in diagram, caption on the next line
 *   :::sim weld-tee                                         a link to a trainer exercise
 *
 * Output is plain data; the renderer turns it into Preact nodes, never into innerHTML.
 */
import type { Block, Question, QuestionType } from './types';

export interface ParsedLesson {
  meta: { title: string; minutes: number; outcomes: string[] };
  blocks: Block[];
  errors: string[];
}

const QTYPES: QuestionType[] = ['knowledge', 'procedural', 'critical'];

export function parseLesson(src: string, idPrefix = 'q'): ParsedLesson {
  const errors: string[] = [];
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const meta = { title: '', minutes: 15, outcomes: [] as string[] };
  let i = 0;
  if (lines[0]?.trim() === '---') {
    i = 1;
    for (; i < lines.length && lines[i].trim() !== '---'; i++) {
      const m = /^(\w+)\s*:\s*(.*)$/.exec(lines[i]);
      if (!m) continue;
      const [, k, v] = m;
      if (k === 'title') meta.title = v.trim();
      else if (k === 'minutes') meta.minutes = Number(v) || 15;
      else if (k === 'outcomes') meta.outcomes = v.replace(/[[\]]/g, '').split(',').map((s) => s.trim()).filter(Boolean);
    }
    i++;
  }
  let qn = 0;
  const blocks = parseBlocks(lines.slice(i), errors, () => `${idPrefix}${++qn}`);
  if (!meta.title) errors.push('missing title');
  return { meta, blocks, errors };
}

function parseBlocks(lines: string[], errors: string[], nextId: () => string): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ t: 'p', text: para.join(' ') });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const tr = line.trim();
    if (!tr) {
      flush();
      continue;
    }
    // fenced directive
    const fence = /^:::(\w+)\s*(.*)$/.exec(tr);
    if (fence) {
      flush();
      const [, kind, arg] = fence;
      const body: string[] = [];
      let j = i + 1;
      let depth = 0;
      for (; j < lines.length; j++) {
        const s = lines[j].trim();
        if (/^:::\w+/.test(s)) depth++;
        else if (s === ':::') {
          if (depth === 0) break;
          depth--;
        }
        body.push(lines[j]);
      }
      if (j >= lines.length && !['figure', 'sim'].includes(kind)) errors.push(`unclosed :::${kind}`);
      if (kind === 'figure' || kind === 'sim') {
        // one-line directives: the caption/text is the next non-empty line(s) up to ':::' or a blank line
        const cap: string[] = [];
        let k = i + 1;
        for (; k < lines.length && lines[k].trim() && lines[k].trim() !== ':::'; k++) cap.push(lines[k].trim());
        if (lines[k]?.trim() === ':::') k++;
        out.push(kind === 'figure' ? { t: 'figure', id: arg.trim(), caption: cap.join(' ') } : { t: 'sim', exerciseId: arg.trim(), text: cap.join(' ') });
        i = k - 1;
        continue;
      }
      i = j;
      if (kind === 'quiz') {
        const q = parseQuestion(body, arg, nextId(), errors);
        if (q) out.push({ t: 'quiz', q });
      } else if (kind === 'warning' || kind === 'tip' || kind === 'key' || kind === 'example') {
        out.push({ t: 'note', kind, blocks: parseBlocks(body, errors, nextId) });
      } else errors.push(`unknown directive :::${kind}`);
      continue;
    }
    const h = /^(#{2,3})\s+(.*)$/.exec(tr);
    if (h) {
      flush();
      out.push({ t: 'h', level: h[1].length as 2 | 3, text: h[2] });
      continue;
    }
    if (/^[-*]\s+/.test(tr) || /^\d+[.)]\s+/.test(tr)) {
      flush();
      const ordered = /^\d/.test(tr);
      const items: string[] = [];
      let j = i;
      for (; j < lines.length; j++) {
        const s = lines[j].trim();
        const m = ordered ? /^\d+[.)]\s+(.*)$/.exec(s) : /^[-*]\s+(.*)$/.exec(s);
        if (m) items.push(m[1]);
        else if (s && items.length && /^\s{2,}/.test(lines[j])) items[items.length - 1] += ' ' + s;
        else break;
      }
      out.push(ordered ? { t: 'ol', items } : { t: 'ul', items });
      i = j - 1;
      continue;
    }
    if (tr.startsWith('|')) {
      flush();
      const rows: string[][] = [];
      let j = i;
      for (; j < lines.length && lines[j].trim().startsWith('|'); j++) {
        const cells = lines[j].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
        rows.push(cells);
      }
      out.push({ t: 'table', head: rows[0] ?? [], rows: rows.slice(1) });
      i = j - 1;
      continue;
    }
    para.push(tr);
  }
  flush();
  return out;
}

function parseQuestion(body: string[], arg: string, id: string, errors: string[]): Question | null {
  const [typeArg, redSeal] = arg.trim().split(/\s+/);
  const type = (QTYPES.includes(typeArg as QuestionType) ? typeArg : 'knowledge') as QuestionType;
  if (typeArg && !QTYPES.includes(typeArg as QuestionType)) errors.push(`${id}: unknown question type "${typeArg}"`);
  const stem: string[] = [];
  const options: string[] = [];
  const explain: string[] = [];
  let answer = -1;
  for (const raw of body) {
    const s = raw.trim();
    if (!s) continue;
    if (s.startsWith('?')) stem.push(s.slice(1).trim());
    else if (s.startsWith('+ ')) {
      if (answer >= 0) errors.push(`${id}: more than one correct option`);
      answer = options.length;
      options.push(s.slice(2).trim());
    } else if (s.startsWith('- ')) options.push(s.slice(2).trim());
    else if (s.startsWith('>')) explain.push(s.slice(1).trim());
    else if (options.length === 0) stem.push(s);
    else explain.push(s);
  }
  if (!stem.length) errors.push(`${id}: no question`);
  if (options.length < 2) errors.push(`${id}: fewer than two options`);
  if (answer < 0) errors.push(`${id}: no correct option (mark it with +)`);
  if (!stem.length || options.length < 2 || answer < 0) return null;
  return { id, type, stem: stem.join(' '), options, answer, explain: explain.join(' '), redSeal };
}

/** Inline **bold** and *italic* as segments (rendered as <b>/<i>, never as HTML). */
export type Inline = { text: string; b?: boolean; i?: boolean };
export function inline(s: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ text: m[1], b: true });
    else out.push({ text: m[2], i: true });
    last = re.lastIndex;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

/** Every question in a lesson, in order (for unit quizzes and practice exams). */
export function questionsOf(blocks: Block[]): Question[] {
  const out: Question[] = [];
  for (const b of blocks) {
    if (b.t === 'quiz') out.push(b.q);
    else if (b.t === 'note') out.push(...questionsOf(b.blocks));
  }
  return out;
}
