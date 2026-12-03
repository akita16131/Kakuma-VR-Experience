import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { Icon } from '../icons';
import { app, connect, isEmulator } from '../app-state';
import { exerciseById, exercises } from '../../exercises/registry';
import { tradeUi } from '../trades';
import { AttemptRunner, type AttemptInput } from '../../exercises/attempt';
import { SceneHost } from '../../scene/host';
import { isIOS, isStandalone, secure, startImmersive, stopImmersive, watchHead, type StartReport } from '../../platform/device';
import { navigate } from '../router';
import { db, uid } from '../../store/db';
import { SCHEMA } from '../../store/types';
import { compact } from './train';
import type { BaseResult } from '../../exercises/types';
import { ArcAudio } from '../../scene/audio';

/**
 * Headset mode: side-by-side stereo for the build-pack viewer. The tool always comes from the
 * core (or the emulator / cursor), never from the phone; the phone's motion sensors only turn the
 * view, and only if the learner switches head tracking on (it needs a secure context).
 */
export function HeadsetPage({ exerciseId }: { exerciseId?: string }) {
  const st = app.use();
  const def = exerciseById(exerciseId ?? '') ?? exercises()[0];
  const ui = tradeUi(def.trade);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [started, setStarted] = useState(false);
  const [report, setReport] = useState<StartReport | null>(null);
  const [hud, setHud] = useState({ hud: '', tone: 'act' as 'ok' | 'act' | 'stop' });
  const stopRef = useRef<() => Promise<void>>(async () => {});
  const s = st.settings;

  async function start() {
    const rep = await startImmersive(s.headTracking);
    setReport(rep);
    setStarted(true);
  }

  useEffect(() => {
    if (!started || !canvas.current || !ui.immersive) return;
    let host: SceneHost;
    try {
      host = new SceneHost(canvas.current, s.quality);
    } catch {
      return;
    }
    const raw = sessionStorage.getItem('kakuma.headsetCfg');
    const cfg = raw ? ui.revive(JSON.parse(raw)) : def.defaultConfig();
    const imm = ui.immersive(cfg);
    host.setContent(imm.content);
    host.setStereo(true, s.ipd, s.distortion);
    const audio = new ArcAudio();
    audio.enabled = s.sound;
    audio.start();
    // look: touch-drag by default; head tracking if on and permitted
    let yaw = 0,
      pitch = 0;
    const base = { t: imm.content.view.target.clone(), p: imm.content.view.position.clone() };
    const applyLook = () => {
      const off = base.p.clone().sub(base.t);
      const r = off.length();
      const az = Math.atan2(off.y, off.x) + (yaw * Math.PI) / 180;
      const el = Math.asin(off.z / r) + (pitch * Math.PI) / 180;
      host.camera.position.set(base.t.x + r * Math.cos(el) * Math.cos(az), base.t.y + r * Math.cos(el) * Math.sin(az), base.t.z + r * Math.sin(el));
      host.camera.lookAt(base.t);
    };
    let unHead: (() => void) | null = null;
    if (s.headTracking && report?.motion === 'ok') unHead = watchHead((y, p) => ((yaw = -y * 0.6), (pitch = p * 0.4), applyLook()));
    let drag: { x: number; y: number } | null = null;
    const c = canvas.current;
    const down = (e: PointerEvent) => (drag = { x: e.clientX, y: e.clientY });
    const move = (e: PointerEvent) => {
      if (!drag) return;
      yaw -= (e.clientX - drag.x) * 0.15;
      pitch = Math.max(-30, Math.min(30, pitch + (e.clientY - drag.y) * 0.1));
      drag = { x: e.clientX, y: e.clientY };
      applyLook();
    };
    const up = () => (drag = null);
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);

    let runner: AttemptRunner<unknown, unknown, unknown, BaseResult> | null = null;
    let off: (() => void) | null = null;
    void (async () => {
      let input: AttemptInput<unknown>;
      if (app.get().sourceChoice === 'cursor' && ui.createPointer) input = { pointer: ui.createPointer(ui.forCursor ? ui.forCursor(cfg) : cfg) };
      else {
        if (!app.get().source) await connect(app.get().sourceChoice === 'cursor' ? 'emulator' : app.get().sourceChoice);
        input = { core: app.get().source! };
        const emu = isEmulator();
        if (emu && def.demoPilot) emu.setPilot(def.demoPilot(cfg, 'good', Math.floor(Math.random() * 1e6)));
      }
      runner = new AttemptRunner(def, cfg, input, app.get().cal) as AttemptRunner<unknown, unknown, unknown, BaseResult>;
      await runner!.start();
      let last = 0;
      off = runner!.onUpdate(() => {
        const h = imm.update(runner as never);
        audio.set(!!h.lit, false, 1);
        host.invalidate();
        const now = performance.now();
        if (now - last > 200) {
          last = now;
          setHud({ hud: h.hud, tone: h.tone });
        }
        if (runner!.engine.done()) void stopRef.current();
      });
    })();
    stopRef.current = async () => {
      off?.();
      unHead?.();
      audio.stop();
      if (runner && runner.state === 'live') {
        const result = runner.stop();
        const id = uid();
        await db.saveAttempt({
          id,
          learnerId: app.get().learnerId ?? 'guest',
          exerciseId: def.id,
          trade: def.trade,
          config: ui.serialise(cfg),
          inputKind: runner.meta.inputKind,
          inputClass: runner.meta.inputClass,
          simulated: runner.meta.simulated,
          deviceName: runner.meta.deviceName,
          startedAt: runner.startedAt,
          endedAt: Date.now(),
          measures: compact(runner.measures),
          result,
          appVersion: __APP_VERSION__,
          schema: SCHEMA,
        });
        await stopImmersive();
        navigate('#/report/' + id);
      }
    };
    return () => {
      c.removeEventListener('pointerdown', down);
      c.removeEventListener('pointermove', move);
      c.removeEventListener('pointerup', up);
      off?.();
      unHead?.();
      audio.stop();
      host.dispose();
    };
  }, [started]);

  if (!started)
    return (
      <div class="headset-start" data-testid="headset">
        <button class="tap-start" onClick={() => void start()} data-testid="tap-start">
          <Icon name="headset" size={72} />
          <b>{t('headset.tap')}</b>
          <small>{t(def.titleKey)}</small>
        </button>
        <div class="headset-notes">
          <p>
            {t('headset.ipdNow', { ipd: s.ipd })}{' '}
            <a class="link" href="#/settings">
              {t('nav.settings')}
            </a>
          </p>
          {isIOS() && !isStandalone() && <p>{t('headset.iosFullscreen')}</p>}
          {!secure() && <p>{t('headset.insecure')}</p>}
          <p>{t('headset.toolNote')}</p>
          <button class="big plain" onClick={() => navigate('#/')}>
            <Icon name="back" /> {t('common.back')}
          </button>
        </div>
      </div>
    );
  return (
    <div class="headset" data-testid="headset-live" onDblClick={() => void stopRef.current()}>
      <canvas ref={canvas} />
      {[0, 1].map((i) => (
        <div class={'hud hud-' + i + ' p-' + hud.tone} aria-hidden={i === 1}>
          {hud.hud}
        </div>
      ))}
      {s.debug && <div class="fps">{report ? `fs:${report.fullscreen} or:${report.orientation} wl:${report.wakeLock} mo:${report.motion}` : ''}</div>}
      <button class="hs-exit" onClick={() => void stopRef.current()} aria-label={t('train.stop')}>
        <Icon name="stop" />
      </button>
    </div>
  );
}
