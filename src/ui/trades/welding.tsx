import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { t, fmt } from '../../i18n';
import { Icon } from '../icons';
import { Bar, Card, Gauge, Prompt, ScoreRing, TrendStrip, StatusMark, statusOf, SimBadge, CursorBadge } from '../components';
import { SceneView } from '../scene-view';
import { WeldScene } from '../../scene/weld-scene';
import { ArcAudio } from '../../scene/audio';
import type { SceneHost } from '../../scene/host';
import { app } from '../app-state';
import { makeWeldConfig, PARAM_KEYS, PARAM_UNIT, resolveBands, type ParamKey, type WeldConfig, type WeldMeasure } from '../../domain/welding/config';
import { diaMm, polarityOk, rodStartProtrusion, sizeData, type MachineSetup } from '../../domain/welding/arc';
import type { Diameter, ElectrodeType, Polarity } from '../../domain/welding/standards';
import { ARC_CODE, type WeldLive, type WeldResult, type WeldingEngine } from '../../domain/welding/engine';
import type { AttemptRunner } from '../../exercises/attempt';
import { replayTo } from '../../exercises/attempt';
import { getWeldingStandards, WELD_TEE } from '../../exercises/welding';
import { PointerWeldSource } from '../../input/pointer-weld';
import type { AttemptRecord } from '../../store/types';
import type { TradeUi } from './types';
import { exerciseById } from '../../exercises/registry';
import type { Defect } from '../../domain/welding/defects';
import { Vector3 } from 'three';

const PARAM_ICON: Record<ParamKey, string> = { arcLength: 'rod', travelSpeed: 'play', workAngle: 'tjoint', travelAngle: 'weld', position: 'flag' };
const RANGE: Record<ParamKey, (c: WeldConfig) => [number, number]> = {
  arcLength: (c) => [0, Math.max(10, c.bands.arcLength.hi * 2.5)],
  travelSpeed: () => [0, 10],
  workAngle: (c) => (c.joint === 'fillet' ? [0, 90] : [45, 90]),
  travelAngle: () => [-30, 40],
  position: () => [-10, 10],
};

function liveValue(k: ParamKey, L: WeldLive): number {
  switch (k) {
    case 'arcLength':
      return L.state === 'lit' ? L.arcLength : NaN;
    case 'travelSpeed':
      return L.state === 'lit' ? L.speed : NaN;
    case 'workAngle':
      return L.work;
    case 'travelAngle':
      return L.travel;
    case 'position':
      return L.state === 'lit' ? L.lat : NaN;
  }
}

/** cursor mode has its own wording for striking and sticking */
const cursorPrompt = (k: string, cursor: boolean) => (cursor && (k === 'stuck' || k === 'strike') ? k + 'Cursor' : k);

const PROMPT_TONE: Record<string, 'ok' | 'act' | 'stop'> = { keepGoing: 'ok', lengthDone: 'ok', stuck: 'stop', rodDone: 'stop', laserLost: 'stop' };

