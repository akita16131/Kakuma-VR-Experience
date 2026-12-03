import { useEffect, useRef, useState } from 'preact/hooks';
import { Vector3 } from 'three';
import { t, fmt } from '../../i18n';
import { Icon } from '../icons';
import { Card, CursorBadge, Gauge, Prompt, ScoreRing, SimBadge, TrendStrip, Bar } from '../components';
import { SceneView } from '../scene-view';
import { HubScene } from '../../scene/station-scenes';
import type { SceneHost } from '../../scene/host';
import { TORQUE_STD, makeTorqueConfig, type TorqueConfig, type TorqueLive, type TorqueMeasure, type TorqueResult } from '../../domain/torque/engine';
import { PointerTorqueSource } from '../../input/pointer-trades';
import { boltPosition } from '../../emulator/station';
import type { AttemptRunner } from '../../exercises/attempt';
import type { AttemptRecord } from '../../store/types';
import type { TradeUi } from './types';

const TONE: Record<string, 'ok' | 'act' | 'stop'> = { jobDone: 'ok', stopClick: 'stop', stopAngle: 'stop', wrongBolt: 'stop' };

function TorqueSetup({ cfg, setCfg }: { cfg: TorqueConfig; setCfg: (c: TorqueConfig) => void }) {
  const job = TORQUE_STD.jobs.find((j) => j.id === cfg.jobId)!;
  const src = TORQUE_STD.sources[job.realNm.source];
  return (
    <div class="setup" data-testid="torque-setup">
      <Card>
        <h3>
          <Icon name="hub" /> {t('tq.job')}
        </h3>
        <div class="seg wrap">
          {TORQUE_STD.jobs
            .filter((j) => (cfg.angleDeg > 0 ? !!j.angleDeg : !j.angleDeg))
            .map((j) => (
              <button class={j.id === cfg.jobId ? 'on' : ''} onClick={() => setCfg(makeTorqueConfig(j.id))}>
                {t(j.labelKey)}
              </button>
            ))}
        </div>
        <p class="rodbox-label" dir="ltr">
          {t('tq.realSpec')}: <b>{cfg.realNm} N·m</b> → {t('tq.trainer')}: <b>{fmt(cfg.targetNm, 1)} N·m</b>
          {cfg.angleDeg > 0 && <> + {cfg.angleDeg}°</>}
        </p>
        <p class="src">
          {t('setup.source')}: {src?.title} {job.realNm.verified ? <span class="badge ok">{t('src.verified')}</span> : <span class="badge warn">{t('src.unverified')}</span>}
        </p>
        <p class="muted">{t('tq.scaleNote', { max: TORQUE_STD.trainerMaxNm.value })}</p>
      </Card>
      <Card>
        <h3>
          <Icon name="star" /> {t('tq.method')}
        </h3>
        <ol>
          <li>{t('tq.m1', { seq: cfg.sequence.map((b) => 'B' + b).join(' → ') })}</li>
          <li>{t('tq.m2', { passes: cfg.passFractions.map((f) => Math.round(f * 100) + '%').join(', ') })}</li>
          <li>{t('tq.m3')}</li>
          {cfg.angleDeg > 0 && <li>{t('tq.m4', { deg: cfg.angleDeg })}</li>}
        </ol>
      </Card>
    </div>
  );
}

function SequenceStrip({ L, cfg }: { L: TorqueLive; cfg: TorqueConfig }) {
  return (
    <div class="seq" aria-label={t('tq.sequence')}>
      {cfg.sequence.map((b) => {
        const done = L.done.includes(b);
        const next = L.expectedBolt === b;
        return (
          <span class={'seq-b ' + (done ? 'done' : next ? 'next' : '')}>
            {done ? <Icon name="check" size={16} /> : next ? <Icon name="play" size={16} /> : null} B{b}
          </span>
        );
      })}
      <span class="muted" dir="ltr">
        {t('tq.pass', { n: Math.min(L.pass + 1, L.passes), of: L.passes })}
      </span>
    </div>
  );
}

