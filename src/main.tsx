import { render } from 'preact';
import './ui/styles.css';
import { App } from './ui/app';
import { app, connect, DEFAULT_SETTINGS, refreshLearners, type Settings } from './ui/app-state';
import { setLang } from './i18n';
import { db } from './store/db';
import { setWeldingStandards } from './exercises/welding';
import type { WeldingStandards } from './domain/welding/standards';
import { WebSocketSource } from './input/sources';
import './exercises/all';
import { loadAccount } from './sync/account';

async function boot() {
  let settings: Settings = DEFAULT_SETTINGS;
  try {
    settings = { ...DEFAULT_SETTINGS, ...(await db.setting<Partial<Settings>>('settings', {})) };
    const std = await db.standards('welding');
    if (std) setWeldingStandards(std as WeldingStandards);
    app.set({ settings, hasActive: !!(await db.active()) });
    await refreshLearners();
  } catch (e) {
    console.warn('storage unavailable', e);
  }
  document.documentElement.dataset.theme = settings.theme;
  await setLang(settings.lang);
  render(<App />, document.getElementById('app')!);
  // online class (optional): restore the sign-in and sync in the background when online
  void loadAccount().catch((e) => console.warn('account', e));
  // served by the core: talk to it over its Wi-Fi; otherwise start with the emulator (demo)
  void connect(WebSocketSource.servedByCore() ? 'websocket' : 'emulator');
  // offline PWA: secure contexts only (https, or a production build on localhost); never on the core's plain-http page
  if (__BUILD_TARGET__ === 'web' && 'serviceWorker' in navigator && isSecureContext && (location.protocol === 'https:' || import.meta.env.PROD)) {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('sw', e));
  }
}
void boot();
