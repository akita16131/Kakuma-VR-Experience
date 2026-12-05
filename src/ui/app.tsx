import { useEffect, useState } from 'preact/hooks';
import { t, LANGS, setLang, onLangChange, type LangCode } from '../i18n';
import { Icon } from './icons';
import { app, saveSettings } from './app-state';
import { useRoute, navigate } from './router';
import { HomePage } from './pages/home';
import { TrainPage } from './pages/train';
import { ReportPage } from './pages/report';
import { SettingsPage } from './pages/settings';
import { DevicePage } from './pages/device';
import { ProgressPage } from './pages/progress';
import { InstructorPage } from './pages/instructor';
import { TranslationsPage } from './pages/translations';
import { AboutPage } from './pages/about';
import { HeadsetPage } from './pages/headset';
import { LearnPage } from './pages/learn';
import { ClassPage } from './pages/class';
import { db } from '../store/db';
import { Housing } from '../protocol/packets';

function ConnChip() {
  const st = app.use();
  const f = st.frame;
  const pct = f ? Math.max(0, Math.min(100, Math.round(((f.vbatMv - 3300) * 100) / 850))) : null;
  const icon = st.sourceChoice === 'ble' ? 'bluetooth' : st.sourceChoice === 'websocket' ? 'wifi' : st.sourceChoice === 'cursor' ? 'cursor' : 'chip';
  return (
    <a class={'conn c-' + st.conn} href="#/device" data-testid="conn" title={t('conn.' + st.conn)}>
      <Icon name={icon} size={20} />
      <span class="conn-state">{t('conn.' + st.conn)}</span>
      {f && st.sourceChoice !== 'cursor' && (
        <>
          <span class="conn-housing">{t('housing.' + f.housing)}</span>
          <span class={'conn-bat ' + (pct! < 20 ? 'low' : '')} dir="ltr">
            <Icon name="battery" size={18} /> {pct}%
          </span>
        </>
      )}
    </a>
  );
}

export function App() {
  const st = app.use();
  const route = useRoute();
  const [, rerender] = useState(0);
  useEffect(() => onLangChange(() => rerender((x) => x + 1)), []);
  useEffect(() => {
    document.documentElement.dataset.theme = st.settings.theme;
  }, [st.settings.theme]);
  const [page, a, b] = route;
  let body;
  switch (page) {
    case 'train':
      body = <TrainPage key={a} exerciseId={a} />;
      break;
    case 'resume':
      body = <Resume />;
      break;
    case 'report':
      body = <ReportPage id={a} />;
      break;
    case 'settings':
      body = <SettingsPage />;
      break;
    case 'device':
      body = <DevicePage />;
      break;
    case 'progress':
      body = <ProgressPage learnerId={a ?? st.learnerId ?? ''} />;
      break;
    case 'instructor':
      body = <InstructorPage tab={a} sub={b} />;
      break;
    case 'class':
      body = <ClassPage />;
      break;
    case 'learn':
      body = <LearnPage key={route.join('/')} route={route.slice(1)} />;
      break;
    case 'translations':
      body = <TranslationsPage />;
      break;
    case 'about':
      body = <AboutPage />;
      break;
    case 'headset':
      body = <HeadsetPage exerciseId={a} />;
      break;
    default:
      body = <HomePage />;
  }
  if (page === 'headset') return body;
  return (
    <div class="shell">
      <header class="top">
        <a href="#/" class="brand" aria-label={t('nav.home')}>
          <Icon name="weld" size={28} />
          <span>{t('app.name')}</span>
        </a>
        <ConnChip />
        <nav class="nav">
          <a href="#/learn" class={page === 'learn' ? 'on' : ''} aria-label={t('nav.learn')} title={t('nav.learn')} data-testid="nav-learn">
            <Icon name="grad" />
          </a>
          <a href="#/class" class={page === 'class' ? 'on' : ''} aria-label={t('nav.class')} title={t('nav.class')} data-testid="nav-class">
            <Icon name="users" />
          </a>
          <a href="#/progress" class={page === 'progress' ? 'on' : ''} aria-label={t('nav.progress')} title={t('nav.progress')}>
            <Icon name="chart" />
          </a>
          <a href="#/instructor" class={page === 'instructor' ? 'on' : ''} aria-label={t('nav.instructor')} title={t('nav.instructor')} data-testid="nav-instructor">
            <Icon name="lock" />
          </a>
          <a href="#/settings" class={page === 'settings' ? 'on' : ''} aria-label={t('nav.settings')} title={t('nav.settings')} data-testid="nav-settings">
            <Icon name="gear" />
          </a>
          <select
            class="lang"
            value={st.settings.lang}
            onChange={async (e) => {
              const code = (e.target as HTMLSelectElement).value as LangCode;
              await setLang(code);
              await saveSettings({ lang: code });
            }}
            aria-label={t('settings.language')}
            data-testid="lang"
          >
            {LANGS.map((l) => (
              <option value={l.code}>{l.name}</option>
            ))}
          </select>
          <button class="icon-btn theme-btn" onClick={() => void saveSettings({ theme: st.settings.theme === 'sun' ? 'workshop' : 'sun' })} aria-label={t('settings.theme')} title={t(st.settings.theme === 'sun' ? 'theme.workshop' : 'theme.sun')} data-testid="theme">
            <Icon name={st.settings.theme === 'sun' ? 'moon' : 'sun'} />
          </button>
        </nav>
      </header>
      {!st.settings.seenIntro && page !== 'about' && (
        <div class="intro" role="note">
          <Icon name="info" /> <span>{t('intro.text')}</span>
          <a class="link" href="#/about">
            {t('intro.more')}
          </a>
          <button class="icon-btn" onClick={() => void saveSettings({ seenIntro: true })} aria-label={t('common.close')} data-testid="intro-close">
            <Icon name="x" />
          </button>
        </div>
      )}
      <main>{body}</main>
      <footer class="foot">
        <a href="#/about">{t('nav.about')}</a> · <a href="#/translations">{t('nav.translations')}</a> · <a href="#/device">{t('nav.device')}</a> · <a href={'#/headset'}>{t('nav.headset')}</a>
        <span class="muted"> · v{__APP_VERSION__}</span>
      </footer>
    </div>
  );
}

function Resume() {
  const [ex, setEx] = useState<string | null>(null);
  useEffect(() => {
    void db.active().then((a) => (a ? setEx(a.exerciseId) : navigate('#/')));
  }, []);
  if (!ex) return <p class="muted">{t('common.loading')}</p>;
  return <TrainPage exerciseId={ex} resume />;
}

export { Housing };
