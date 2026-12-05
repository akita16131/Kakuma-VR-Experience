/**
 * The curriculum: programmes → units → lessons, unit tests, Red Seal-style practice exams, the
 * practical logbook, and the Portfolio of Evidence. Routes (all under #/learn):
 *   /learn                         programmes
 *   /learn/p/<programme>           units of a programme
 *   /learn/u/<unit>                a unit: outcomes, lessons, tests, practicals
 *   /learn/l/<unit>/<lesson>       a lesson
 *   /learn/q/<unit>                the unit test
 *   /learn/exam/<welder|ast|ce>    Red Seal-style practice exam
 *   /learn/log/<unit>/<practical>  logbook entry for a practical task
 *   /learn/portfolio/<programme>   Portfolio of Evidence (printable) for the current learner
 */
import { useEffect, useMemo, useState } from 'preact/hooks';
import { t, lang } from '../../i18n';
import { Icon } from '../icons';
import { Card, Bar, BigButton } from '../components';
import { app } from '../app-state';
import { navigate, query } from '../router';
import { db, uid } from '../../store/db';
import type { LearningRecord, LogbookEntry, AttemptRecord } from '../../store/types';
import {
  PROGRAMMES,
  RED_SEAL,
  programmeById,
  unitById,
  unitsOfProgramme,
  lessonIdsOf,
  loadLesson,
  loadUnitLessons,
  unitQuestions,
  programmesOfUnit,
} from '../../curriculum/catalog';
import { questionsOf } from '../../curriculum/markdown';
import { mark, redSealExam, unitTest, PASS_PCT, type ExamPlan, type Marked } from '../../curriculum/exam';
import type { Lesson, Programme, Question, RedSealTrade, UnitContent } from '../../curriculum/types';
import { Blocks, Inline } from '../learn/render';
import { shrinkPhoto } from '../learn/photo';
import { exerciseById } from '../../exercises/registry';
import { online } from '../../sync/account';
import { AssignmentList } from './class';

const TRADE_ICON: Record<Programme['trade'], string> = { welding: 'weld', motor: 'torque', electrical: 'tester' };

// ---------------------------------------------------------------- data hooks --
function useLearner() {
  const st = app.use();
  return st.learnerId ?? 'guest';
}

function useRecords(learnerId: string) {
  const [recs, setRecs] = useState<{ learning: LearningRecord[]; logbook: LogbookEntry[]; attempts: AttemptRecord[] } | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    void Promise.all([db.learningOf(learnerId), db.logbookOf(learnerId), db.attemptsOf(learnerId)]).then(([learning, logbook, attempts]) => setRecs({ learning, logbook, attempts }));
  }, [learnerId, tick]);
  return { recs, reload: () => setTick((x) => x + 1) };
}

/** progress of one unit for one learner */
export function unitProgress(u: UnitContent, recs: { learning: LearningRecord[]; logbook: LogbookEntry[]; attempts: AttemptRecord[] }) {
  const lessons = lessonIdsOf(u.id);
  const read = lessons.filter((l) => recs.learning.some((r) => r.kind === 'lesson' && r.ref === `${u.id}/${l}`)).length;
  const quiz = recs.learning.find((r) => r.kind === 'quiz' && r.ref === u.id);
  const practicals = u.practicals.map((p) => {
    if (p.kind === 'sim') {
      const best = Math.max(-1, ...recs.attempts.filter((a) => a.exerciseId === p.exerciseId && a.result).map((a) => a.result!.overall));
      return { p, done: best >= PASS_PCT, best, logged: false };
    }
    const e = recs.logbook.filter((x) => x.unitId === u.id && x.practicalId === p.id);
    return { p, done: e.some((x) => x.status === 'signed'), best: -1, logged: e.length > 0 };
  });
  const parts = (lessons.length ? 1 : 0) + (lessons.length ? 1 : 0) + practicals.length;
  const got = (lessons.length ? read / lessons.length : 0) + (quiz && (quiz.best ?? 0) >= PASS_PCT ? 1 : 0) + practicals.filter((x) => x.done).length;
  return { lessons: lessons.length, read, quiz, practicals, pct: parts ? (100 * got) / parts : 0 };
}