// ======================================================================= setup
function WeldSetup({ cfg, setCfg }: { cfg: WeldConfig; setCfg: (c: WeldConfig) => void }) {
  const std = cfg.std;
  const s = cfg.setup;
  const sz = sizeData(std, s);
  const e = std.electrodes[s.electrode];
  const update = (patch: Partial<MachineSetup>) => {
    const setup = { ...s, ...patch };
    // a new rod size changes the rod length and the target bands (unless an instructor fixed them)
    setCfg({ ...cfg, setup, rodStartMm: rodStartProtrusion(std, setup), bands: { ...resolveBands(std, setup, cfg.joint), ...pickFixed(cfg) } });
  };
  return (
    <div class="setup" data-testid="weld-setup">
      <Card>
        <h3>
          <Icon name="rod" /> {t('setup.electrode')}
        </h3>
        <div class="seg">
          {(['E6013', 'E7018'] as ElectrodeType[]).map((x) => (
            <button class={x === s.electrode ? 'on' : ''} onClick={() => update({ electrode: x })} aria-pressed={x === s.electrode}>
              <b>{x}</b>
              <small>{t('setup.' + x)}</small>
            </button>
          ))}
        </div>
        <h4>{t('setup.diameter')}</h4>
        <div class="seg">
          {(['2.5', '3.2', '4.0'] as Diameter[]).map((d) => (
            <button class={d === s.diameter ? 'on' : ''} onClick={() => update({ diameter: d })} aria-pressed={d === s.diameter} dir="ltr">
              {d} mm
            </button>
          ))}
        </div>
      </Card>
      <Card class="rodbox">
        <h3>
          <Icon name="book" /> {t('setup.rodBox')}
        </h3>
        <p class="rodbox-label" dir="ltr">
          <b>{s.electrode}</b> · {s.diameter} × {sz.lengthMm.value} mm · {sz.currentA.min}–{sz.currentA.max} A · {e.polarity.ok.map((p) => t('pol.' + p)).join(' / ')}
        </p>
        <p class="src">
          {t('setup.source')}: {std.sources[sz.currentA.source]?.title ?? sz.currentA.source} {sz.currentA.verified ? <span class="badge ok">{t('src.verified')}</span> : <span class="badge warn">{t('src.unverified')}</span>}
        </p>
      </Card>
      <Card>
        <h3>
          <Icon name="weld" /> {t('setup.machine')}
        </h3>
        <label class="row">
          <span>{t('setup.current')}</span>
          <input type="range" min={40} max={230} step={5} value={s.currentA} onInput={(ev) => update({ currentA: +(ev.target as HTMLInputElement).value })} data-testid="current" />
          <b dir="ltr">{s.currentA} A</b>
        </label>
        <h4>{t('setup.polarity')}</h4>
        <div class="seg">
          {(['AC', 'DCEP', 'DCEN'] as Polarity[]).map((p) => (
            <button class={p === s.polarity ? 'on' : ''} onClick={() => update({ polarity: p })} aria-pressed={p === s.polarity}>
              {t('pol.' + p)}
            </button>
          ))}
        </div>
        {s.electrode === 'E7018' && (
          <>
            <h4>{t('setup.storage')}</h4>
            <div class="seg">
              <button class={s.dryStorage ? 'on' : ''} onClick={() => update({ dryStorage: true })}>
                {t('setup.oven')}
              </button>
              <button class={!s.dryStorage ? 'on' : ''} onClick={() => update({ dryStorage: false })}>
                {t('setup.open')}
              </button>
            </div>
          </>
        )}
      </Card>
      <Card>
        <h3>
          <Icon name={cfg.joint === 'fillet' ? 'tjoint' : 'plate'} /> {t('setup.job')}
        </h3>
        <p>{t(cfg.joint === 'fillet' ? 'setup.jobFillet' : 'setup.jobPlate', { len: cfg.requiredLengthMm, start: cfg.startMarkMm })}</p>
        {cfg.joint === 'fillet' && (
          <div class="seg">
            <button class={cfg.webSide === 'left' ? 'on' : ''} onClick={() => setCfg({ ...cfg, webSide: 'left' })}>
              {t('setup.webLeft')}
            </button>
            <button class={cfg.webSide === 'right' ? 'on' : ''} onClick={() => setCfg({ ...cfg, webSide: 'right' })}>
              {t('setup.webRight')}
            </button>
          </div>
        )}
      </Card>
    </div>
  );
}

/** bands an instructor assignment fixed stay fixed when the setup changes */
function pickFixed(cfg: WeldConfig & { fixedBands?: string[] }): Partial<WeldConfig['bands']> {
  const out: Partial<WeldConfig['bands']> = {};
  for (const k of cfg.fixedBands ?? []) (out as Record<string, unknown>)[k] = (cfg.bands as Record<string, unknown>)[k];
  return out;
}

// =================================================================== scene glue
function poseFrom(L: WeldLive | null, m: WeldMeasure | null, cfg: WeldConfig) {
  const lit = L?.state === 'lit';
  const spat = lit ? Math.max(0, Math.min(1, (L!.arcLength / Math.max(0.1, cfg.bands.arcLength.hi) - 1) * 1.5 + (polarityOk(cfg.std, cfg.setup) ? 0 : 0.6) + 0.1)) : 0;
  return {
    pos: L?.pos ?? 0,
    lat: L?.lat ?? 0,
    work: m?.work ?? 45,
    travel: m?.travelDeg ?? 10,
    sideDeg: m?.sideDeg ?? 0,
    gap: Number.isFinite(L?.gap ?? NaN) ? L!.gap : 15,
    rod: L?.rod ?? cfg.rodStartMm,
    lit,
    stuck: L?.state === 'stuck',
    arcLength: L?.arcLength ?? 0,
    spatter: spat,
  };
}

