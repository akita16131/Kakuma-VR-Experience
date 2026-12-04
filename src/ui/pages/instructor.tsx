import { useEffect, useState } from 'preact/hooks';
import { t, fmt } from '../../i18n';
import { Icon } from '../icons';
import { Card, CursorBadge, SimBadge } from '../components';
import { app, refreshLearners } from '../app-state';
import { db, exportBackup, importBackup, uid } from '../../store/db';
import { hashPin, verifyPin, type PinHash } from '../../store/crypto';
import { attemptsCsv, download } from '../../store/export';
import type { Assignment, AttemptRecord, Learner, LogbookEntry } from '../../store/types';
import { unitById } from '../../curriculum/catalog';
import { exerciseById, exercises, skillsOf } from '../../exercises/registry';
import { tradeUi } from '../trades';
import { createDemoClass } from '../../exercises/demo';
import { evaluateCompetencies } from '../../exercises/competencies';
import { getWeldingStandards, setWeldingStandards } from '../../exercises/welding';
import { WELDING_STANDARDS, cloneStandards, type WeldingStandards } from '../../domain/welding/standards';
import { navigate } from '../router';
import { BackupError } from '../../store/migrations';

let unlocked = false;

function PinGate({ onOk }: { onOk: () => void }) {
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [hash, setHash] = useState<PinHash | null | undefined>(undefined);
  const [err, setErr] = useState('');
  useEffect(() => {
    void db.setting<PinHash | null>('pinHash', null).then(setHash);
  }, []);
  if (hash === undefined) return <p class="muted">{t('common.loading')}</p>;
  const setNew = !hash;
  return (
    <Card class="pin">
      <h3>
        <Icon name="lock" /> {t(setNew ? 'pin.set' : 'pin.enter')}
      </h3>
      <p class="muted">{t('pin.note')}</p>
      <input type="password" inputMode="numeric" autocomplete="off" value={pin} onInput={(e) => setPin((e.target as HTMLInputElement).value)} aria-label={t('pin.label')} data-testid="pin" />
      {setNew && <input type="password" inputMode="numeric" autocomplete="off" value={pin2} onInput={(e) => setPin2((e.target as HTMLInputElement).value)} aria-label={t('pin.again')} placeholder={t('pin.again')} data-testid="pin2" />}
      {err && <p class="bad-text">{t(err)}</p>}
      <button
        class="big primary"
        data-testid="pin-ok"
        onClick={async () => {
          if (setNew) {
            if (!/^\d{4,8}$/.test(pin)) return setErr('pin.format');
            if (pin !== pin2) return setErr('pin.mismatch');
            await db.saveSetting('pinHash', hashPin(pin));
            unlocked = true;
            onOk();
          } else if (verifyPin(pin, hash)) {
            unlocked = true;
            onOk();
          } else setErr('pin.wrong');
        }}
      >
        <Icon name="check" /> {t('common.ok')}
      </button>
    </Card>
  );
}

export function InstructorPage({ tab, sub }: { tab?: string; sub?: string }) {
  const [ok, setOk] = useState(unlocked);
  if (!ok) return <PinGate onOk={() => setOk(true)} />;
  if (tab === 'evidence' && sub) return <EvidenceReport learnerId={sub} />;
  const tabs = ['learners', 'logbook', 'assign', 'class', 'export', 'standards'];
  const cur = tabs.includes(tab ?? '') ? tab! : 'learners';
  return (
    <div class="instructor" data-testid="instructor">
      <h2>
        <Icon name="lock" /> {t('nav.instructor')}
      </h2>
      <nav class="tabs" role="tablist">
        {tabs.map((x) => (
          <a href={'#/instructor/' + x} class={x === cur ? 'on' : ''} role="tab" aria-selected={x === cur} data-testid={'tab-' + x}>
            {t('inst.' + x)}
          </a>
        ))}
      </nav>
      {cur === 'learners' && <Learners />}
      {cur === 'assign' && <Assign />}
      {cur === 'class' && <ClassView />}
      {cur === 'export' && <ExportTab />}
      {cur === 'standards' && <Standards />}
      {cur === 'logbook' && <LogbookReview />}
    </div>
  );
}

