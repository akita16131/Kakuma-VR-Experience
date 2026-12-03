import { t, LANGS, setLang, type LangCode } from '../../i18n';
import { Icon } from '../icons';
import { Card } from '../components';
import { app, saveSettings, type Settings } from '../app-state';

function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div class="setting">
      <span class="setting-label">{label}</span>
      <div class="seg" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button class={o.v === value ? 'on' : ''} onClick={() => onChange(o.v)} aria-pressed={o.v === value}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SettingsPage() {
  const s = app.use().settings;
  const set = (p: Partial<Settings>) => void saveSettings(p);
  return (
    <div class="settings" data-testid="settings">
      <h2>
        <Icon name="gear" /> {t('nav.settings')}
      </h2>
      <Card>
        <Seg
          label={t('settings.language')}
          value={s.lang}
          options={LANGS.map((l) => ({ v: l.code, label: l.name }))}
          onChange={async (v) => {
            await setLang(v as LangCode);
            set({ lang: v as LangCode });
          }}
        />
        <Seg label={t('settings.theme')} value={s.theme} options={[{ v: 'sun', label: t('theme.sun') }, { v: 'workshop', label: t('theme.workshop') }]} onChange={(v) => set({ theme: v })} />
        <Seg label={t('settings.display')} value={s.displayMode} options={[{ v: 'screen', label: t('display.screen') }, { v: 'headset', label: t('display.headset') }]} onChange={(v) => set({ displayMode: v })} />
        <Seg label={t('settings.quality')} value={s.quality} options={[{ v: 'low', label: t('quality.low') }, { v: 'medium', label: t('quality.medium') }, { v: 'high', label: t('quality.high') }]} onChange={(v) => set({ quality: v })} />
        <Seg label={t('settings.lens')} value={s.lens} options={[{ v: 'auto', label: t('lens.autoName') }, { v: 'passive', label: t('lens.passiveName') }]} onChange={(v) => set({ lens: v })} />
        <Seg label={t('settings.sound')} value={s.sound ? 1 : 0} options={[{ v: 1, label: t('common.on') }, { v: 0, label: t('common.off') }]} onChange={(v) => set({ sound: v === 1 })} />
        <Seg label={t('settings.debug')} value={s.debug ? 1 : 0} options={[{ v: 1, label: t('common.on') }, { v: 0, label: t('common.off') }]} onChange={(v) => set({ debug: v === 1 })} />
      </Card>
      <Card>
        <h3>
          <Icon name="headset" /> {t('settings.headset')}
        </h3>
        <Seg label={t('settings.ipd')} value={s.ipd} options={[60, 64, 68].map((v) => ({ v: v as 60 | 64 | 68, label: `${v} mm` }))} onChange={(v) => set({ ipd: v })} />
        <label class="row">
          <span>{t('settings.distortion')}</span>
          <input type="range" min={0} max={0.5} step={0.01} value={s.distortion} onInput={(e) => set({ distortion: +(e.target as HTMLInputElement).value })} />
          <b dir="ltr">{s.distortion.toFixed(2)}</b>
        </label>
        <Seg label={t('settings.headTracking')} value={s.headTracking ? 1 : 0} options={[{ v: 1, label: t('common.on') }, { v: 0, label: t('common.off') }]} onChange={(v) => set({ headTracking: v === 1 })} />
        <p class="muted">{t('settings.headTrackingNote')}</p>
      </Card>
    </div>
  );
}