// ======================================================================== live
function WeldLiveView({ runner, cfg }: { runner: AttemptRunner<WeldConfig, WeldMeasure, WeldLive, WeldResult>; cfg: WeldConfig }) {
  const settings = app.use().settings;
  const sceneRef = useRef<WeldScene | null>(null);
  const hostRef = useRef<SceneHost | null>(null);
  const audio = useMemo(() => new ArcAudio(), []);
  const [, force] = useState(0);
  const lastBead = useRef(0);
  useEffect(() => {
    audio.enabled = settings.sound;
    audio.start();
    let raf = 0;
    let last = 0;
    const off = runner.onUpdate(() => {
      // throttle UI refresh to ~20 fps; the scene pose follows every update
      const L = runner.live();
      const m = runner.measures[runner.measures.length - 1] ?? null;
      const sc = sceneRef.current;
      if (sc && L) {
        sc.setPose(poseFrom(L, m, cfg));
        const now = performance.now();
        if (now - lastBead.current > 250) {
          lastBead.current = now;
          const eng = (runner.engine as unknown as { eng: WeldingEngine }).eng;
          sc.setBead(eng.bead.list(), eng.defects.defects);
        }
        hostRef.current?.invalidate();
      }
      if (L) audio.set(L.state === 'lit', L.state === 'stuck', L.arcLength / diaMm(cfg.setup.diameter));
      if (performance.now() - last > 50) {
        last = performance.now();
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => force((x) => x + 1));
      }
    });
    return () => {
      off();
      audio.stop();
      cancelAnimationFrame(raf);
    };
  }, [runner]);
  const L = runner.live();
  const eng = (runner.engine as unknown as { eng: WeldingEngine }).eng;
  const now = L?.t ?? 0;
  const recent = eng.samples.filter((s) => s.t > now - 10000);
  const trendRows = PARAM_KEYS.map((k) => ({
    label: t('param.' + k),
    band: cfg.bands[k],
    min: RANGE[k](cfg)[0],
    max: RANGE[k](cfg)[1],
    values: recent.map((s) => ({ t: s.t, v: s.state === ARC_CODE.lit || k === 'workAngle' || k === 'travelAngle' ? (k === 'arcLength' ? s.arc : k === 'travelSpeed' ? s.speed : k === 'workAngle' ? s.work : k === 'travelAngle' ? s.travel : s.lat) : NaN })),
  }));
  // dark lens: passive shade is dark until the arc strikes; auto-darkening is clear until it strikes
  const lit = L?.state === 'lit';
  const filter = settings.lens === 'passive' ? (lit ? 'brightness(0.7) sepia(0.6) hue-rotate(55deg) saturate(1.3)' : 'brightness(0.12) sepia(1) hue-rotate(55deg)') : lit ? 'brightness(0.8) sepia(0.45) hue-rotate(55deg)' : 'none';
  const pointer = runner.input && 'pointer' in runner.input ? (runner.input.pointer as unknown as PointerWeldSource) : null;
  return (
    <div class="live weld-live" data-testid="live">
      <div class="live-scene">
        <SceneView
          make={() => {
            const sc = new WeldScene(cfg.joint, cfg.startMarkMm, cfg.setup.electrode, diaMm(cfg.setup.diameter));
            sceneRef.current = sc;
            return sc;
          }}
          onHost={(h) => (hostRef.current = h)}
          filter={filter}
        >
          <div class="lens-tag">{t(lit ? 'lens.arc' : settings.lens === 'passive' ? 'lens.dark' : 'lens.clear')}</div>
        </SceneView>
        <Prompt k={cursorPrompt(L?.prompt ?? 'connecting', !!pointer)} tone={PROMPT_TONE[L?.prompt ?? ''] ?? 'act'} />
      </div>
      <div class="live-panel">
        <div class="gauges">
          {PARAM_KEYS.map((k) => (
            <Gauge key={k} label={t('param.' + k)} icon={PARAM_ICON[k]} value={L ? liveValue(k, L) : NaN} unit={PARAM_UNIT[k]} band={cfg.bands[k]} min={RANGE[k](cfg)[0]} max={RANGE[k](cfg)[1]} testid={'gauge-' + k} />
          ))}
        </div>
        <div class="live-stats">
          <span title={t('live.rod')}>
            <Icon name="rod" size={18} /> <Bar value={(L?.rodFraction ?? 1) * 100} />
          </span>
          <span dir="ltr">
            <Icon name="weld" size={18} /> {L && L.state === 'lit' ? `${Math.round(L.current)} A · ${fmt(L.voltage, 0)} V` : '–'}
          </span>
          <span>
            {t('live.length')}: <b dir="ltr">{fmt(Math.max(0, L?.pos ?? 0), 0)} / {cfg.requiredLengthMm} mm</b>
          </span>
          <span>
            {t('live.strikes')} {L?.strikes ?? 0} · {t('live.breaks')} {L?.breaks ?? 0} · {t('live.sticks')} {L?.sticks ?? 0}
          </span>
        </div>
        <TrendStrip rows={trendRows} now={now} />
      </div>
      {pointer && <PointerWeldControls src={pointer} cfg={cfg} />}
    </div>
  );
}