// ------------------------------------------------------------------- router --
export function LearnPage({ route }: { route: string[] }) {
  const [view, a, b] = route;
  switch (view) {
    case 'p':
      return <ProgrammeView id={a} />;
    case 'u':
      return <UnitView id={a} />;
    case 'l':
      return <LessonView unitId={a} lessonId={b} />;
    case 'q':
      return <UnitTestView unitId={a} />;
    case 'exam':
      return <ExamView trade={a as RedSealTrade} />;
    case 'log':
      return <LogbookView unitId={a} practicalId={b} />;
    case 'portfolio':
      return <PortfolioView programmeId={a} />;
    case 'route':
      return <QualifyRoute />;
    default:
      return <ProgrammesView />;
  }
}

function Head({ back, icon, title, children }: { back: string; icon: string; title: string; children?: preact.ComponentChildren }) {
  return (
    <div class="page-head">
      <button class="icon-btn" onClick={() => navigate(back)} aria-label={t('common.back')}>
        <Icon name="back" />
      </button>
      <h2>
        <Icon name={icon} /> {title}
      </h2>
      {children}
    </div>
  );
}

// -------------------------------------------------------------- programmes ---
function ProgrammesView() {
  const learnerId = useLearner();
  const { recs } = useRecords(learnerId);
  const o = online.use();
  return (
    <div class="learn" data-testid="learn">
      <h2>
        <Icon name="grad" /> {t('learn.title')}
      </h2>
      {o.account?.role === 'learner' && o.assignments.length > 0 && (
        <Card>
          <h3>
            <Icon name="clipboard" /> {t('class.assignedToYou')}
          </h3>
          <AssignmentList items={o.assignments} />
        </Card>
      )}
      <Card class="note">
        <Icon name="info" /> {t('learn.honesty')}{' '}
        <a class="link" href="#/learn/route">
          {t('learn.howToQualify')}
        </a>
      </Card>
      {(['welding', 'motor', 'electrical'] as const).map((tr) => (
        <Card>
          <h3>
            <Icon name={TRADE_ICON[tr]} /> {t('learn.trade.' + tr)}
          </h3>
          <div class="prog-list">
            {PROGRAMMES.filter((p) => p.trade === tr).map((p) => {
              const us = unitsOfProgramme(p).filter((x) => x.unit);
              const pct = recs ? us.reduce((s, x) => s + unitProgress(x.unit!, recs).pct, 0) / Math.max(1, p.units.length) : 0;
              const written = us.filter((x) => lessonIdsOf(x.unit!.id).length > 0).length;
              return (
                <a class="prog" href={'#/learn/p/' + p.id} data-testid={'prog-' + p.id}>
                  <b>{p.title}</b>
                  <small>
                    {t('learn.units', { n: p.units.length })} · {t('learn.written', { n: written, of: p.units.length })}
                  </small>
                  <Bar value={pct} />
                </a>
              );
            })}
          </div>
          <a class="link" href={'#/learn/exam/' + { welding: 'welder', motor: 'ast', electrical: 'ce' }[tr]} data-testid={'exam-link-' + tr}>
            <Icon name="clipboard" size={18} /> {t('learn.examLink', { trade: RED_SEAL[({ welding: 'welder', motor: 'ast', electrical: 'ce' } as const)[tr]].name })}
          </a>
        </Card>
      ))}
    </div>
  );
}

