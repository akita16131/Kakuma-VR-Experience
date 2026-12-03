import { t } from '../../i18n';
import { Icon } from '../icons';
import { Card } from '../components';
import { saveSettings } from '../app-state';

export function AboutPage() {
  return (
    <div class="about" data-testid="about">
      <h2>
        <Icon name="info" /> {t('nav.about')}
      </h2>
      <Card>
        <h3>{t('about.what')}</h3>
        <p>{t('about.whatText')}</p>
      </Card>
      <Card class="note">
        <h3>
          <Icon name="warn" /> {t('about.honesty')}
        </h3>
        <ul>
          <li>{t('about.h1')}</li>
          <li>{t('about.h2')}</li>
          <li>{t('about.h3')}</li>
          <li>{t('about.h4')}</li>
          <li>{t('about.h5')}</li>
        </ul>
        <button class="big plain" onClick={() => void saveSettings({ seenIntro: true })}>
          <Icon name="check" /> {t('about.understood')}
        </button>
      </Card>
      <Card>
        <h3>{t('about.privacy')}</h3>
        <p>{t('about.privacyText')}</p>
      </Card>
      <Card>
        <h3>{t('about.licence')}</h3>
        <p>{t('about.licenceText')}</p>
      </Card>
    </div>
  );
}
