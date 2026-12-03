import { useEffect, useState } from 'preact/hooks';
import { t, LANGS, loadLocale, englishStrings, type LocaleFile } from '../../i18n';
import { Icon } from '../icons';
import { Card } from '../components';

export function TranslationsPage() {
  const [files, setFiles] = useState<LocaleFile[] | null>(null);
  useEffect(() => {
    void Promise.all(LANGS.map((l) => loadLocale(l.code))).then(setFiles);
  }, []);
  const total = Object.keys(englishStrings()).length;
  return (
    <div class="translations" data-testid="translations">
      <h2>
        <Icon name="globe" /> {t('nav.translations')}
      </h2>
      <p>{t('tr.intro')}</p>
      {!files ? (
        <p class="muted">{t('common.loading')}</p>
      ) : (
        <Card>
          <table class="tr-table">
            <thead>
              <tr>
                <th>{t('tr.language')}</th>
                <th>{t('tr.translated')}</th>
                <th>{t('tr.reviewed')}</th>
                <th>{t('tr.status')}</th>
                <th>{t('tr.by')}</th>
              </tr>
            </thead>
            <tbody>
              {files.map((f) => {
                const m = f._meta;
                const n = Object.keys(f.strings).filter((k) => k in englishStrings()).length;
                const rev = m.lang === 'en' ? n : m.reviewed_keys.length;
                return (
                  <tr data-testid={'tr-' + m.lang}>
                    <td>
                      <b>{m.name}</b> <small>({m.lang}{m.dir === 'rtl' ? ', RTL' : ''})</small>
                    </td>
                    <td dir="ltr">
                      {n}/{total}
                    </td>
                    <td dir="ltr">{rev}</td>
                    <td>{m.needs_review ? <span class="badge warn">{t('tr.needsReview')}</span> : <span class="badge ok">{t('tr.ok')}</span>}</td>
                    <td>
                      <small>{m.translator}</small>
                      {m.notes && (
                        <>
                          <br />
                          <small>{m.notes}</small>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      <Card>
        <h3>{t('tr.howTo')}</h3>
        <p>{t('tr.howToText')}</p>
      </Card>
    </div>
  );
}