function Learners() {
  const st = app.use();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState('');
  return (
    <>
      <Card>
        <h3>
          <Icon name="plus" /> {t('inst.addLearner')}
        </h3>
        <p class="muted">{t('inst.privacy')}</p>
        <div class="row">
          <input value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} maxLength={40} placeholder={t('inst.nameOrId')} data-testid="learner-name" />
          <button
            class="big primary"
            data-testid="add-learner"
            onClick={async () => {
              if (!name.trim()) return;
              await db.saveLearner({ id: uid(), name: name.trim(), createdAt: Date.now(), simulated: false });
              setName('');
              await refreshLearners();
            }}
          >
            <Icon name="plus" /> {t('common.add')}
          </button>
        </div>
      </Card>
      <Card>
        <h3>
          <Icon name="users" /> {t('inst.learners')} ({st.learners.length})
        </h3>
        <ul class="learners">
          {st.learners.map((l) => (
            <li>
              <span>
                {l.name} {l.simulated && <SimBadge />}
              </span>
              <a class="link" href={'#/progress/' + l.id}>
                {t('nav.progress')}
              </a>
              <a class="link" href={'#/instructor/evidence/' + l.id}>
                {t('inst.evidence')}
              </a>
              <button
                class="icon-btn"
                aria-label={t('common.delete')}
                onClick={async () => {
                  if (!confirm(t('inst.confirmDelete', { name: l.name }))) return;
                  await db.deleteLearner(l.id);
                  await refreshLearners();
                }}
              >
                <Icon name="trash" />
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <h3>
          <Icon name="chip" /> {t('inst.demo')}
        </h3>
        <p class="muted">{t('inst.demoNote')}</p>
        <button
          class="big plain"
          disabled={!!busy}
          data-testid="make-demo"
          onClick={async () => {
            setBusy('0');
            await createDemoClass((d, n) => setBusy(`${d}/${n}`));
            setBusy('');
            await refreshLearners();
          }}
        >
          <Icon name="users" /> {busy ? t('inst.demoBusy', { p: busy }) : t('inst.demoBtn')}
        </button>
      </Card>
    </>
  );
}

function Assign() {
  const st = app.use();
  const [list, setList] = useState<Assignment[]>([]);
  const [exId, setExId] = useState(exercises()[0].id);
  const [who, setWho] = useState<string[] | 'all'>('all');
  const def = exerciseById(exId)!;
  const base = def.defaultConfig() as { bands?: Record<string, { lo: number; hi: number }>; requiredLengthMm?: number };
  const [bands, setBands] = useState<Record<string, { lo: number; hi: number }>>(base.bands ?? {});
  const [note, setNote] = useState('');
  useEffect(() => {
    void db.assignments().then(setList);
  }, []);
  useEffect(() => setBands((def.defaultConfig() as { bands?: Record<string, { lo: number; hi: number }> }).bands ?? {}), [exId]);
  return (
    <>
      <Card>
        <h3>
          <Icon name="flag" /> {t('inst.newAssign')}
        </h3>
        <label class="row">
          <span>{t('inst.exercise')}</span>
          <select value={exId} onChange={(e) => setExId((e.target as HTMLSelectElement).value)} data-testid="assign-ex">
            {exercises().map((e) => (
              <option value={e.id}>{t(e.titleKey)}</option>
            ))}
          </select>
        </label>
        <div class="seg wrap">
          <button class={who === 'all' ? 'on' : ''} onClick={() => setWho('all')}>
            {t('inst.everyone')}
          </button>
          {st.learners.map((l) => (
            <button
              class={who !== 'all' && who.includes(l.id) ? 'on' : ''}
              onClick={() => setWho(who === 'all' ? [l.id] : who.includes(l.id) ? who.filter((x) => x !== l.id) : [...who, l.id])}
            >
              {l.name}
            </button>
          ))}
        </div>
        {Object.keys(bands).length > 0 && (
          <table class="bands">
            <thead>
              <tr>
                <th>{t('report.param')}</th>
                <th>{t('inst.min')}</th>
                <th>{t('inst.max')}</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(bands).map(([k, b]) => (
                <tr>
                  <td>{t('param.' + k)}</td>
                  <td>
                    <input type="number" step="0.1" value={b.lo} onInput={(e) => setBands({ ...bands, [k]: { ...b, lo: +(e.target as HTMLInputElement).value } })} />
                  </td>
                  <td>
                    <input type="number" step="0.1" value={b.hi} onInput={(e) => setBands({ ...bands, [k]: { ...b, hi: +(e.target as HTMLInputElement).value } })} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <input value={note} onInput={(e) => setNote((e.target as HTMLInputElement).value)} placeholder={t('inst.note')} />
        <button
          class="big primary"
          data-testid="save-assign"
          onClick={async () => {
            const changed: Record<string, unknown> = {};
            for (const [k, b] of Object.entries(bands)) if (JSON.stringify(b) !== JSON.stringify(base.bands?.[k])) changed[k] = b;
            const a: Assignment = { id: uid(), exerciseId: exId, learnerIds: who, overrides: Object.keys(changed).length ? { bands: changed } : {}, note, createdAt: Date.now() };
            await db.saveAssignment(a);
            setList(await db.assignments());
          }}
        >
          <Icon name="check" /> {t('common.save')}
        </button>
      </Card>
      <Card>
        <h3>{t('inst.assignments')}</h3>
        <ul class="learners">
          {list.map((a) => (
            <li>
              <span>
                {t(exerciseById(a.exerciseId)?.titleKey ?? a.exerciseId)} → {a.learnerIds === 'all' ? t('inst.everyone') : a.learnerIds.map((id) => st.learners.find((l) => l.id === id)?.name ?? id).join(', ')} {a.note && `· ${a.note}`}{' '}
                {Object.keys((a.overrides as { bands?: object }).bands ?? {}).length > 0 && <span class="badge">{t('inst.customTol')}</span>}
              </span>
              <button
                class="icon-btn"
                aria-label={t('common.delete')}
                onClick={async () => {
                  await db.deleteAssignment(a.id);
                  setList(await db.assignments());
                }}
              >
                <Icon name="trash" />
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function ClassView() {
  const st = app.use();
  const [atts, setAtts] = useState<AttemptRecord[]>([]);
  const [cls, setCls] = useState<'hardware' | 'cursor'>('hardware');
  useEffect(() => {
    void db.attempts().then(setAtts);
  }, []);
  const exs = exercises();
  return (
    <Card>
      <h3>
        <Icon name="users" /> {t('inst.class')}
      </h3>
      <div class="seg">
        <button class={cls === 'hardware' ? 'on' : ''} onClick={() => setCls('hardware')}>
          {t('progress.hardware')}
        </button>
        <button class={cls === 'cursor' ? 'on' : ''} onClick={() => setCls('cursor')}>
          {t('progress.cursor')}
        </button>
      </div>
      <div class="scroll-x">
        <table class="class" data-testid="class-table">
          <thead>
            <tr>
              <th>{t('home.learner')}</th>
              {exs.map((e) => (
                <th title={t(e.titleKey)}>
                  <span class="th-ex">{t(e.titleKey)}</span>
                </th>
              ))}
              <th>{t('progress.competencies')}</th>
            </tr>
          </thead>
          <tbody>
            {st.learners.map((l) => {
              const mine = atts.filter((a) => a.learnerId === l.id);
              const comps = evaluateCompetencies(mine, skillsOf);
              return (
                <tr>
                  <td>
                    <a class="link" href={'#/progress/' + l.id}>
                      {l.name}
                    </a>{' '}
                    {l.simulated && <SimBadge />}
                  </td>
                  {exs.map((e) => {
                    const list = mine.filter((a) => a.exerciseId === e.id && a.inputClass === cls && a.result);
                    if (!list.length) return <td class="muted">–</td>;
                    const best = Math.max(...list.map((a) => a.result!.overall));
                    const last = list.sort((a, b) => b.startedAt - a.startedAt)[0];
                    return (
                      <td>
                        <b dir="ltr">{Math.round(best)}</b> <small>({list.length})</small>
                        <br />
                        <small>{last.result!.verdicts.map((v) => t('verdict.' + v)).join(', ')}</small>
                      </td>
                    );
                  })}
                  <td dir="ltr">
                    {comps.filter((c) => c.met).length}/{comps.length}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function ExportTab() {
  const st = app.use();
  const [msg, setMsg] = useState('');
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  return (
    <>
      <Card>
        <h3>
          <Icon name="download" /> {t('inst.csv')}
        </h3>
        <p class="muted">{t('inst.csvNote')}</p>
        <button
          class="big primary"
          data-testid="export-csv"
          onClick={async () => {
            const atts = await db.attempts();
            const csv = attemptsCsv(atts, await db.learners(), {
              exerciseTitle: (id) => t(exerciseById(id)?.titleKey ?? id),
              summary: (a) => {
                const d = exerciseById(a.exerciseId);
                return d && a.result ? tradeUi(d.trade).summary(a.result) : '';
              },
            });
            download(`kakuma-attempts-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv');
          }}
        >
          <Icon name="download" /> CSV
        </button>
      </Card>
      <Card>
        <h3>
          <Icon name="print" /> {t('inst.evidence')}
        </h3>
        <ul class="learners">
          {st.learners.map((l) => (
            <li>
              <span>{l.name}</span>
              <a class="link" href={'#/instructor/evidence/' + l.id} data-testid={'evidence-' + l.id}>
                {t('inst.openEvidence')}
              </a>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <h3>
          <Icon name="upload" /> {t('inst.backup')}
        </h3>
        <p class="muted">{t('inst.backupNote')}</p>
        <button
          class="big primary"
          data-testid="export-backup"
          onClick={async () => {
            const b = await exportBackup(__APP_VERSION__);
            download(`kakuma-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(b), 'application/json');
          }}
        >
          <Icon name="download" /> {t('inst.backupBtn')}
        </button>
        <div class="seg">
          <button class={mode === 'merge' ? 'on' : ''} onClick={() => setMode('merge')}>
            {t('inst.merge')}
          </button>
          <button class={mode === 'replace' ? 'on' : ''} onClick={() => setMode('replace')}>
            {t('inst.replace')}
          </button>
        </div>
        <label class="big plain file">
          <Icon name="upload" /> {t('inst.restoreBtn')}
          <input
            type="file"
            accept=".json,application/json"
            data-testid="restore-file"
            onChange={async (e) => {
              const f = (e.target as HTMLInputElement).files?.[0];
              if (!f) return;
              try {
                const r = await importBackup(JSON.parse(await f.text()), mode);
                setMsg(t('inst.restored', { learners: r.learners, attempts: r.attempts }));
                await refreshLearners();
              } catch (err) {
                setMsg(t(err instanceof BackupError ? err.message : 'backup.bad'));
              }
            }}
          />
        </label>
        {msg && (
          <p class="ok-text" data-testid="restore-msg">
            {msg}
          </p>
        )}
      </Card>
    </>
  );
}

function Standards() {
  const [std, setStd] = useState<WeldingStandards>(cloneStandards(getWeldingStandards()));
  const [saved, setSaved] = useState(false);
  const tech = std.technique as unknown as Record<string, { min?: number; max?: number; source: string; verified: boolean; note?: string }>;
  const save = async (s: WeldingStandards) => {
    setWeldingStandards(s);
    await db.saveStandards('welding', s);
    setSaved(true);
  };
  return (
    <Card>
      <h3>
        <Icon name="book" /> {t('inst.standards')}
      </h3>
      <p class="muted">{t('inst.standardsNote')}</p>
      <h4>{t('trade.welding')}</h4>
      <table class="bands">
        <thead>
          <tr>
            <th>{t('report.param')}</th>
            <th>{t('inst.min')}</th>
            <th>{t('inst.max')}</th>
            <th>{t('inst.source')}</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(tech)
            .filter(([, v]) => v.min !== undefined)
            .map(([k, v]) => (
              <tr>
                <td>{t('std.' + k)}</td>
                <td>
                  <input type="number" step="0.1" value={v.min} onInput={(e) => setStd({ ...std, technique: { ...std.technique, [k]: { ...v, min: +(e.target as HTMLInputElement).value, verified: false, note: 'edited by instructor' } } })} />
                </td>
                <td>
                  <input type="number" step="0.1" value={v.max} onInput={(e) => setStd({ ...std, technique: { ...std.technique, [k]: { ...v, max: +(e.target as HTMLInputElement).value, verified: false, note: 'edited by instructor' } } })} />
                </td>
                <td>
                  <small>{std.sources[v.source]?.title ?? v.source}</small> {v.verified ? <span class="badge ok">{t('src.verified')}</span> : <span class="badge warn">{t('src.unverified')}</span>}
                </td>
              </tr>
            ))}
          {(['E6013', 'E7018'] as const).flatMap((el) =>
            (['2.5', '3.2', '4.0'] as const).map((d) => {
              const c = std.electrodes[el].sizes[d].currentA;
              return (
                <tr>
                  <td dir="ltr">
                    {el} {d} mm · A
                  </td>
                  <td>
                    <input type="number" step="5" value={c.min} onInput={(e) => setStd(withCurrent(std, el, d, { min: +(e.target as HTMLInputElement).value }))} />
                  </td>
                  <td>
                    <input type="number" step="5" value={c.max} onInput={(e) => setStd(withCurrent(std, el, d, { max: +(e.target as HTMLInputElement).value }))} />
                  </td>
                  <td>
                    <small>{std.sources[c.source]?.title ?? c.source}</small> {c.verified ? <span class="badge ok">{t('src.verified')}</span> : <span class="badge warn">{t('src.unverified')}</span>}
                  </td>
                </tr>
              );
            }),
          )}
        </tbody>
      </table>
      <div class="actions">
        <button class="big primary" onClick={() => void save(std)} data-testid="save-standards">
          <Icon name="check" /> {t('common.save')}
        </button>
        <button
          class="big plain"
          onClick={async () => {
            const d = cloneStandards(WELDING_STANDARDS);
            setStd(d);
            setWeldingStandards(d);
            await db.resetStandards('welding');
          }}
        >
          {t('inst.resetStandards')}
        </button>
      </div>
      {saved && <p class="ok-text">{t('common.saved')}</p>}
    </Card>
  );
}

function withCurrent(std: WeldingStandards, el: 'E6013' | 'E7018', d: '2.5' | '3.2' | '4.0', p: { min?: number; max?: number }): WeldingStandards {
  const s = cloneStandards(std);
  Object.assign(s.electrodes[el].sizes[d].currentA, p, { verified: false, note: 'edited by instructor' });
  return s;
}

/** Printable evidence report for one learner (browser print → PDF). */
function EvidenceReport({ learnerId }: { learnerId: string }) {
  const [data, setData] = useState<{ l: Learner | undefined; atts: AttemptRecord[] } | null>(null);
  useEffect(() => {
    void (async () => setData({ l: (await db.learners()).find((x) => x.id === learnerId), atts: await db.attemptsOf(learnerId) }))();
  }, [learnerId]);
  if (!data) return <p class="muted">{t('common.loading')}</p>;
  const { l, atts } = data;
  const comps = evaluateCompetencies(atts, skillsOf);
  const anySim = atts.some((a) => a.simulated) || l?.simulated;
  return (
    <div class="evidence" data-testid="evidence">
      <div class="no-print actions">
        <button class="big primary" onClick={() => window.print()}>
          <Icon name="print" /> {t('inst.print')}
        </button>
        <button class="big plain" onClick={() => navigate('#/instructor/export')}>
          <Icon name="back" /> {t('common.back')}
        </button>
      </div>
      <h1>{t('ev.title')}</h1>
      <p>
        <b>{t('home.learner')}:</b> {l?.name ?? learnerId} · <b>{t('ev.generated')}:</b> {new Date().toLocaleString()} · {t('app.name')} v{__APP_VERSION__}
      </p>
      {anySim && <p class="sim-warning">{t('ev.simWarning')}</p>}
      <p class="muted">{t('ev.honesty')}</p>
      <h2>{t('progress.competencies')}</h2>
      <table class="ev-table">
        <thead>
          <tr>
            <th>{t('ev.competency')}</th>
            <th>{t('ev.status')}</th>
            <th>{t('ev.evidence')}</th>
          </tr>
        </thead>
        <tbody>
          {comps.map((c) => (
            <tr>
              <td>{t(c.comp.labelKey)}</td>
              <td>{c.met ? `✓ ${t('ev.met')}` : `✗ ${t('ev.notYet')}`}</td>
              <td>
                {c.evidence
                  ? `${new Date(c.evidence.startedAt).toLocaleDateString()} · ${t(exerciseById(c.evidence.exerciseId)?.titleKey ?? '')} · ${Math.round(c.evidence.result!.overall)} ${c.evidence.simulated ? '(' + t('sim.label') + ')' : ''} ${c.evidence.inputClass === 'cursor' ? '(' + t('cursor.label') + ')' : ''}`
                  : '–'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>{t('progress.attempts')}</h2>
      <table class="ev-table">
        <thead>
          <tr>
            <th>{t('ev.date')}</th>
            <th>{t('inst.exercise')}</th>
            <th>{t('report.score')}</th>
            <th>{t('ev.input')}</th>
            <th>{t('ev.result')}</th>
          </tr>
        </thead>
        <tbody>
          {[...atts]
            .sort((a, b) => a.startedAt - b.startedAt)
            .map((a) => {
              const d = exerciseById(a.exerciseId);
              return (
                <tr>
                  <td>{new Date(a.startedAt).toLocaleString()}</td>
                  <td>{t(d?.titleKey ?? a.exerciseId)}</td>
                  <td dir="ltr">{a.result ? fmt(a.result.overall, 0) : '–'}</td>
                  <td>
                    {t('src.' + (a.inputKind === 'pointer' ? 'cursor' : a.inputKind))} {a.simulated && <SimBadge />} <CursorBadge show={a.inputClass === 'cursor'} />
                  </td>
                  <td>{a.result && d ? tradeUi(d.trade).summary(a.result) : ''}</td>
                </tr>
              );
            })}
        </tbody>
      </table>
      <p class="sign">{t('ev.sign')}</p>
    </div>
  );
}

/** Practical evidence submitted by learners: sign off or return with a note. */
function LogbookReview() {
  const st = app.use();
  const [entries, setEntries] = useState<LogbookEntry[]>([]);
  const [show, setShow] = useState<'submitted' | 'all'>('submitted');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [signer, setSigner] = useState('');
  const load = () => void db.logbook().then((es) => setEntries(es.sort((a, b) => b.createdAt - a.createdAt)));
  useEffect(() => {
    load();
    // the saved name only fills an empty field: never overwrite what the instructor has typed
    void db.setting('signerName', '').then((v) => setSigner((cur) => cur || v));
  }, []);
  const decide = async (e: LogbookEntry, status: 'signed' | 'returned') => {
    await db.saveSetting('signerName', signer);
    await db.saveLogbook({ ...e, status, instructorNote: notes[e.id] ?? e.instructorNote, signedBy: status === 'signed' ? signer || undefined : undefined, signedAt: status === 'signed' ? Date.now() : undefined });
    load();
  };
  const list = entries.filter((e) => show === 'all' || e.status === 'submitted');
  return (
    <Card>
      <h3>
        <Icon name="clipboard" /> {t('inst.logbook')}
      </h3>
      <p class="muted">{t('inst.logbookNote')}</p>
      <label class="row">
        <span>{t('inst.signerName')}</span>
        <input value={signer} onInput={(e) => setSigner((e.target as HTMLInputElement).value)} maxLength={60} data-testid="signer" />
      </label>
      <div class="seg">
        <button class={show === 'submitted' ? 'on' : ''} onClick={() => setShow('submitted')}>
          {t('learn.status.submitted')} ({entries.filter((e) => e.status === 'submitted').length})
        </button>
        <button class={show === 'all' ? 'on' : ''} onClick={() => setShow('all')}>
          {t('inst.allEntries')} ({entries.length})
        </button>
      </div>
      {list.length === 0 && <p class="muted">{t('inst.noEvidence')}</p>}
      {list.map((e) => {
        const u = unitById(e.unitId);
        const p = u?.practicals.find((x) => x.id === e.practicalId);
        const who = st.learners.find((l) => l.id === e.learnerId)?.name ?? e.learnerId;
        return (
          <div class={'log-entry s-' + e.status} data-testid="review-entry">
            <p>
              <b>{who}</b> · {p?.title ?? e.practicalId} <small class="muted">({u?.title})</small> <span class={'chip ' + (e.status === 'signed' ? 'ok' : '')}>{t('learn.status.' + e.status)}</span>
            </p>
            {p && (
              <ul class="criteria">
                {p.criteria.map((c) => (
                  <li>{c}</li>
                ))}
              </ul>
            )}
            {e.note && <p>{e.note}</p>}
            <div class="thumbs">
              {e.photos.map((src) => (
                <a href={src} target="_blank" rel="noopener">
                  <img src={src} alt="" />
                </a>
              ))}
            </div>
            <textarea rows={2} value={notes[e.id] ?? e.instructorNote ?? ''} onInput={(ev) => setNotes({ ...notes, [e.id]: (ev.target as HTMLTextAreaElement).value })} placeholder={t('inst.feedback')} aria-label={t('inst.feedback')} />
            <div class="actions">
              <button class="big primary" onClick={() => void decide(e, 'signed')} data-testid="sign-off">
                <Icon name="check" /> {t('inst.signOff')}
              </button>
              <button class="big plain" onClick={() => void decide(e, 'returned')}>
                <Icon name="replay" /> {t('inst.return')}
              </button>
            </div>
          </div>
        );
      })}
    </Card>
  );
}
