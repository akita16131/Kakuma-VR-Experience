import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { Icon } from '../icons';
import { Card, CursorBadge, Prompt, ScoreRing, SimBadge } from '../components';
import { SceneView } from '../scene-view';
import { DeskScene } from '../../scene/station-scenes';
import type { SceneHost } from '../../scene/host';
import { ISO_STD, makeTesterConfig, pairName, type TesterConfig, type TesterLive, type TesterMeasure, type TesterResult } from '../../domain/tester/procedure';
import { PointerTesterSource } from '../../input/pointer-trades';
import type { AttemptRunner } from '../../exercises/attempt';
import type { AttemptRecord } from '../../store/types';
import { TERMINALS } from '../../protocol/packets';
import type { TradeUi } from './types';

const TONE: Record<string, 'ok' | 'act' | 'stop'> = { done: 'ok', failed: 'stop', liveFound: 'stop', testerDead: 'stop' };

function TesterSetup({ cfg }: { cfg: TesterConfig; setCfg: (c: TesterConfig) => void }) {
  const p = ISO_STD.procedures[cfg.procedure];
  return (
    <div class="setup" data-testid="tester-setup">
      <Card>
        <h3>
          <Icon name="tester" /> {t(p.labelKey)}
        </h3>
        <ol>
          <li>{t('iso.s.isolate')}</li>
          <li>{t('iso.s.prove', { pair: pairName(cfg.prove) })}</li>
          {cfg.tests.map((x) => (
            <li dir="ltr">{pairName(x)}</li>
          ))}
          <li>{t('iso.s.proveAgain', { pair: pairName(cfg.prove) })}</li>
          <li>{t('iso.s.declare')}</li>
        </ol>
        <p class="src">
          {t('setup.source')}: {ISO_STD.sources['hse-gs38'].title}; {ISO_STD.sources['martindale'].title} <span class="badge ok">{t('src.verified')}</span>; {t('iso.pairsSource')} <span class="badge warn">{t('src.unverified')}</span>
        </p>
      </Card>
      <Card class="note">
        <Icon name="warn" /> {t('iso.noMains')}
      </Card>
    </div>
  );
}

function Steps({ L, cfg }: { L: TesterLive; cfg: TesterConfig }) {
  const st = L.step;
  const order = ['isolate', 'prove', 'test', 'proveAfter', 'declare'];
  const at = order.indexOf(st);
  const cls = (i: number) => (L.failed ? '' : i < at || st === 'done' ? 'done' : i === at ? 'cur' : '');
  return (
    <ol class="steps big-steps" data-testid="iso-steps">
      <li class={cls(0)}>{t('iso.s.isolate')}</li>
      <li class={cls(1)}>{t('iso.s.prove', { pair: pairName(cfg.prove) })}</li>
      {cfg.tests.map((x, i) => (
        <li class={L.done.includes(i) ? 'done' : st === 'test' && L.nextPair && pairName(L.nextPair) === pairName(x) ? 'cur' : ''} dir="ltr">
          {pairName(x)}
        </li>
      ))}
      <li class={cls(3)}>{t('iso.s.proveAgain', { pair: pairName(cfg.prove) })}</li>
      <li class={cls(4)}>{t('iso.s.declare')}</li>
    </ol>
  );
}

function TesterLiveView({ runner, cfg }: { runner: AttemptRunner<TesterConfig, TesterMeasure, TesterLive, TesterResult>; cfg: TesterConfig }) {
  const [, force] = useState(0);
  const sceneRef = useRef<DeskScene | null>(null);
  const hostRef = useRef<SceneHost | null>(null);
  useEffect(() => {
    let last = 0;
    return runner.onUpdate(() => {
      const L = runner.live();
      if (L && sceneRef.current) {
        sceneRef.current.set(L.a, L.b, L.reading);
        hostRef.current?.invalidate();
      }
      if (performance.now() - last > 60) {
        last = performance.now();
        force((x) => x + 1);
      }
    });
  }, [runner]);
  const L = runner.live();
  const pointer = 'pointer' in runner.input ? (runner.input.pointer as PointerTesterSource) : null;
  const act = (a: string) => runner.action(a);
  return (
    <div class="live" data-testid="live">
      <div class="live-scene">
        <SceneView
          make={() => {
            const sc = new DeskScene();
            sceneRef.current = sc;
            return sc;
          }}
          onHost={(h) => (hostRef.current = h)}
        />
        <Prompt k={'iso.' + (L?.prompt ?? 'isolate')} tone={TONE[L?.prompt ?? ''] ?? 'act'} />
      </div>
      <div class="live-panel">
        <div class="tester-display" data-testid="tester-display" dir="ltr">
          <span>{L?.a ? TERMINALS[L.a] : '—'}</span>
          <b>{L?.reading === null || L?.reading === undefined ? '— — —' : `${Math.round(L.reading)} V`}</b>
          <span>{L?.b ? TERMINALS[L.b] : '—'}</span>
        </div>
        {L && <Steps L={L} cfg={cfg} />}
        <div class="actions">
          <button class="big plain" onClick={() => act('isolated')} disabled={L?.step !== 'isolate'} data-testid="act-isolated">
            <Icon name="lock" /> {t('iso.a.isolated')}
          </button>
          <button class="big primary" onClick={() => act('declareDead')} data-testid="act-dead">
            <Icon name="check" /> {t('iso.a.dead')}
          </button>
          <button class="big danger" onClick={() => act('declareLive')} data-testid="act-live">
            <Icon name="warn" /> {t('iso.a.live')}
          </button>
          <button class="big plain" onClick={() => act('testerFaulty')} data-testid="act-faulty">
            <Icon name="x" /> {t('iso.a.faulty')}
          </button>
        </div>
      </div>
      {pointer && <PointerTesterControl src={pointer} />}
    </div>
  );
}

