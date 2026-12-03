import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { Icon } from '../icons';
import { BigButton, Card, CursorBadge, SimBadge } from '../components';
import { app, connect, isEmulator } from '../app-state';
import { exerciseById } from '../../exercises/registry';
import { AttemptRunner, type AttemptInput } from '../../exercises/attempt';
import type { BaseResult, DemoProfile } from '../../exercises/types';
import { tradeUi } from '../trades';
import { db, uid } from '../../store/db';
import { SCHEMA, type AttemptRecord } from '../../store/types';
import { navigate } from '../router';
import { Housing } from '../../protocol/packets';
import { IdlePilot } from '../../emulator/pilots';

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyRunner = AttemptRunner<any, any, any, BaseResult>;
/* eslint-enable @typescript-eslint/no-explicit-any */

const HOUSING_OF: Record<string, Housing> = { welding: Housing.Weld, torque: Housing.Torque, tester: Housing.Tester };

export function TrainPage({ exerciseId, resume }: { exerciseId: string; resume?: boolean }) {
  const st = app.use();
  const def = exerciseById(exerciseId);
  const ui = def ? tradeUi(def.trade) : null;
  const [cfg, setCfg] = useState<unknown>(null);
  const [phase, setPhase] = useState<'setup' | 'live' | 'report'>('setup');
  const [runner, setRunner] = useState<AnyRunner | null>(null);
  const [record, setRecord] = useState<AttemptRecord | null>(null);
  const [demo, setDemo] = useState<DemoProfile>('good');
  const saveTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const runnerRef = useRef<AnyRunner | null>(null);
  const cursor = st.sourceChoice === 'cursor';

  // initial config: an instructor assignment for this learner overrides the defaults
  useEffect(() => {
    if (!def || !ui) return;
    (async () => {
      if (resume) {
        const a = await db.active();
        if (a && a.exerciseId === exerciseId) {
          const c = ui.revive(a.config);
          setCfg(c);
          await beginLive(c, a.measures);
          return;
        }
      }
      let c = def.defaultConfig();
      const asg = (await db.assignments()).filter((x) => x.exerciseId === exerciseId && (x.learnerIds === 'all' || (st.learnerId && x.learnerIds.includes(st.learnerId))));
      for (const a of asg) c = ui.revive({ ...(ui.serialise(c) as object), ...a.overrides, fixedBands: Object.keys((a.overrides as { bands?: object }).bands ?? {}), bands: { ...(c as { bands?: object }).bands, ...((a.overrides as { bands?: object }).bands ?? {}) } });
      setCfg(c);
    })();
    return () => {
      if (saveTimer.current) clearInterval(saveTimer.current);
    };
  }, [exerciseId]);

  if (!def || !ui) return <p>{t('err.noExercise')}</p>;
  if (!cfg) return <p class="muted">{t('common.loading')}</p>;

  async function beginLive(c: unknown, recovered: unknown[] = []) {
    if (!def || !ui) return;
    let input: AttemptInput<unknown>;
    if (app.get().sourceChoice === 'cursor') {
      if (!ui.createPointer) return;
      if (ui.forCursor) {
        c = ui.forCursor(c);
        setCfg(c);
      }
      input = { pointer: ui.createPointer(c) };
    } else {
      if (!app.get().source || app.get().conn !== 'connected') await connect(app.get().sourceChoice);
      const src = app.get().source;
      if (!src) return;
      input = { core: src };
      const emu = isEmulator();
      if (emu && def.demoPilot) {
        const pilot = def.demoPilot(c, demo, Math.floor(Math.random() * 1e6));
        emu.setPilot(pilot);
        // the simulated learner's on-screen actions (e.g. "declare dead"), after the pick-up blend
        for (const a of def.demoScript?.(c, demo, pilot) ?? []) setTimeout(() => runnerRef.current?.action(a.action), a.atMs + emu.pilot.blendMs);
      }
    }
    const r = new AttemptRunner(def, c, input, app.get().cal, recovered) as AnyRunner;
    runnerRef.current = r;
    await r.start();
    setRunner(r);
    setPhase('live');
    // reload survival: write the attempt so far every second
    saveTimer.current = setInterval(() => {
      void db.saveActive({ exerciseId, learnerId: app.get().learnerId ?? '', config: ui.serialise(c), meta: r.meta, startedAt: r.startedAt, measures: r.measures });
    }, 1000);
    // the emulated demo learner finishes on their own
    const emu = isEmulator();
    const dur = emu ? (emu.pilot.cur as { durationMs?: number }).durationMs : undefined;
    const off = r.onUpdate(() => {
      // the scripted learner starts after the pick-up blend; give their last action time to land
      const span = (r.measures as { t: number }[]).length > 0 ? (r.measures[r.measures.length - 1] as { t: number }).t - (r.measures[0] as { t: number }).t : 0;
      const ended = r.engine.done() || (dur !== undefined && !!emu && span > dur + emu.pilot.blendMs + 1500);
      if (ended && r.state === 'live') {
        off();
        void finish(r, c);
      }
    });
  }

  async function finish(r: AnyRunner, c: unknown) {
    if (saveTimer.current) clearInterval(saveTimer.current);
    const result = r.stop();
    const emu = isEmulator();
    if (emu) emu.setPilot(new IdlePilot([{ atMs: 0, housing: HOUSING_OF[def!.trade] }], def!.station, false));
    const rec: AttemptRecord = {
      id: uid(),
      learnerId: app.get().learnerId ?? 'guest',
      exerciseId,
      trade: def!.trade,
      config: ui!.serialise(c),
      inputKind: r.meta.inputKind,
      inputClass: r.meta.inputClass,
      simulated: r.meta.simulated,
      deviceName: r.meta.deviceName,
      startedAt: r.startedAt,
      endedAt: Date.now(),
      measures: compact(r.measures),
      result,
      appVersion: __APP_VERSION__,
      schema: SCHEMA,
    };
    await db.saveAttempt(rec);
    await db.clearActive();
    app.set({ hasActive: false });
    setRecord(rec);
    setPhase('report');
  }

  const Setup = ui.Setup;
  const Live = ui.Live;
  const Report = ui.Report;
  return (
    <div class="train" data-testid={'train-' + exerciseId}>
      <div class="page-head">
        <button class="icon-btn" onClick={() => navigate('#/')} aria-label={t('common.back')}>
          <Icon name="back" />
        </button>
        <h2>
          <Icon name={def.icon} /> {t(def.titleKey)}
        </h2>
        <SimBadge show={st.sourceChoice === 'emulator'} />
        <CursorBadge show={cursor} />
      </div>
      {phase === 'setup' && (
        <>
          {cursor && (
            <Card class="note">
              <Icon name="info" /> {t('cursor.explain')}
            </Card>
          )}
          {!cursor && st.sourceChoice !== 'emulator' && (
            <Card class="note">
              <Icon name="info" /> {t('train.fitHousing', { housing: t('housing.' + def.housing) })}
            </Card>
          )}
          <Setup cfg={cfg} setCfg={setCfg} />
          {st.sourceChoice === 'emulator' && def.demoProfiles && (
            <Card>
              <h3>
                <Icon name="chip" /> {t('demo.title')}
              </h3>
              <p class="muted">{t('demo.explain')}</p>
              <div class="seg wrap">
                {def.demoProfiles.map((p) => (
                  <button class={p === demo ? 'on' : ''} onClick={() => setDemo(p)} data-testid={'demo-' + p}>
                    {t('demo.' + p)}
                  </button>
                ))}
              </div>
            </Card>
          )}
          <div class="actions">
            <BigButton icon="play" label={t('train.start')} onClick={() => void beginLive(cfg)} testid="start" />
          </div>
        </>
      )}
      {phase === 'live' && runner && (
        <>
          <Live runner={runner} cfg={cfg} />
          <div class="actions">
            <BigButton icon="stop" tone="danger" label={t('train.stop')} onClick={() => void finish(runner, cfg)} testid="stop" />
          </div>
        </>
      )}
      {phase === 'report' && record && record.result && (
        <>
          <Report attempt={record} cfg={cfg} result={record.result} />
          <div class="actions">
            <BigButton icon="replay" label={t('train.again')} onClick={() => setPhase('setup')} testid="again" />
            <BigButton icon="chart" tone="plain" label={t('nav.progress')} onClick={() => navigate('#/progress/' + record.learnerId)} />
          </div>
        </>
      )}
    </div>
  );
}

/** Round numbers in the timeline so a minute of 50 Hz data stays around 150 kB. */
export function compact(measures: unknown[]): unknown[] {
  const r = (v: unknown): unknown => {
    if (typeof v === 'number') return Math.round(v * 1000) / 1000;
    if (Array.isArray(v)) return v.map(r);
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) if (x !== undefined) o[k] = r(x);
      return o;
    }
    return v;
  };
  return measures.map(r);
}
