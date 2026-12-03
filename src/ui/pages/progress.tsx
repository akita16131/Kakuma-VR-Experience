import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { Icon } from '../icons';
import { Card, CursorBadge, SimBadge } from '../components';
import { app } from '../app-state';
import { db } from '../../store/db';
import type { AttemptRecord } from '../../store/types';
import { exerciseById, exercises, skillsOf } from '../../exercises/registry';
import { evaluateCompetencies } from '../../exercises/competencies';
import { navigate } from '../router';

/** Score over attempts for one exercise: hardware solid line, cursor dashed. */
function TrendChart({ attempts }: { attempts: AttemptRecord[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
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
    const fg = getComputedStyle(c).getPropertyValue('--fg') || '#000';
    const acc = getComputedStyle(c).getPropertyValue('--accent') || '#0072b2';
    g.clearRect(0, 0, W, H);
    g.strokeStyle = fg;
    g.globalAlpha = 0.3;
    for (const v of [50, 75]) {
      const y = H - (v / 100) * (H - 10) - 5;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
    }
    g.globalAlpha = 1;
    const sorted = [...attempts].sort((a, b) => a.startedAt - b.startedAt);
    for (const cls of ['hardware', 'cursor'] as const) {
      const pts = sorted.filter((a) => a.inputClass === cls && a.result);
      if (!pts.length) continue;
      g.strokeStyle = cls === 'hardware' ? acc : fg;
      g.setLineDash(cls === 'cursor' ? [6, 4] : []);
      g.lineWidth = 2.5;
      g.beginPath();
      pts.forEach((a, i) => {
        const x = sorted.length > 1 ? (sorted.indexOf(a) / (sorted.length - 1)) * (W - 20) + 10 : W / 2;
        const y = H - (a.result!.overall / 100) * (H - 10) - 5;
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.stroke();
      g.setLineDash([]);
      for (const a of pts) {
        const x = sorted.length > 1 ? (sorted.indexOf(a) / (sorted.length - 1)) * (W - 20) + 10 : W / 2;
        const y = H - (a.result!.overall / 100) * (H - 10) - 5;
        g.fillStyle = cls === 'hardware' ? acc : fg;
        if (cls === 'hardware') g.fillRect(x - 4, y - 4, 8, 8);
        else {
          g.beginPath();
          g.arc(x, y, 4, 0, 7);
          g.fill();
        }
      }
    }
  });
  return <canvas class="progress-chart" ref={ref} role="img" aria-label={t('progress.chart')} />;
}

export function ProgressPage({ learnerId }: { learnerId: string }) {
  const st = app.use();
  const [atts, setAtts] = useState<AttemptRecord[] | null>(null);
  const learner = st.learners.find((l) => l.id === learnerId);
  useEffect(() => {
    void db.attemptsOf(learnerId).then(setAtts);
  }, [learnerId]);
  if (!learnerId) return <p>{t('home.noLearners')}</p>;
  if (!atts) return <p class="muted">{t('common.loading')}</p>;
  const comps = evaluateCompetencies(atts, skillsOf);
  return (
    <div class="progress" data-testid="progress">
      <h2>
        <Icon name="chart" /> {t('progress.title', { name: learner?.name ?? learnerId })} {learner?.simulated && <SimBadge />}
      </h2>
      {atts.length === 0 && <p>{t('progress.none')}</p>}
      <div class="report-grid">
        {exercises().map((e) => {
          const list = atts.filter((a) => a.exerciseId === e.id && a.result);
          if (!list.length) return null;
          const best = (cls: 'hardware' | 'cursor') => Math.max(-1, ...list.filter((a) => a.inputClass === cls).map((a) => a.result!.overall));
          const bh = best('hardware');
          const bc = best('cursor');
          return (
            <Card>
              <h3>
                <Icon name={e.icon} /> {t(e.titleKey)}
              </h3>
              <TrendChart attempts={list} />
              <p class="legend-line">
                <span class="key hw">■ {t('progress.hardware')}</span> <span class="key cur">● {t('progress.cursor')}</span>
              </p>
              <p>
                <Icon name="star" size={18} /> {t('progress.best')}: {bh >= 0 ? <b dir="ltr">{Math.round(bh)}</b> : '–'} ({t('progress.hardware')}) · {bc >= 0 ? <b dir="ltr">{Math.round(bc)}</b> : '–'} ({t('progress.cursor')})
              </p>
              <p class="muted">{t('progress.count', { n: list.length })}</p>
            </Card>
          );
        })}
      </div>
      <Card>
        <h3>
          <Icon name="check" /> {t('progress.competencies')}
        </h3>
        <ul class="comps" data-testid="competencies">
          {comps.map((c) => (
            <li class={c.met ? 'met' : ''}>
              <Icon name={c.met ? 'check' : 'x'} size={20} />
              <span>{t(c.comp.labelKey)}</span>
              {c.met && c.evidence && (
                <a class="link" href={'#/report/' + c.evidence.id}>
                  {t('progress.evidence')} ({Math.round(c.evidence.result!.overall)})
                </a>
              )}
              {c.simulatedOnly && <SimBadge />}
            </li>
          ))}
        </ul>
        <p class="muted">{t('progress.compNote')}</p>
      </Card>
      <Card>
        <h3>{t('progress.attempts')}</h3>
        <table class="attempts">
          <tbody>
            {[...atts]
              .sort((a, b) => b.startedAt - a.startedAt)
              .map((a) => (
                <tr onClick={() => navigate('#/report/' + a.id)} class="click" data-testid="attempt-row">
                  <td>{new Date(a.startedAt).toLocaleString()}</td>
                  <td>{t(exerciseById(a.exerciseId)?.titleKey ?? a.exerciseId)}</td>
                  <td dir="ltr">{a.result ? Math.round(a.result.overall) : '–'}</td>
                  <td>
                    <SimBadge show={a.simulated} /> <CursorBadge show={a.inputClass === 'cursor'} />
                  </td>
                  <td>{a.result?.verdicts.map((v) => t('verdict.' + v)).join(', ')}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