function PointerWeldControls({ src, cfg }: { src: PointerWeldSource; cfg: WeldConfig }) {
  const [, force] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const span = cfg.requiredLengthMm + 30;
  const setFromEvent = (e: PointerEvent) => {
    const r = track.current!.getBoundingClientRect();
    const rtl = document.documentElement.dir === 'rtl';
    const fx = (e.clientX - r.left) / r.width;
    src.c.pos = (rtl ? 1 - fx : fx) * span - 10;
    src.c.lat = ((e.clientY - r.top) / r.height - 0.5) * 16;
  };
  useEffect(() => {
    // hold ↓ / ↑ to feed down / lift at about the burn-off rate (works while the track is pressed)
    const onUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') src.c.feedRate = 0;
    };
    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      if (k === 'ArrowDown') src.c.feedRate = -4;
      else if (k === 'ArrowUp') src.c.feedRate = 4;
      else if (k === 'q') src.c.work -= 1;
      else if (k === 'e') src.c.work += 1;
      else if (k === 'w') src.c.travel += 1;
      else if (k === 's') src.c.travel -= 1;
      else return;
      e.preventDefault();
      force((x) => x + 1);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
    };
  }, [src]);
  const hold = (rate: number) => ({
    onPointerDown: (e: PointerEvent) => {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      src.c.feedRate = rate;
    },
    onPointerUp: () => (src.c.feedRate = 0),
    onPointerCancel: () => (src.c.feedRate = 0),
  });
  return (
    <div class="cursor-controls" data-testid="cursor-controls">
      <p class="cursor-note">
        <Icon name="cursor" /> {t('cursor.note')}
      </p>
      <div
        class="weld-track"
        ref={track}
        data-testid="weld-track"
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          setFromEvent(e);
          src.c.arcButton = true;
        }}
        onPointerMove={(e) => src.c.arcButton && setFromEvent(e)}
        onPointerUp={(e) => {
          if (e.button === 0 || e.pointerType !== 'mouse') src.c.arcButton = false;
        }}
        onPointerCancel={() => (src.c.arcButton = false)}
        onWheel={(e) => {
          e.preventDefault();
          src.nudge(e.deltaY > 0 ? -1 : 1);
        }}
      >
        <span>{t('cursor.track')}</span>
      </div>
      <div class="feed">
        <button class="big plain" {...hold(-4)} data-testid="feed-down">
          <Icon name="down" /> {t('cursor.feedDown')}
        </button>
        <button class="big plain" {...hold(4)}>
          <Icon name="up" /> {t('cursor.lift')}
        </button>
        <label class="row">
          <span>{t('param.workAngle')}</span>
          <input type="range" min={10} max={90} value={src.c.work} onInput={(e) => (src.c.work = +(e.target as HTMLInputElement).value)} />
        </label>
        <label class="row">
          <span>{t('param.travelAngle')}</span>
          <input type="range" min={-30} max={40} value={src.c.travel} onInput={(e) => (src.c.travel = +(e.target as HTMLInputElement).value)} />
        </label>
      </div>
    </div>
  );
}

