import { useEffect, useRef, useState } from 'preact/hooks';
import { t, fmt } from '../../i18n';
import { Icon } from '../icons';
import { Card, SimBadge } from '../components';
import { app, connect, isEmulator, saveCalibration } from '../app-state';
import { useFrameTick } from '../store';
import { Housing, TERMINALS, type Command } from '../../protocol/packets';
import { FlowCalibrator } from '../../domain/welding/travel';
import type { PhysicalState, Pilot } from '../../emulator/types';
import { IdlePilot, WeldPilot, weldProfile } from '../../emulator/pilots';
import { quatFromTilt } from '../../math/angles';
import { WELDING_STANDARDS } from '../../domain/welding/standards';
import { defaultSetup } from '../../domain/welding/config';

/** emulator only: a pilot that holds a pose with a given housing and grip force */
class StillPilot implements Pilot {
  station = 'hub' as const;
  constructor(
    private housing: Housing,
    private forceN = 0,
  ) {}
  state(): PhysicalState {
    return { housing: this.housing, p: [100, 0, 60], q: quatFromTilt(0, 0, 180), coreButton: false, housingButton: false, forceN: this.forceN, bolt: 0, probeA: 0, probeB: 0 };
  }
}

function Raw() {
  const st = app.use();
  useFrameTick(true, 5);
  const f = st.frame;
  const s = st.stats;
  if (!f) return <p class="muted">{t('device.noData')}</p>;
  const rows: [string, string][] = [
    [t('device.housing'), t('housing.' + f.housing)],
    [t('device.battery'), `${f.vbatMv} mV`],
    [t('device.quat'), f.quat.map((v) => v.toFixed(4)).join(' ')],
    [t('device.tilt'), `${t('param.travelAngle')} ${fmt(f.travelDeg)}°, side ${fmt(f.sideDeg)}°`],
    [t('device.distance'), f.distValid ? `${f.distMm} mm` : t('device.invalid')],
    [t('device.flow'), `${f.flowX}, ${f.flowY} ${f.flowValid ? '' : '(' + t('device.invalid') + ')'}`],
    [t('device.fwSpeed'), `${f.speedMmS} mm/s`],
    [t('device.torque'), `${fmt(f.torqueNm, 2)} N·m · ${fmt(f.turnDeg)}° ${f.clicked ? '· CLICK' : ''}`],
    [t('device.contacts'), `A ${f.contactA}${f.contactA && f.housing === Housing.Tester ? ' ' + TERMINALS[f.contactA] : ''} · B ${f.contactB}${f.contactB ? ' ' + TERMINALS[f.contactB] : ''} · BUS ${f.busMv} mV`],
    [t('device.buttons'), `${t('device.coreBtn')} ${f.coreButton ? '●' : '○'} · ${t('device.housingBtn')} ${f.housingButton ? '●' : '○'}`],
    [t('device.link'), s ? `${fmt(s.rateHz, 1)} Hz · ${t('device.loss')} ${fmt(s.lossPct, 1)} % · seq ${f.seq}` : '–'],
  ];
  return (
    <table class="raw" data-testid="raw" dir="ltr">
      <tbody>
        {rows.map(([k, v]) => (
          <tr>
            <th>{k}</th>
            <td>{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Oled() {
  useFrameTick(true, 4);
  const emu = isEmulator();
  if (!emu) return null;
  return (
    <div class="oled" aria-label={t('device.oled')} dir="ltr" data-testid="oled">
      {emu.emu.fw.oledLines.map((l) => (
        <div>{l}</div>
      ))}
    </div>
  );
}

/** The emulated core's serial log (what the Serial Monitor would show), newest last. */
function CoreLog() {
  useFrameTick(true, 2);
  const emu = isEmulator();
  if (!emu) return null;
  const log = emu.emu.fw.log.slice(-6);
  return (
    <div class="corelog" dir="ltr" data-testid="corelog" aria-label={t('device.log')}>
      <small class="muted">{t('device.log')}</small>
      {log.map((l) => (
        <div>
          <code>
            {(l.t / 1000).toFixed(1)} s · {l.msg}
          </code>
        </div>
      ))}
    </div>
  );
}

type Step = { key: string; run?: () => Promise<void> | void; input?: { label: string; value: number; set: (v: number) => void; unit: string } };

function Wizard({ title, icon, steps, note }: { title: string; icon: string; steps: Step[]; note?: string }) {
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const s = steps[i];
  return (
    <Card class="wizard">
      <h3>
        <Icon name={icon} /> {title}
      </h3>
      {note && <p class="muted">{note}</p>}
      <ol class="steps">
        {steps.map((x, j) => (
          <li class={j === i ? 'cur' : j < i || done ? 'done' : ''}>{t(x.key)}</li>
        ))}
      </ol>
      {s.input && (
        <label class="row">
          <span>{s.input.label}</span>
          <input type="number" step="0.01" value={s.input.value} onInput={(e) => s.input!.set(+(e.target as HTMLInputElement).value)} />
          <span>{s.input.unit}</span>
        </label>
      )}
      <div class="actions">
        <button
          class="big primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await s.run?.();
            setBusy(false);
            if (i < steps.length - 1) setI(i + 1);
            else setDone(true);
          }}
        >
          <Icon name={i < steps.length - 1 ? 'play' : 'check'} /> {t(i < steps.length - 1 ? 'cal.next' : 'cal.finish')}
        </button>
        {(i > 0 || done) && (
          <button
            class="big plain"
            onClick={() => {
              setI(0);
              setDone(false);
            }}
          >
            {t('cal.restart')}
          </button>
        )}
      </div>
      {done && <p class="ok-text">{t('cal.done')}</p>}
    </Card>
  );
}

export function DevicePage() {
  const st = app.use();
  const src = st.source;
  const emu = isEmulator();
  const [kg, setKg] = useState(5);
  const [arm, setArm] = useState(0.195);
  const [dist, setDist] = useState(150);
  const calRef = useRef<FlowCalibrator | null>(null);
  const drag = useRef<{ start: number; endMs: number } | null>(null);
  const send = (c: Command) => src?.send(c);
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  useEffect(() => {
    if (!src) return;
    return src.onFrame((f) => {
      if (calRef.current) calRef.current.push(f.quat, f.flowX, f.flowY, f.distMm, f.distValid && f.flowValid);
    });
  }, [src]);

  const flowSteps: Step[] = [
    { key: 'cal.flow.1', run: () => emu?.setPilot(new IdlePilot([{ atMs: 0, housing: Housing.Weld }], 'tcoupon', false)) },
    {
      key: 'cal.flow.2',
      run: async () => {
        calRef.current = new FlowCalibrator();
        await send({ c: 'K' });
        // emulator: a simulated learner drags 150 mm along the ruler at welding posture
        if (emu) {
          const p = new WeldPilot(weldProfile(WELDING_STANDARDS, defaultSetup(), { speed: 6, startX: 40, endX: 190, arcLen: 15, seed: 5 }));
          emu.setPilot(p);
          drag.current = { start: emu.emuMs, endMs: p.phases.end * 1000 };
        }
      },
    },
    {
      key: 'cal.flow.3',
      input: { label: t('cal.flow.dist'), value: dist, set: setDist, unit: 'mm' },
      run: async () => {
        // emulator: wait for the simulated drag to reach the 190 mm mark
        while (emu && drag.current && emu.emuMs < drag.current.start + drag.current.endMs) await wait(200);
        await send({ c: 'k', mm: dist });
        const cal = calRef.current?.finish(dist);
        calRef.current = null;
        if (cal) await saveCalibration({ ...app.get().cal, flow: cal });
      },
    },
  ];

  return (
    <div class="device" data-testid="device">
      <h2>
        <Icon name="chip" /> {t('nav.device')} <SimBadge show={st.sourceChoice === 'emulator'} />
      </h2>
      <Card>
        <h3>{t('device.connection')}</h3>
        <p>
          <b>{t('src.' + st.sourceChoice)}</b> · {t('conn.' + st.conn)} {src?.deviceName ? `· ${src.deviceName}` : ''}
        </p>
        <div class="actions">
          <button class="big primary" onClick={() => void connect(st.sourceChoice)} data-testid="reconnect">
            <Icon name="replay" /> {t('device.connect')}
          </button>
        </div>
        {st.sourceChoice === 'ble' && <p class="muted">{t('device.bleNote')}</p>}
        {st.sourceChoice === 'websocket' && <p class="muted">{t('device.wifiNote')}</p>}
      </Card>
      <div class="report-grid">
        <Card>
          <h3>{t('device.raw')}</h3>
          <Raw />
        </Card>
        {emu && (
          <Card>
            <h3>{t('device.oled')}</h3>
            <Oled />
            <CoreLog />
            <p class="muted">{t('device.oledNote')}</p>
            <h4>{t('device.emuHousing')}</h4>
            <div class="seg wrap">
              {[Housing.None, Housing.Weld, Housing.Torque, Housing.Tester].map((h) => (
                <button onClick={() => emu.setPilot(new IdlePilot([{ atMs: 0, housing: h }], h === Housing.Torque ? 'hub' : h === Housing.Tester ? 'desk' : 'tcoupon', false))} data-testid={'emu-housing-' + h}>
                  {t('housing.' + h)}
                </button>
              ))}
            </div>
          </Card>
        )}
      </div>
      <h2>{t('cal.title')}</h2>
      <p class="muted">{t('cal.intro')}</p>
      <Wizard
        title={t('cal.gyro.title')}
        icon="gear"
        steps={[
          { key: 'cal.gyro.1', run: () => emu?.setPilot(new StillPilot(app.get().frame?.housing ?? Housing.Weld)) },
          {
            key: 'cal.gyro.2',
            run: async () => {
              await send({ c: 'Z' });
              await wait(2600);
            },
          },
        ]}
      />
      <Wizard
        title={t('cal.load.title')}
        icon="torque"
        note={t('cal.load.note')}
        steps={[
          { key: 'cal.load.1', run: () => emu?.setPilot(new StillPilot(Housing.Torque, 0)) },
          {
            key: 'cal.load.2',
            run: async () => {
              await wait(1800);
              await send({ c: 'T' });
              await wait(1500);
            },
          },
          { key: 'cal.load.3', input: { label: t('cal.load.mass'), value: kg, set: setKg, unit: 'kg' }, run: () => emu?.setPilot(new StillPilot(Housing.Torque, kg * 9.81)) },
          {
            key: 'cal.load.4',
            run: async () => {
              await wait(1200);
              await send({ c: 'C', kg });
              await wait(2500);
            },
          },
          {
            key: 'cal.load.5',
            input: { label: t('cal.load.arm'), value: arm, set: setArm, unit: 'm' },
            run: async () => {
              await send({ c: 'A', m: arm });
              emu?.setPilot(new StillPilot(Housing.Torque, 0));
            },
          },
        ]}
      />
      <Wizard title={t('cal.flow.title')} icon="weld" note={t('cal.flow.note')} steps={flowSteps} />
      <Card>
        <h3>{t('cal.current')}</h3>
        <p dir="ltr">
          flow k = {st.cal.flow ? st.cal.flow.k.toFixed(5) : '0.0209 (default)'} · axis {st.cal.flow ? st.cal.flow.axis.map((v) => v.toFixed(2)).join(', ') : '-1, 0'}
        </p>
        <div class="actions">
          <button class="big plain" onClick={() => void send({ c: 'H', ms: 300 })}>
            <Icon name="sound" /> {t('device.buzz')}
          </button>
        </div>
      </Card>
    </div>
  );
}
