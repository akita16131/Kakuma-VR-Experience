import { t } from '../../i18n';
import { Icon } from '../icons';
import { Card, SimBadge } from '../components';
import { app, connect, type SourceChoice } from '../app-state';
import { exercises } from '../../exercises/registry';
import { navigate } from '../router';
import { BleSource, WebSocketSource } from '../../input/sources';
import type { TradeId } from '../../exercises/types';
import { AcademyHero } from '../academy';

const TRADES: { id: TradeId; icon: string }[] = [
  { id: 'welding', icon: 'weld' },
  { id: 'torque', icon: 'torque' },
  { id: 'tester', icon: 'tester' },
];

export function HomePage() {
  const st = app.use();
  const learner = st.learners.find((l) => l.id === st.learnerId);
  const sources: { id: SourceChoice; icon: string; ok: boolean; why?: string }[] = [
    { id: 'ble', icon: 'bluetooth', ok: BleSource.supported(), why: 'src.bleWhy' },
    { id: 'websocket', icon: 'wifi', ok: WebSocketSource.servedByCore() || true },
    { id: 'emulator', icon: 'chip', ok: true },
    { id: 'cursor', icon: 'cursor', ok: true },
  ];
  return (
    <div class="home" data-testid="home">
      {st.hasActive && (
        <Card class="note resume">
          <Icon name="replay" /> {t('home.resume')}
          <button class="big primary" onClick={async () => navigate('#/resume')} data-testid="resume">
            {t('home.resumeBtn')}
          </button>
        </Card>
      )}
      <AcademyHero />
      <div class="home-grid">
        <div class="home-main">
          <h3 class="section-label">
            <Icon name="weld" size={18} /> {t('home.practice')}
          </h3>
          {TRADES.map((tr) => {
            const list = exercises().filter((e) => e.trade === tr.id);
            if (!list.length) return null;
            return (
              <Card class="trade">
                <h3>
                  <Icon name={tr.icon} /> {t('trade.' + tr.id)}
                </h3>
                <div class="ex-grid">
                  {list.map((e) => (
                    <button class="ex" onClick={() => navigate('#/train/' + e.id)} data-testid={'ex-' + e.id}>
                      <Icon name={e.icon} size={44} />
                      <b>{t(e.titleKey)}</b>
                      <small>{t(e.descKey)}</small>
                    </button>
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
        <aside class="home-side" aria-label={t('home.setup')}>
          <Card>
            <h3>
              <Icon name="user" /> {t('home.learner')}
            </h3>
            {st.learners.length === 0 ? (
              <p>
                {t('home.noLearners')}{' '}
                <a href="#/instructor" class="link">
                  {t('nav.instructor')}
                </a>
              </p>
            ) : (
              <div class="seg wrap" role="radiogroup">
                {st.learners.map((l) => (
                  <button class={l.id === st.learnerId ? 'on' : ''} onClick={() => app.set({ learnerId: l.id })} aria-pressed={l.id === st.learnerId} data-testid={'learner-' + l.id}>
                    {l.name} {l.simulated && <SimBadge />}
                  </button>
                ))}
              </div>
            )}
            {learner && (
              <p>
                <a class="link" href={'#/progress/' + learner.id}>
                  <Icon name="chart" size={18} /> {t('home.progressOf', { name: learner.name })}
                </a>
              </p>
            )}
          </Card>
          <Card>
            <h3>
              <Icon name="chip" /> {t('home.source')}
            </h3>
            <div class="sources">
              {sources.map((s) => (
                <button class={'source ' + (st.sourceChoice === s.id ? 'on' : '')} onClick={() => void connect(s.id)} disabled={!s.ok} aria-pressed={st.sourceChoice === s.id} data-testid={'src-' + s.id}>
                  <Icon name={s.icon} size={32} />
                  <b>{t('src.' + s.id)}</b>
                  <small>{t(s.ok ? 'src.' + s.id + 'Desc' : s.why ?? 'src.unavailable')}</small>
                </button>
              ))}
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
