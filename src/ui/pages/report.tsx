import { useEffect, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { Icon } from '../icons';
import { db } from '../../store/db';
import type { AttemptRecord } from '../../store/types';
import { exerciseById } from '../../exercises/registry';
import { tradeUi } from '../trades';
import { navigate } from '../router';

export function ReportPage({ id }: { id: string }) {
  const [rec, setRec] = useState<AttemptRecord | null | undefined>(undefined);
  useEffect(() => {
    void db.attempt(id).then((r) => setRec(r ?? null));
  }, [id]);
  if (rec === undefined) return <p class="muted">{t('common.loading')}</p>;
  if (!rec || !rec.result) return <p>{t('err.noAttempt')}</p>;
  const def = exerciseById(rec.exerciseId);
  if (!def) return <p>{t('err.noExercise')}</p>;
  const ui = tradeUi(def.trade);
  const cfg = ui.revive(rec.config);
  const Report = ui.Report;
  return (
    <div class="train">
      <div class="page-head">
        <button class="icon-btn" onClick={() => history.back()} aria-label={t('common.back')}>
          <Icon name="back" />
        </button>
        <h2>
          <Icon name={def.icon} /> {t(def.titleKey)}
        </h2>
        <span class="muted">{new Date(rec.startedAt).toLocaleString()}</span>
      </div>
      <Report attempt={rec} cfg={cfg} result={rec.result} />
      <div class="actions">
        <button class="big plain" onClick={() => navigate('#/progress/' + rec.learnerId)}>
          <Icon name="chart" /> {t('nav.progress')}
        </button>
      </div>
    </div>
  );
}