function TorqueLiveView({ runner, cfg }: { runner: AttemptRunner<TorqueConfig, TorqueMeasure, TorqueLive, TorqueResult>; cfg: TorqueConfig }) {
  const [, force] = useState(0);
  const sceneRef = useRef<HubScene | null>(null);
  const hostRef = useRef<SceneHost | null>(null);
  const [flash, setFlash] = useState(false);
  const lastClick = useRef(false);
  useEffect(() => {
    let last = 0;
    return runner.onUpdate(() => {
      const L = runner.live();
      if (L && sceneRef.current) {
        sceneRef.current.set(L.bolt, (runner.measures[runner.measures.length - 1]?.turn ?? 0) % 360, L.expectedBolt, L.done);
        hostRef.current?.invalidate();
        if (L.clicked && !lastClick.current) {
          setFlash(true);
          setTimeout(() => setFlash(false), 400);
        }
        lastClick.current = L.clicked;
      }
      if (performance.now() - last > 50) {
        last = performance.now();
        force((x) => x + 1);
      }
    });
  }, [runner]);
  const L = runner.live();
  const max = Math.max(cfg.targetNm * 1.5, 5);
  const recent = runner.measures.filter((m) => m.t > (L?.t ?? 0) - 10000);
  const pointer = 'pointer' in runner.input ? (runner.input.pointer as PointerTorqueSource) : null;
  return (
    <div class="live" data-testid="live">
      <div class="live-scene">
        <SceneView
          make={() => {
            const sc = new HubScene();
            sceneRef.current = sc;
            return sc;
          }}
          onHost={(h) => (hostRef.current = h)}
        >
          {flash && <div class="click-flash">{t('tq.click')}</div>}
        </SceneView>
        <Prompt k={'tq.' + (L?.prompt ?? 'seat')} tone={TONE[L?.prompt ?? ''] ?? 'act'} />
      </div>
      <div class="live-panel">
        {L && <SequenceStrip L={L} cfg={cfg} />}
        <div class="gauges">
          <Gauge label={t('tq.torque')} icon="torque" value={L?.torque ?? NaN} unit="N·m" band={L?.kind === 'angle' ? { lo: cfg.targetNm, hi: max } : (L?.band ?? { lo: 0, hi: 0 })} min={0} max={max} testid="gauge-torque" />
          {cfg.angleDeg > 0 && <Gauge label={t('tq.angle')} icon="replay" value={L?.kind === 'angle' ? L.turnInPull : NaN} unit="°" band={{ lo: cfg.angleDeg - cfg.angleTolDeg, hi: cfg.angleDeg + cfg.angleTolDeg }} min={0} max={cfg.angleDeg * 1.5} digits={0} />}
        </div>
        <p class="muted" dir="ltr">
          {t('tq.target')}: {fmt(L?.kind === 'angle' ? cfg.angleDeg : (L?.target ?? cfg.targetNm), 1)} {L?.kind === 'angle' ? '°' : 'N·m'} · {t('tq.realSpec')}: {cfg.realNm} N·m
        </p>
        <TrendStrip rows={[{ label: t('tq.torque'), band: L?.band ?? { lo: 0, hi: 0 }, min: 0, max, values: recent.map((m) => ({ t: m.t, v: m.torque })) }]} now={L?.t ?? 0} />
      </div>
      {pointer && <PointerTorqueControl src={pointer} cfg={cfg} next={L?.expectedBolt ?? 0} />}
    </div>
  );
}