function PointerTesterControl({ src }: { src: PointerTesterSource }) {
  const [probe, setProbe] = useState<'a' | 'b'>('a');
  const [, force] = useState(0);
  return (
    <div class="cursor-controls" data-testid="cursor-controls">
      <p class="cursor-note">
        <Icon name="cursor" /> {t('iso.cursorNote')}
      </p>
      <div class="seg">
        <button class={probe === 'a' ? 'on probe-red' : 'probe-red'} onClick={() => setProbe('a')} data-testid="probe-a">
          {t('iso.probeA')} {src.a ? TERMINALS[src.a] : ''}
        </button>
        <button class={probe === 'b' ? 'on' : ''} onClick={() => setProbe('b')} data-testid="probe-b">
          {t('iso.probeB')} {src.b ? TERMINALS[src.b] : ''}
        </button>
      </div>
      <div class="terminals">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <button
            class={'term ' + (src.a === i ? 'pa ' : '') + (src.b === i ? 'pb' : '')}
            onClick={() => {
              if (probe === 'a') {
                src.a = src.a === i ? 0 : i;
                setProbe('b');
              } else {
                src.b = src.b === i ? 0 : i;
                setProbe('a');
              }
              force((x) => x + 1);
            }}
            data-testid={'term-' + i}
            dir="ltr"
          >
            T{i}
            <small>{TERMINALS[i]}</small>
          </button>
        ))}
      </div>
      <button
        class="big primary test-btn"
        onPointerDown={() => (src.test = true)}
        onPointerUp={() => (src.test = false)}
        onPointerLeave={() => (src.test = false)}
        data-testid="test-btn"
      >
        <Icon name="tester" /> {t('iso.test')}
      </button>
    </div>
  );
}

function TesterReport({ attempt, result }: { attempt: AttemptRecord; cfg: TesterConfig; result: TesterResult }) {
  const t0 = (attempt.measures[0] as TesterMeasure | undefined)?.t ?? 0;
  return (
    <div class="report" data-testid="report">
      <div class="report-head">
        <ScoreRing score={result.overall} />
        <div>
          <h2>{t(result.pass ? 'iso.passed' : 'iso.failed')}</h2>
          <p>
            <SimBadge show={attempt.simulated} /> <CursorBadge show={attempt.inputClass === 'cursor'} />{' '}
            {result.verdicts.map((v) => (
              <span class={'chip v-' + v}>{t('iverdict.' + v)}</span>
            ))}
          </p>
        </div>
      </div>
      <Card class="topfix">
        <h3>
          <Icon name="star" /> {t(result.pass ? 'report.topFix' : 'iso.why')}
        </h3>
        <p class="big-text" data-testid="topfix">
          {t(result.topFix.key, { detail: result.topFix.detail ?? '' })}
        </p>
      </Card>
      <Card>
        <h3>{t('iso.readings')}</h3>
        <div class="tscroll"><table class="params" dir="ltr">
          <thead>
            <tr>
              <th>s</th>
              <th>{t('iso.pair')}</th>
              <th>{t('iso.reading')}</th>
              <th>{t('iso.kind')}</th>
            </tr>
          </thead>
          <tbody>
            {result.events.map((e) => (
              <tr>
                <td>{((e.t - t0) / 1000).toFixed(1)}</td>
                <td>{pairName(e.pair)}</td>
                <td>{e.reading} V</td>
                <td>{t('iso.k.' + e.kind)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
        {result.warnings.length > 0 && <p class="muted">{t('iso.warnings', { n: result.warnings.length })}</p>}
      </Card>
    </div>
  );
}

export const TESTER_UI: TradeUi<TesterConfig, TesterMeasure, TesterLive, TesterResult> = {
  Setup: TesterSetup,
  Live: TesterLiveView,
  Report: TesterReport,
  createPointer: () => new PointerTesterSource(),
  serialise: (cfg) => cfg,
  revive: (raw) => ({ ...makeTesterConfig((raw as TesterConfig)?.procedure, (raw as TesterConfig)?.scenario), ...(raw as Partial<TesterConfig>) }),
  summary: (r) => r.verdicts.map((v) => t('iverdict.' + v)).join(', '),
  immersive: () => {
    const sc = new DeskScene();
    return {
      content: sc,
      update(runner) {
        const L = runner.live();
        if (L) sc.set(L.a, L.b, L.reading);
        return { hud: t('prompt.iso.' + (L?.prompt ?? 'isolate')), tone: TONE[L?.prompt ?? ''] ?? 'act' };
      },
    };
  },
};