// --------------------------------------------------------------- programme ---
function ProgrammeView({ id }: { id: string }) {
  const p = programmeById(id);
  const learnerId = useLearner();
  const { recs } = useRecords(learnerId);
  if (!p) return <p>{t('err.noExercise')}</p>;
  const rows = unitsOfProgramme(p);
  return (
    <div class="learn" data-testid={'programme-' + id}>
      <Head back="#/learn" icon={TRADE_ICON[p.trade]} title={p.title} />
      <p class="muted">
        {t('learn.cdacc')}: {p.cdaccName} · {t('learn.nita')}: {p.nitaComparable}*
      </p>
      {(['core', 'common', 'basic'] as const).map((kind) => (
        <Card>
          <h3>{t('learn.kind.' + kind)}</h3>
          <ul class="unit-list">
            {rows
              .filter((r) => r.ref.kind === kind)
              .map(({ ref, unit }) => {
                const pr = unit && recs ? unitProgress(unit, recs) : null;
                return (
                  <li>
                    <a class="unit-row" href={unit ? '#/learn/u/' + unit.id : undefined} data-testid={'unit-' + (unit?.id ?? ref.code)}>
                      <span>
                        <b>{ref.title}</b>
                        <br />
                        <small dir="ltr">{ref.code}</small>
                      </span>
                      <span class="unit-meta">
                        {pr && pr.lessons > 0 ? (
                          <>
                            <span class="chip">
                              <Icon name="book" size={16} /> {pr.read}/{pr.lessons}
                            </span>
                            {pr.quiz && (
                              <span class={'chip ' + ((pr.quiz.best ?? 0) >= PASS_PCT ? 'ok' : '')}>
                                <Icon name="clipboard" size={16} /> {Math.round(pr.quiz.best ?? 0)}%
                              </span>
                            )}
                          </>
                        ) : (
                          <span class="chip muted">{t('learn.outline')}</span>
                        )}
                        {pr && <Bar value={pr.pct} />}
                      </span>
                    </a>
                  </li>
                );
              })}
          </ul>
        </Card>
      ))}
      <p class="muted">
        <small>* {t('learn.nitaNote')}</small>
      </p>
      <BigButton icon="print" tone="plain" label={t('learn.portfolio')} onClick={() => navigate('#/learn/portfolio/' + p.id)} testid="open-portfolio" />
    </div>
  );
}

