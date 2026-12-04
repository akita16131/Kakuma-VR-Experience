/**
 * Renders lesson blocks as Preact nodes (never innerHTML: lesson files can be edited by anyone).
 */
import { useState } from 'preact/hooks';
import { t } from '../../i18n';
import { inline } from '../../curriculum/markdown';
import type { Block, Question } from '../../curriculum/types';
import { Icon } from '../icons';
import { Figure } from './figures';
import { exerciseById } from '../../exercises/registry';

export function Inline({ text }: { text: string }) {
  return (
    <>
      {inline(text).map((s) => (s.b ? <b>{s.text}</b> : s.i ? <i>{s.text}</i> : s.text))}
    </>
  );
}

const NOTE_ICON = { warning: 'warn', tip: 'star', key: 'check', example: 'book' } as const;

export function Blocks({ blocks, onAnswer }: { blocks: Block[]; onAnswer?: (q: Question, right: boolean) => void }) {
  return (
    <>
      {blocks.map((b) => {
        switch (b.t) {
          case 'h':
            return b.level === 2 ? (
              <h3>
                <Inline text={b.text} />
              </h3>
            ) : (
              <h4>
                <Inline text={b.text} />
              </h4>
            );
          case 'p':
            return (
              <p>
                <Inline text={b.text} />
              </p>
            );
          case 'ul':
          case 'ol': {
            const L = b.t === 'ul' ? 'ul' : 'ol';
            return (
              <L>
                {b.items.map((x) => (
                  <li>
                    <Inline text={x} />
                  </li>
                ))}
              </L>
            );
          }
          case 'note':
            return (
              <aside class={'lesson-note n-' + b.kind} role={b.kind === 'warning' ? 'alert' : 'note'}>
                <div class="note-head">
                  <Icon name={NOTE_ICON[b.kind]} /> <b>{t('learn.note.' + b.kind)}</b>
                </div>
                <Blocks blocks={b.blocks} onAnswer={onAnswer} />
              </aside>
            );
          case 'table':
            return (
              <div class="tscroll">
                <table class="lesson-table">
                  <thead>
                    <tr>
                      {b.head.map((h) => (
                        <th>
                          <Inline text={h} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r) => (
                      <tr>
                        {r.map((c) => (
                          <td>
                            <Inline text={c} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'quiz':
            return <CheckQuestion q={b.q} onAnswer={onAnswer} />;
          case 'figure':
            return <Figure id={b.id} caption={b.caption} />;
          case 'sim': {
            const ex = exerciseById(b.exerciseId);
            return (
              <a class="lesson-sim" href={'#/train/' + b.exerciseId} data-testid={'sim-' + b.exerciseId}>
                <Icon name="play" /> <b>{ex ? t(ex.titleKey) : b.exerciseId}</b> <span>{b.text}</span>
              </a>
            );
          }
        }
      })}
    </>
  );
}

/** An in-lesson check: answer, see right or wrong and why. */
export function CheckQuestion({ q, onAnswer }: { q: Question; onAnswer?: (q: Question, right: boolean) => void }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const done = chosen !== null;
  return (
    <div class="check-q" data-testid="check-q">
      <p class="q-stem">
        <Icon name="info" /> <Inline text={q.stem} />
      </p>
      <div class="q-options" role="radiogroup">
        {q.options.map((o, i) => {
          const state = !done ? '' : i === q.answer ? 'right' : i === chosen ? 'wrong' : '';
          return (
            <button
              class={'q-opt ' + state}
              disabled={done}
              aria-pressed={chosen === i}
              onClick={() => {
                setChosen(i);
                onAnswer?.(q, i === q.answer);
              }}
            >
              <span class="q-letter">{String.fromCharCode(65 + i)}</span> <Inline text={o} />
              {state === 'right' && <Icon name="check" />}
              {state === 'wrong' && <Icon name="x" />}
            </button>
          );
        })}
      </div>
      {done && (
        <p class={chosen === q.answer ? 'ok-text' : 'bad-text'} data-testid="q-feedback">
          <b>{t(chosen === q.answer ? 'learn.right' : 'learn.wrong')}</b> <Inline text={q.explain} />
        </p>
      )}
    </div>
  );
}