/** cursor: 2D hub; tap a bolt to seat, drag clockwise around it to pull */
function PointerTorqueControl({ src, next }: { src: PointerTorqueSource; cfg: TorqueConfig; next: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const lastAng = useRef<number | null>(null);
  const [, force] = useState(0);
  const center = (b: number) => {
    const p = boltPosition(b);
    return { x: p[0], y: -p[1] };
  };
  const toSvg = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 240 - 120, y: ((e.clientY - r.top) / r.height) * 240 - 120 };
  };
  return (
    <div class="cursor-controls" data-testid="cursor-controls">
      <p class="cursor-note">
        <Icon name="cursor" /> {t('tq.cursorNote')}
      </p>
      <svg
        ref={ref}
        viewBox="-120 -120 240 240"
        class="hub-svg"
        onPointerDown={(e) => {
          const p = toSvg(e);
          for (let b = 1; b <= 5; b++) {
            const c = center(b);
            if (Math.hypot(p.x - c.x, p.y - c.y) < 18) {
              src.bolt = b;
              force((x) => x + 1);
              return;
            }
          }
          if (src.bolt) {
            (e.currentTarget as Element).setPointerCapture(e.pointerId);
            src.dragging = true;
            const c = center(src.bolt);
            lastAng.current = Math.atan2(p.y - c.y, p.x - c.x);
          }
        }}
        onPointerMove={(e) => {
          if (!src.dragging || !src.bolt || lastAng.current === null) return;
          const p = toSvg(e);
          const c = center(src.bolt);
          const a = Math.atan2(p.y - c.y, p.x - c.x);
          let d = a - lastAng.current;
          if (d > Math.PI) d -= 2 * Math.PI;
          if (d < -Math.PI) d += 2 * Math.PI;
          lastAng.current = a;
          src.drag((d * 180) / Math.PI); // screen y is down, so +d is clockwise on screen
        }}
        onPointerUp={() => {
          src.dragging = false;
          lastAng.current = null;
        }}
        data-testid="hub-svg"
      >
        <circle r="90" class="hub-disc" />
        {[1, 2, 3, 4, 5].map((b) => {
          const c = center(b);
          return (
            <g>
              <circle cx={c.x} cy={c.y} r="14" class={'hub-bolt ' + (src.bolt === b ? 'seated' : next === b ? 'next' : '')} data-testid={'bolt-' + b} />
              <text x={c.x} y={c.y + 5} text-anchor="middle" class="hub-label">
                B{b}
              </text>
            </g>
          );
        })}
      </svg>
      <div class="feed">
        <button class="big plain" onClick={() => ((src.bolt = 0), force((x) => x + 1))}>
          <Icon name="up" /> {t('tq.lift')}
        </button>
      </div>
    </div>
  );
}