// ====================================================================== report
export function fixText(fix: WeldResult['topFix'], cfg: WeldConfig): string {
  const unit = fix.param in PARAM_UNIT ? PARAM_UNIT[fix.param as keyof typeof PARAM_UNIT] : '';
  return t(fix.key, {
    value: fix.value !== undefined ? fmt(fix.value, 1) : '',
    lo: fix.band ? fmt(fix.band.lo, 1) : '',
    hi: fix.band ? fmt(fix.band.hi, 1) : '',
    unit,
    dia: cfg.setup.diameter,
    pol: cfg.std.electrodes[cfg.setup.electrode].polarity.ok.map((p) => t('pol.' + p)).join(' / '),
  });
}

export function defectText(d: Defect): string {
  const c = d.cause;
  const unit = PARAM_UNIT[c.param] ?? '';
  const cause =
    c.param === 'polarity' || c.param === 'storage'
      ? t('cause.' + c.param)
      : t('report.causedBy', { param: t('param.' + c.param), dir: t('dir.' + c.dir), value: fmt(c.value, 1), unit, lo: fmt(c.band.lo, 1), hi: fmt(c.band.hi, 1) });
  return `${cause} ${t('report.at', { s: fmt(d.tStart / 1000, 1), mm: fmt(d.posStart, 0) })}`;
}

