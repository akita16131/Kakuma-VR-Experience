/** The academy path on Home: level tiles that open one after another. */
import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n';
import { Icon } from './icons';
import { app } from './app-state';
import { db } from '../store/db';
import { LEVELS, levelHref, levelStates, type LevelState } from '../academy/levels';

export function AcademyHero() {
  const st = app.use();
  const learnerId = st.learnerId ?? 'guest';
  const [states, setStates] = useState<LevelState[] | null>(null);
  useEffect(() => {
    void db.learningOf(learnerId).then((r) => setStates(levelStates(r)));
  }, [learnerId]);
  const s = states ?? levelStates([]);
  const done = s.filter((x) => x === 'done').length;
  const next = s.indexOf('next');
  const all = done === LEVELS.length;
  return (
    <section class="hero" data-testid="academy" aria-labelledby="academy-title">
      <div class="hero-head">
        <div>
          <p class="hero-kicker">{t('academy.kicker')}</p>
          <h2 id="academy-title">{t('academy.title')}</h2>
          <p class="hero-sub">{t(all ? 'academy.complete' : 'academy.subtitle')}</p>
        </div>
        <div class="hero-meter" aria-label={t('academy.progress', { done, total: LEVELS.length })}>
          <span class="hero-count" dir="ltr">
            {done}
            <small>/{LEVELS.length}</small>
          </span>
          <span class="hero-bar">
            <span style={{ width: `${(100 * done) / LEVELS.length}%` }} />
          </span>
          {next >= 0 && (
            <a class="big primary hero-cta" href={levelHref(LEVELS[next])} data-testid="academy-continue">
              <Icon name="play" size={22} /> {t(done === 0 ? 'academy.begin' : 'academy.continue')}
            </a>
          )}
        </div>
      </div>
      <ol class="levels">
        {LEVELS.map((l, i) => {
          const state = s[i];
          const body = (
            <>
              <span class="lv-icon">
                <Icon name={state === 'done' ? 'check' : state === 'locked' ? 'lock' : l.icon} size={26} />
              </span>
              <span class="lv-n">{t('academy.level', { n: i + 1 })}</span>
              <b class="lv-title">{t('academy.l.' + l.id)}</b>
              <small class="lv-state">{t('academy.state.' + state)}</small>
            </>
          );
          return (
            <li class={'lv lv-' + state} data-testid={'level-' + l.id} data-state={state}>
              {state === 'locked' ? <div class="lv-card" aria-disabled="true">{body}</div> : <a class="lv-card" href={levelHref(l)}>{body}</a>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