function TorqueReport({ attempt, result, cfg }: { attempt: AttemptRecord; cfg: TorqueConfig; result: TorqueResult }) {
  const measures = attempt.measures as TorqueMeasure[];
  const ref = useRef<HTMLCanvasElement>(null);
  const t0 = measures[0]?.t ?? 0;
  const t1 = measures[measures.length - 1]?.t ?? 1;
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = c.clientWidth,
      H = c.clientHeight;
    c.width = W * dpr;
    c.height = H * dpr;
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = getComputedStyle(c);
    const fg = cs.getPropertyValue('--fg');
    const ok = cs.getPropertyValue('--ok');
    const bad = cs.getPropertyValue('--bad');
    const max = cfg.targetNm * 1.5;
    const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * W;
    const y = (v: number) => H - 4 - (v / max) * (H - 8);
    const tol = cfg.tolerancePct / 100;
    g.fillStyle = ok;
    g.globalAlpha = 0.2;
    for (const f of cfg.passFractions) g.fillRect(0, y(cfg.targetNm * f * (1 + tol)), W, y(cfg.targetNm * f * (1 - tol)) - y(cfg.targetNm * f * (1 + tol)));
    g.globalAlpha = 1;
    g.strokeStyle = fg;
    g.lineWidth = 1.5;
    g.beginPath();
    measures.forEach((m, i) => (i ? g.lineTo(x(m.t), y(m.torque)) : g.moveTo(x(m.t), y(m.torque))));
    g.stroke();
    g.fillStyle = bad;
    for (const is of result.issues) if (is.kind !== 'incomplete') g.fillRect(x(is.t) - 2, H - 8, 4, 8);
  });
  const torquePulls = result.pulls.filter((p) => p.kind === 'torque');
  const anglePulls = result.pulls.filter((p) => p.kind === 'angle');
  return (
    <div class="report" data-testid="report">
      <div class="report-head">
        <ScoreRing score={result.overall} />
        <div>
          <h2>{t('report.title')}</h2>
          <p>
            <SimBadge show={attempt.simulated} /> <CursorBadge show={attempt.inputClass === 'cursor'} />{' '}
            {result.verdicts.map((v) => (
              <span class={'chip v-' + v}>{t('tverdict.' + v)}</span>
            ))}
          </p>
          <p class="muted" dir="ltr">
            {t('tq.realSpec')} {result.realNm} N·m → {t('tq.trainer')} {fmt(result.targetNm, 1)} N·m
          </p>
        </div>
      </div>
      <Card class="topfix">
        <h3>
          <Icon name="star" /> {t('report.topFix')}
        </h3>
        <p class="big-text" data-testid="topfix">
          {t(result.topFix.key, { bolt: 'B' + (result.topFix.bolt ?? ''), value: fmt(result.topFix.value ?? 0, 1), target: fmt(result.topFix.target ?? 0, 1) })}
        </p>
      </Card>
      <div class="report-grid">
        <Card>
          <h3>{t('report.params')}</h3>
          <div class="tscroll"><table class="params">
            <tbody>
              {(['accuracy', 'sequence', 'smoothness', 'angle'] as const).map((k) =>
                result.scores[k] === null ? null : (
                  <tr>
                    <td>{t('tq.s.' + k)}</td>
                    <td>
                      <Bar value={result.scores[k]!} /> <span dir="ltr">{Math.round(result.scores[k]!)}</span>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table></div>
          <h4>{t('tq.bolts')}</h4>
          <div class="tscroll"><table class="params" dir="ltr">
            <thead>
              <tr>
                <th>{t('tq.passH')}</th>
                <th>{t('tq.boltH')}</th>
                <th>{t('tq.peak')}</th>
                <th>{t('tq.target')}</th>
                <th>{t('tq.finish')}</th>
              </tr>
            </thead>
            <tbody>
              {torquePulls.map((p) => (
                <tr class={p.outOfOrder ? 'bad-row' : ''}>
                  <td>{p.pass + 1}</td>
                  <td>
                    B{p.bolt} {p.outOfOrder && <Icon name="warn" size={16} />}
                  </td>
                  <td>{fmt(p.peak, 1)}</td>
                  <td>{fmt(p.target, 1)}</td>
                  <td>{fmt(p.approachRate * 100, 0)} %/s</td>
                </tr>
              ))}
              {anglePulls.map((p) => (
                <tr>
                  <td>∠</td>
                  <td>B{p.bolt}</td>
                  <td>{fmt(p.angle, 0)}°</td>
                  <td>{p.target}°</td>
                  <td>–</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Card>
        <Card>
          <h3>
            {t('tq.issues')} ({result.issues.length})
          </h3>
          {result.issues.length === 0 ? (
            <p>{t('report.noDefects')}</p>
          ) : (
            <ul class="defects" data-testid="defects">
              {result.issues.map((i) => (
                <li>
                  <b>{t('tverdict.' + (i.kind === 'tooFastFinish' ? 'jerky' : i.kind))}</b> — {t('tissue.' + i.kind, { bolt: 'B' + i.bolt, value: fmt(i.value, 1), target: fmt(i.target, 1), pass: i.pass + 1, s: fmt((i.t - t0) / 1000, 1) })}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <Card>
        <h3>{t('tq.chart')}</h3>
        <canvas ref={ref} class="timeline" role="img" aria-label={t('tq.chart')} />
      </Card>
    </div>
  );
}

export const TORQUE_UI: TradeUi<TorqueConfig, TorqueMeasure, TorqueLive, TorqueResult> = {
  Setup: TorqueSetup,
  Live: TorqueLiveView,
  Report: TorqueReport,
  createPointer: (cfg) => new PointerTorqueSource(cfg.targetNm),
  serialise: (cfg) => cfg,
  revive: (raw) => ({ ...makeTorqueConfig((raw as TorqueConfig)?.jobId), ...(raw as Partial<TorqueConfig>) }),
  summary: (r) => r.verdicts.map((v) => t('tverdict.' + v)).join(', '),
  immersive: () => {
    const sc = new HubScene();
    sc.view = { target: new Vector3(0, 0, 20), position: new Vector3(0, -260, 300) };
    return {
      content: sc,
      update(runner) {
        const L = runner.live();
        if (L) sc.set(L.bolt, runner.measures[runner.measures.length - 1]?.turn ?? 0, L.expectedBolt, L.done);
        return { hud: L ? `${t('prompt.tq.' + L.prompt)} · ${fmt(L.torque, 1)} / ${fmt(L.target, 1)}` : '', tone: TONE[L?.prompt ?? ''] ?? 'act' };
      },
    };
  },
};