// -------------------------------------------------------------------- unit ---
function UnitView({ id }: { id: string }) {
  const u = unitById(id);
  const learnerId = useLearner();
  const { recs } = useRecords(learnerId);
  const [lessons, setLessons] = useState<Lesson[] | null>(null);
  useEffect(() => {
    if (u) void loadUnitLessons(u.id, lang()).then(setLessons);
  }, [id]);
  if (!u) return <p>{t('err.noExercise')}</p>;
  const pr = recs ? unitProgress(u, recs) : null;
  const progs = programmesOfUnit(u);
  const nq = lessons ? lessons.reduce((s, l) => s + questionsOf(l.blocks).length, 0) : 0;
  return (
    <div class="learn" data-testid={'unitview-' + id}>
      <Head back={progs[0] ? '#/learn/p/' + progs[0].id : '#/learn'} icon="book" title={u.title} />
      <p dir="ltr" class="muted">
        <small>{u.codes.join(' · ')}</small>
      </p>
      <p>{u.summary}</p>
      <Card>
        <h3>{t('learn.outcomes')}</h3>
        {!u.verified && <p class="badge warn">{t('learn.unverifiedOutcomes')}</p>}
        <ol>
          {u.outcomes.map((o) => (
            <li>{o.text}</li>
          ))}
        </ol>
        {u.redSeal.length > 0 && (
          <p class="muted">
            <small>
              {t('learn.redSealTasks')}:{' '}
              {u.redSeal
                .map((r) => {
                  const [tr, task] = r.split(':');
                  const bp = RED_SEAL[tr as RedSealTrade];
                  const tk = bp?.mwas.flatMap((m) => m.tasks).find((x) => x.id === task);
                  return `${bp?.name ?? tr} ${task}${tk ? ' ' + tk.title : ''}`;
                })
                .join('; ')}
            </small>
          </p>
        )}
      </Card>
      <Card>
        <h3>
          <Icon name="book" /> {t('learn.lessons')}
        </h3>
        {lessons === null ? (
          <p class="muted">{t('common.loading')}</p>
        ) : lessons.length === 0 ? (
          <p class="muted" data-testid="no-lessons">
            {t('learn.notWritten')}
          </p>
        ) : (
          <ol class="lesson-list">
            {lessons.map((l) => {
              const done = recs?.learning.some((r) => r.kind === 'lesson' && r.ref === `${u.id}/${l.id}`);
              return (
                <li>
                  <a href={`#/learn/l/${u.id}/${l.id}`} class={done ? 'done' : ''} data-testid={'lesson-' + l.id}>
                    {done && <Icon name="check" size={18} />} {l.title} <small class="muted">· {t('learn.minutes', { n: l.minutes })}</small>
                    {l.lang !== lang() && <small class="muted"> · EN</small>}
                  </a>
                </li>
              );
            })}
          </ol>
        )}
        {nq > 0 && (
          <BigButton icon="clipboard" label={t('learn.unitTest', { n: Math.min(nq, 30) }) + (pr?.quiz ? ` · ${t('learn.best')} ${Math.round(pr.quiz.best ?? 0)}%` : '')} onClick={() => navigate('#/learn/q/' + u.id)} testid="start-unit-test" />
        )}
      </Card>
      {u.practicals.length > 0 && (
        <Card>
          <h3>
            <Icon name="weld" /> {t('learn.practicals')}
          </h3>
          <ul class="practical-list">
            {u.practicals.map((p) => {
              const st = pr?.practicals.find((x) => x.p.id === p.id);
              return (
                <li data-testid={'practical-' + p.id}>
                  <div>
                    <b>{p.title}</b> <span class={'chip ' + (st?.done ? 'ok' : '')}>{st?.done ? t('learn.done') : p.kind === 'sim' ? t('learn.inTrainer') : st?.logged ? t('learn.awaiting') : t('learn.realEquipment')}</span>
                  </div>
                  <ol class="steps-small">
                    {p.steps.map((s) => (
                      <li>{s}</li>
                    ))}
                  </ol>
                  {p.safety && (
                    <p class="bad-text">
                      <Icon name="warn" size={18} /> {p.safety}
                    </p>
                  )}
                  {p.kind === 'sim' ? (
                    <a class="big plain" href={'#/train/' + p.exerciseId}>
                      <Icon name="play" /> {exerciseById(p.exerciseId!) ? t(exerciseById(p.exerciseId!)!.titleKey) : p.exerciseId}
                      {st && st.best >= 0 ? ` · ${t('learn.best')} ${Math.round(st.best)}` : ''}
                    </a>
                  ) : (
                    <a class="big plain" href={`#/learn/log/${u.id}/${p.id}`} data-testid={'log-' + p.id}>
                      <Icon name="camera" /> {t('learn.addEvidence')}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ lesson ---
function LessonView({ unitId, lessonId }: { unitId: string; lessonId: string }) {
  const learnerId = useLearner();
  const [l, setL] = useState<Lesson | null | undefined>(undefined);
  const [marked, setMarked] = useState(false);
  useEffect(() => {
    setL(undefined);
    setMarked(false);
    void loadLesson(unitId, lessonId, lang()).then(setL);
  }, [unitId, lessonId]);
  if (l === undefined) return <p class="muted">{t('common.loading')}</p>;
  if (!l) return <p>{t('err.noExercise')}</p>;
  const ids = lessonIdsOf(unitId);
  const i = ids.indexOf(lessonId);
  const next = ids[i + 1];
  const finish = async () => {
    await db.recordLearning(learnerId, 'lesson', `${unitId}/${lessonId}`, unitId);
    setMarked(true);
    // the academy returns to Home after each level, where the next one opens
    navigate(unitId === 'intro' ? '#/' : next ? `#/learn/l/${unitId}/${next}` : '#/learn/u/' + unitId);
  };
  return (
    <article class="learn lesson" data-testid="lesson">
      <Head back={unitId === 'intro' ? '#/' : '#/learn/u/' + unitId} icon="book" title={l.title} />
      <p class="muted">
        {t('learn.lessonOf', { n: i + 1, of: ids.length })} · {t('learn.minutes', { n: l.minutes })}
        {l.lang !== lang() && <> · {t('learn.englishOnly')}</>}
      </p>
      <Blocks blocks={l.blocks} />
      <div class="actions">
        <BigButton icon={next && unitId !== 'intro' ? 'play' : 'check'} label={t(unitId === 'intro' ? 'academy.levelDone' : next ? 'learn.doneNext' : 'learn.doneUnit')} onClick={() => void finish()} disabled={marked} testid="lesson-done" />
      </div>
    </article>
  );
}

// ------------------------------------------------------- unit test / exam ---
function QuestionRunner({ questions, onFinish, testid }: { questions: Question[]; onFinish: (answers: (number | null)[]) => void; testid: string }) {
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const q = questions[i];
  if (!q) return null;
  return (
    <Card class="runner">
      <p class="muted">
        {t('learn.questionOf', { n: i + 1, of: questions.length })} · {t('learn.qtype.' + q.type)}
      </p>
      <p class="q-stem big-text" data-testid={testid + '-stem'}>
        <Inline text={q.stem} />
      </p>
      <div class="q-options" role="radiogroup">
        {q.options.map((o, k) => (
          <button
            class={'q-opt ' + (answers[i] === k ? 'chosen' : '')}
            aria-pressed={answers[i] === k}
            onClick={() => {
              const a = [...answers];
              a[i] = k;
              setAnswers(a);
            }}
            data-testid={`${testid}-opt-${k}`}
          >
            <span class="q-letter">{String.fromCharCode(65 + k)}</span> <Inline text={o} />
          </button>
        ))}
      </div>
      <div class="actions">
        {i > 0 && <BigButton icon="back" tone="plain" label={t('learn.prev')} onClick={() => setI(i - 1)} />}
        {i < questions.length - 1 ? (
          <BigButton icon="play" label={t('cal.next')} onClick={() => setI(i + 1)} testid={testid + '-next'} />
        ) : (
          <BigButton icon="check" label={t('learn.submit')} onClick={() => onFinish(answers)} testid={testid + '-submit'} />
        )}
      </div>
    </Card>
  );
}

function Results({ m, title }: { m: Marked; title: string }) {
  const pass = m.pct >= PASS_PCT;
  return (
    <Card>
      <h3>{title}</h3>
      <p class={'big-text ' + (pass ? 'ok-text' : 'bad-text')} data-testid="test-result">
        {Math.round(m.pct)}% · {m.score}/{m.max} · {t(pass ? 'learn.passed' : 'learn.notYet', { pass: PASS_PCT })}
      </p>
      <p class="muted">
        {Object.entries(m.byType)
          .map(([k, v]) => `${t('learn.qtype.' + k)} ${v.right}/${v.of}`)
          .join(' · ')}
      </p>
      {m.wrong.length > 0 && <h4>{t('learn.review')}</h4>}
      <ol class="review">
        {m.wrong.map(({ q, chosen }) => (
          <li>
            <p>
              <Inline text={q.stem} />
            </p>
            <p class="bad-text">
              {t('learn.yourAnswer')}: {chosen >= 0 ? q.options[chosen] : '–'}
            </p>
            <p class="ok-text">
              {t('learn.rightAnswer')}: <Inline text={q.options[q.answer]} />
            </p>
            <p class="muted">
              <Inline text={q.explain} />
            </p>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function UnitTestView({ unitId }: { unitId: string }) {
  const u = unitById(unitId);
  const learnerId = useLearner();
  const [qs, setQs] = useState<Question[] | null>(null);
  const [result, setResult] = useState<Marked | null>(null);
  const seed = useMemo(() => Date.now() & 0xffffff, [unitId]);
  useEffect(() => {
    void unitQuestions(unitId).then((pool) => setQs(unitTest(pool, seed)));
  }, [unitId]);
  if (!u) return <p>{t('err.noExercise')}</p>;
  return (
    <div class="learn" data-testid="unit-test">
      <Head back={'#/learn/u/' + unitId} icon="clipboard" title={t('learn.unitTestTitle', { unit: u.title })} />
      {!qs ? (
        <p class="muted">{t('common.loading')}</p>
      ) : result ? (
        <>
          <Results m={result} title={u.title} />
          <BigButton icon="replay" label={t('train.again')} onClick={() => location.reload()} />
        </>
      ) : (
        <QuestionRunner
          questions={qs}
          testid="ut"
          onFinish={async (ans) => {
            const m = mark(qs, ans);
            await db.recordLearning(learnerId, 'quiz', unitId, unitId, m.score, m.max);
            setResult(m);
          }}
        />
      )}
    </div>
  );
}

function ExamView({ trade }: { trade: RedSealTrade }) {
  const bp = RED_SEAL[trade];
  const learnerId = useLearner();
  const size = Number(query().get('n')) || 25;
  const [plan, setPlan] = useState<ExamPlan | null>(null);
  const [result, setResult] = useState<Marked | null>(null);
  const [started, setStarted] = useState(false);
  useEffect(() => {
    // the pool: every question in every unit mapped to this Red Seal trade
    const units = PROGRAMMES.filter((p) => p.redSeal === trade)
      .flatMap((p) => unitsOfProgramme(p).map((x) => x.unit))
      .filter((u, i, a): u is UnitContent => !!u && a.indexOf(u) === i);
    void Promise.all(units.map((u) => unitQuestions(u.id))).then((qs) => setPlan(redSealExam(trade, bp, qs.flat(), size, Date.now() & 0xffffff)));
  }, [trade, size]);
  if (!bp) return <p>{t('err.noExercise')}</p>;
  return (
    <div class="learn" data-testid="exam">
      <Head back="#/learn" icon="clipboard" title={t('learn.examTitle', { trade: bp.name })} />
      <Card class="note">
        <Icon name="info" /> {t('learn.examNote', { n: bp.totalQuestions, pass: PASS_PCT })}
      </Card>
      {!plan ? (
        <p class="muted">{t('common.loading')}</p>
      ) : result ? (
        <Results m={result} title={t('learn.examTitle', { trade: bp.name })} />
      ) : !started ? (
        <Card>
          <p data-testid="exam-coverage">{t('learn.coverage', { pct: Math.round(plan.coveredShare * 100), n: plan.questions.length })}</p>
          <div class="tscroll">
            <table class="params" dir="ltr">
              <thead>
                <tr>
                  <th>{t('learn.task')}</th>
                  <th>{t('learn.official')}</th>
                  <th>{t('learn.available')}</th>
                  <th>{t('learn.drawn')}</th>
                </tr>
              </thead>
              <tbody>
                {plan.coverage.map((c) => (
                  <tr class={c.available ? '' : 'muted'}>
                    <td>
                      {c.task} {c.title}
                    </td>
                    <td>{c.official}</td>
                    <td>{c.available}</td>
                    <td>{c.drawn}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {plan.questions.length > 0 ? (
            <BigButton icon="play" label={t('learn.startExam', { n: plan.questions.length })} onClick={() => setStarted(true)} testid="start-exam" />
          ) : (
            <p class="muted">{t('learn.noQuestionsYet')}</p>
          )}
        </Card>
      ) : (
        <QuestionRunner
          questions={plan.questions}
          testid="ex"
          onFinish={async (ans) => {
            const m = mark(plan.questions, ans);
            await db.recordLearning(learnerId, 'exam', 'redseal:' + trade, undefined, m.score, m.max);
            setResult(m);
          }}
        />
      )}
    </div>
  );
}

// ----------------------------------------------------------------- logbook ---
function LogbookView({ unitId, practicalId }: { unitId: string; practicalId: string }) {
  const u = unitById(unitId);
  const p = u?.practicals.find((x) => x.id === practicalId);
  const learnerId = useLearner();
  const [entries, setEntries] = useState<LogbookEntry[]>([]);
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const load = () => void db.logbookOf(learnerId).then((es) => setEntries(es.filter((e) => e.unitId === unitId && e.practicalId === practicalId).sort((a, b) => b.createdAt - a.createdAt)));
  useEffect(load, [learnerId, unitId, practicalId]);
  if (!u || !p) return <p>{t('err.noExercise')}</p>;
  return (
    <div class="learn" data-testid="logbook">
      <Head back={'#/learn/u/' + unitId} icon="camera" title={p.title} />
      <Card>
        <h3>{t('learn.whatToDo')}</h3>
        <ol>
          {p.steps.map((s) => (
            <li>{s}</li>
          ))}
        </ol>
        <h4>{t('learn.instructorChecks')}</h4>
        <ul>
          {p.criteria.map((s) => (
            <li>{s}</li>
          ))}
        </ul>
        {p.safety && (
          <p class="bad-text">
            <Icon name="warn" size={18} /> {p.safety}
          </p>
        )}
      </Card>
      <Card>
        <h3>{t('learn.newEvidence')}</h3>
        <label class="big plain file">
          <Icon name="camera" /> {t('learn.addPhoto')}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            data-testid="photo-input"
            onChange={async (e) => {
              const files = Array.from((e.target as HTMLInputElement).files ?? []);
              setBusy(true);
              const shrunk = await Promise.all(files.slice(0, 4).map((f) => shrinkPhoto(f).catch(() => null)));
              setPhotos([...photos, ...shrunk.filter((x): x is string => !!x)].slice(0, 6));
              setBusy(false);
            }}
          />
        </label>
        <div class="thumbs">
          {photos.map((src, i) => (
            <button class="thumb" onClick={() => setPhotos(photos.filter((_, k) => k !== i))} aria-label={t('common.delete')}>
              <img src={src} alt="" />
            </button>
          ))}
        </div>
        <textarea rows={4} value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} placeholder={t('learn.notePlaceholder')} aria-label={t('learn.notePlaceholder')} data-testid="evidence-note" />
        <BigButton
          icon="upload"
          label={t('learn.submitEvidence')}
          disabled={busy || (!note.trim() && photos.length === 0)}
          onClick={async () => {
            const now = Date.now();
            await db.saveLogbook({ id: uid(), learnerId, unitId, practicalId, note: note.trim(), photos, status: 'submitted', createdAt: now, updatedAt: now });
            setNote('');
            setPhotos([]);
            load();
          }}
          testid="submit-evidence"
        />
      </Card>
      {entries.length > 0 && (
        <Card>
          <h3>{t('learn.yourEvidence')}</h3>
          {entries.map((e) => (
            <div class={'log-entry s-' + e.status} data-testid="log-entry">
              <p>
                <span class={'chip ' + (e.status === 'signed' ? 'ok' : e.status === 'returned' ? 'warn' : '')}>{t('learn.status.' + e.status)}</span> <small class="muted">{new Date(e.createdAt).toLocaleString()}</small>
              </p>
              {e.note && <p>{e.note}</p>}
              <div class="thumbs">
                {e.photos.map((src) => (
                  <img src={src} alt="" />
                ))}
              </div>
              {e.instructorNote && (
                <p class="muted">
                  <Icon name="user" size={16} /> {e.instructorNote}
                </p>
              )}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

// --------------------------------------------------------------- portfolio ---
function PortfolioView({ programmeId }: { programmeId: string }) {
  const p = programmeById(programmeId);
  const st = app.use();
  const learnerId = useLearner();
  const learner = st.learners.find((l) => l.id === learnerId);
  const { recs } = useRecords(learnerId);
  if (!p) return <p>{t('err.noExercise')}</p>;
  if (!recs) return <p class="muted">{t('common.loading')}</p>;
  const simulated = recs.attempts.some((a) => a.simulated) || !!learner?.simulated;
  return (
    <div class="learn portfolio evidence" data-testid="portfolio">
      <div class="no-print actions">
        <BigButton icon="print" label={t('inst.print')} onClick={() => print()} />
        <BigButton icon="back" tone="plain" label={t('common.back')} onClick={() => navigate('#/learn/p/' + p.id)} />
      </div>
      <h2>{t('learn.portfolioTitle')}</h2>
      <p>
        <b>{t('home.learner')}:</b> {learner?.name ?? t('learn.guest')} · <b>{t('learn.qualification')}:</b> {p.cdaccName} · <b>{t('ev.generated')}:</b> {new Date().toLocaleString()}
      </p>
      {simulated && <p class="sim-warning">{t('ev.simWarning')}</p>}
      <p class="muted">{t('learn.portfolioNote')}</p>
      {unitsOfProgramme(p).map(({ ref, unit }) => {
        const pr = unit ? unitProgress(unit, recs) : null;
        return (
          <section class="pf-unit">
            <h3>
              {ref.title} <small dir="ltr">({ref.code})</small>
            </h3>
            {!unit || !pr ? (
              <p class="muted">–</p>
            ) : (
              <table class="params">
                <tbody>
                  <tr>
                    <td>{t('learn.lessons')}</td>
                    <td>
                      {pr.read}/{pr.lessons}
                    </td>
                  </tr>
                  <tr>
                    <td>{t('learn.unitTestShort')}</td>
                    <td>{pr.quiz ? `${Math.round(pr.quiz.best ?? 0)}% (${pr.quiz.attempts}×)` : '–'}</td>
                  </tr>
                  {pr.practicals.map((x) => {
                    const ev = recs.logbook.filter((e) => e.unitId === unit.id && e.practicalId === x.p.id);
                    return (
                      <tr>
                        <td>{x.p.title}</td>
                        <td>
                          {x.p.kind === 'sim'
                            ? x.best >= 0
                              ? `${t('learn.best')} ${Math.round(x.best)} (${t('learn.simulator')}${simulated ? ', ' + t('sim.label') : ''})`
                              : '–'
                            : ev.length
                              ? ev.map((e) => (
                                  <div>
                                    {t('learn.status.' + e.status)} {e.signedBy ? `· ${e.signedBy}` : ''} {e.signedAt ? new Date(e.signedAt).toLocaleDateString() : ''} · {e.photos.length} {t('learn.photos')}
                                    {e.note && <div class="muted">{e.note}</div>}
                                    <div class="thumbs">
                                      {e.photos.slice(0, 3).map((src) => (
                                        <img src={src} alt="" />
                                      ))}
                                    </div>
                                  </div>
                                ))
                              : '–'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        );
      })}
      <p class="sign-line">{t('ev.sign')}</p>
    </div>
  );
}

// --------------------------------------------------------- route to a qualification
export function QualifyRoute() {
  return (
    <div class="learn" data-testid="qualify">
      <Head back="#/learn" icon="grad" title={t('learn.howToQualify')} />
      <Card>
        <ol class="route">
          {[1, 2, 3, 4, 5].map((i) => (
            <li>
              <b>{t(`learn.route${i}.title`)}</b>
              <p>{t(`learn.route${i}.text`)}</p>
            </li>
          ))}
        </ol>
        <p class="muted">{t('learn.routeSources')}</p>
      </Card>
    </div>
  );
}