function WeldReport({ attempt, cfg, result }: { attempt: AttemptRecord; cfg: WeldConfig; result: WeldResult }) {
  const measures = attempt.measures as WeldMeasure[];
  const t0 = measures[0]?.t ?? 0;
  const t1 = measures[measures.length - 1]?.t ?? 0;
  const [tt, setTt] = useState(t1);
  const [playing, setPlaying] = useState(false);
  const sceneRef = useRef<WeldScene | null>(null);
  const hostRef = useRef<SceneHost | null>(null);
  const def = exerciseById(attempt.exerciseId) ?? WELD_TEE;
  // scrub: re-run the timeline to tt and pose the tool
  useEffect(() => {
    const sc = sceneRef.current;
    if (!sc) return;
    const eng = (replayTo(def, cfg, measures, tt) as unknown as { eng: WeldingEngine }).eng;
    const L = eng.live();
    let m: WeldMeasure | null = null;
    for (let i = measures.length - 1; i >= 0; i--)
      if (measures[i].t <= tt) {
        m = measures[i];
        break;
      }
    sc.setPose(poseFrom(L ?? null, m, cfg));
    sc.showTool(tt < t1);
    if (tt >= t1) sc.setBead(result.bead, result.defects);
    else sc.setBead(eng.bead.list(), eng.defects.defects);
    hostRef.current?.invalidate();
  }, [tt, sceneRef.current]);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setTt((x) => (x + 100 >= t1 ? (setPlaying(false), t1) : x + 100)), 50);
    return () => clearInterval(id);
  }, [playing]);
  const P = result.params;
  return (
    <div class="report weld-report" data-testid="report">
      <div class="report-head">
        <ScoreRing score={result.overall} />
        <div>
          <h2>{t('report.title')}</h2>
          <p>
            <SimBadge show={attempt.simulated} /> <CursorBadge show={attempt.inputClass === 'cursor'} />{' '}
            {result.verdicts.map((v) => (
              <span class={'chip v-' + v}>{t('verdict.' + v)}</span>
            ))}
          </p>
          <p class="muted">
            {t('report.welded', { mm: fmt(result.weldedMm, 0), req: result.requiredMm })} · {t('report.arcTime', { s: fmt(result.litSeconds, 0) })} · {t('report.consistency')} {Math.round(result.consistency)}
          </p>
        </div>
      </div>
      <Card class="topfix">
        <h3>
          <Icon name="star" /> {t('report.topFix')}
        </h3>
        <p class="big-text" data-testid="topfix">
          {fixText(result.topFix, cfg)}
        </p>
      </Card>
      <div class="report-grid">
        <Card>
          <h3>{t('report.params')}</h3>
          <div class="tscroll"><table class="params">
            <thead>
              <tr>
                <th>{t('report.param')}</th>
                <th>{t('report.score')}</th>
                <th>{t('report.inRange')}</th>
                <th>{t('report.mean')}</th>
                <th>{t('report.target')}</th>
              </tr>
            </thead>
            <tbody>
              {PARAM_KEYS.map((k) => (
                <tr>
                  <td>
                    <Icon name={PARAM_ICON[k]} size={18} /> {t('param.' + k)}
                  </td>
                  <td>
                    <Bar value={P[k].score} /> <span dir="ltr">{Math.round(P[k].score)}</span>
                  </td>
                  <td dir="ltr">{P[k].n ? `${Math.round(P[k].inRangePct)} %` : '–'}</td>
                  <td dir="ltr">
                    {P[k].n ? `${fmt(P[k].mean, 1)} ± ${fmt(P[k].std, 1)} ${PARAM_UNIT[k]}` : '–'} <StatusMark s={P[k].n ? statusOf(P[k].mean, { lo: P[k].lo, hi: P[k].hi }) : 'off'} size={16} />
                  </td>
                  <td dir="ltr">
                    {fmt(P[k].lo, 1)}–{fmt(P[k].hi, 1)} {PARAM_UNIT[k]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <p class="muted">{t('report.events', { strikes: result.strikes, breaks: result.breaks, sticks: result.sticks, out: result.strikesOutside })}</p>
        </Card>
        <Card>
          <h3>
            {t('report.defects')} ({result.defects.length})
          </h3>
          {result.defects.length === 0 ? (
            <p>{t('report.noDefects')}</p>
          ) : (
            <ul class="defects" data-testid="defects">
              {result.defects.slice(0, 40).map((d) => (
                <li>
                  <button class="link" onClick={() => setTt(d.tStart)}>
                    <b>{t('defect.' + d.kind)}</b> — {defectText(d)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <Card class="replay">
        <h3>
          <Icon name="replay" /> {t('report.replay')}
        </h3>
        <SceneView
          make={() => {
            const sc = new WeldScene(cfg.joint, cfg.startMarkMm, cfg.setup.electrode, diaMm(cfg.setup.diameter));
            sc.setReference(result.reference);
            sc.reportView();
            sceneRef.current = sc;
            return sc;
          }}
          onHost={(h) => {
            hostRef.current = h;
            setTt((x) => x + 0); // trigger first pose
          }}
          class="report-scene"
        >
          <div class="legend">
            <span>{t('report.yourBead')}</span> · <span>{t('report.refBead')}</span>
          </div>
        </SceneView>
        <div class="scrub">
          <button class="icon-btn" onClick={() => (tt >= t1 ? (setTt(t0), setPlaying(true)) : setPlaying(!playing))} aria-label={t(playing ? 'report.pause' : 'report.play')} data-testid="play">
            <Icon name={playing ? 'stop' : 'play'} />
          </button>
          <input type="range" min={t0} max={t1} step={20} value={tt} onInput={(e) => setTt(+(e.target as HTMLInputElement).value)} aria-label={t('report.timeline')} data-testid="scrubber" />
          <span dir="ltr">{fmt((tt - t0) / 1000, 1)} s</span>
        </div>
        <Timeline measures={measures} result={result} cfg={cfg} t0={t0} t1={t1} cursor={tt} onSeek={setTt} />
      </Card>
    </div>
  );
}

/** Parameter timelines over the whole attempt with target bands and defect markers. */
function Timeline(props: { measures: WeldMeasure[]; result: WeldResult; cfg: WeldConfig; t0: number; t1: number; cursor: number; onSeek: (t: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const def = exerciseById('weld-tee')!;
  const samples = useMemo(() => (replayTo(def, props.cfg, props.measures) as unknown as { eng: WeldingEngine }).eng.samples, [props.measures]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = c.clientWidth,
      H = c.clientHeight;
    c.width = W * dpr;
    c.height = H * dpr;
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = getComputedStyle(c);
    const fg = cs.getPropertyValue('--fg') || '#000';
    const ok = cs.getPropertyValue('--ok') || '#00775a';
    const bad = cs.getPropertyValue('--bad') || '#b3002d';
    const span = Math.max(1, props.t1 - props.t0);
    const x = (t: number) => ((t - props.t0) / span) * W;
    const rh = H / PARAM_KEYS.length;
    PARAM_KEYS.forEach((k, i) => {
      const [mn, mx] = RANGE[k](props.cfg);
      const b = props.cfg.bands[k];
      const y = (v: number) => i * rh + rh - 2 - ((Math.max(mn, Math.min(mx, v)) - mn) / (mx - mn)) * (rh - 4);
      g.fillStyle = ok;
      g.globalAlpha = 0.2;
      g.fillRect(0, y(b.hi), W, y(b.lo) - y(b.hi));
      g.globalAlpha = 1;
      g.strokeStyle = fg;
      g.lineWidth = 1.5;
      g.beginPath();
      let on = false;
      for (const s of samples) {
        const lit = s.state === ARC_CODE.lit;
        const v = k === 'arcLength' ? s.arc : k === 'travelSpeed' ? s.speed : k === 'workAngle' ? s.work : k === 'travelAngle' ? s.travel : s.lat;
        if (!lit || !Number.isFinite(v)) {
          on = false;
          continue;
        }
        if (!on) g.moveTo(x(s.t), y(v));
        else g.lineTo(x(s.t), y(v));
        on = true;
      }
      g.stroke();
      g.fillStyle = fg;
      g.font = '12px system-ui, sans-serif';
      g.fillText(t('param.' + k), 4, i * rh + 13);
    });
    g.fillStyle = bad;
    for (const d of props.result.defects) g.fillRect(x(d.tStart), H - 6, Math.max(3, x(d.tEnd) - x(d.tStart)), 6);
    g.fillStyle = fg;
    g.fillRect(x(props.cursor) - 1, 0, 2, H);
  });
  return (
    <canvas
      class="timeline"
      ref={ref}
      onPointerDown={(e) => {
        const r = (e.target as HTMLCanvasElement).getBoundingClientRect();
        props.onSeek(props.t0 + ((e.clientX - r.left) / r.width) * (props.t1 - props.t0));
      }}
      role="img"
      aria-label={t('report.timeline')}
    />
  );
}

export const WELDING_UI: TradeUi<WeldConfig, WeldMeasure, WeldLive, WeldResult> = {
  Setup: WeldSetup,
  Live: WeldLiveView,
  Report: WeldReport,
  createPointer: (cfg) => new PointerWeldSource(cfg.joint, cfg.webSide, cfg.rodStartMm),
  forCursor: (cfg) => ({ ...cfg, strikeMode: 'button' }),
  serialise: (cfg) => {
    const { std: _s, ...rest } = cfg;
    return rest;
  },
  revive: (raw) => ({ ...makeWeldConfig({ std: getWeldingStandards() }), ...(raw as Partial<WeldConfig>), std: getWeldingStandards() }),
  summary: (r) => r.verdicts.map((v) => t('verdict.' + v)).join(', '),
  immersive: (cfg) => {
    const sc = new WeldScene(cfg.joint, cfg.startMarkMm, cfg.setup.electrode, diaMm(cfg.setup.diameter));
    // welder's eye: above and behind the joint, looking at the start of the weld
    // the holder rises ~350 mm above the joint on the tail side (+x), leaning away from the web
    // (+y): look past it from the start end, low and to the side, as a welder does
    sc.view = { target: new Vector3(cfg.startMarkMm + 60, 0, 10), position: new Vector3(cfg.startMarkMm - 170, 230, 170) };
    let lastBead = 0;
    return {
      content: sc,
      update(runner) {
        const L = runner.live();
        const m = runner.measures[runner.measures.length - 1] ?? null;
        sc.setPose(poseFrom(L, m, cfg));
        const now = performance.now();
        if (now - lastBead > 300) {
          lastBead = now;
          const eng = (runner.engine as unknown as { eng: WeldingEngine }).eng;
          sc.setBead(eng.bead.list(), eng.defects.defects);
        }
        const k = L?.prompt ?? 'connecting';
        const arc = L && L.state === 'lit' ? ` · ${fmt(L.arcLength, 1)} mm · ${fmt(L.speed, 1)} mm/s` : '';
        return { hud: t('prompt.' + k) + arc, tone: PROMPT_TONE[k] ?? 'act', lit: L?.state === 'lit' };
      },
    };
  },
};
