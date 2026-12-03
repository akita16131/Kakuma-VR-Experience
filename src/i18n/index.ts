/**
 * Translation. Every user-visible string is a key in src/i18n/locales/*.json. English is bundled;
 * the other languages are separate chunks loaded on demand (low data). Machine-drafted files are
 * marked needs_review and listed on the Translation status page.
 */
import en from './locales/en.json';

export type LangCode = 'en' | 'sw' | 'fr' | 'ar' | 'tuv';

export interface LocaleMeta {
  lang: LangCode;
  name: string; // endonym
  dir: 'ltr' | 'rtl';
  needs_review: boolean;
  translator: string;
  /** keys a human has checked */
  reviewed_keys: string[];
  notes?: string;
}

export interface LocaleFile {
  _meta: LocaleMeta;
  strings: Record<string, string>;
}

export const LANGS: { code: LangCode; name: string; dir: 'ltr' | 'rtl' }[] = [
  { code: 'en', name: 'English', dir: 'ltr' },
  { code: 'sw', name: 'Kiswahili', dir: 'ltr' },
  { code: 'fr', name: 'Français', dir: 'ltr' },
  { code: 'ar', name: 'العربية', dir: 'rtl' },
  { code: 'tuv', name: 'Ŋaturkana', dir: 'ltr' },
];

const loaders: Record<Exclude<LangCode, 'en'>, () => Promise<{ default: unknown }>> = {
  sw: () => import('./locales/sw.json'),
  fr: () => import('./locales/fr.json'),
  ar: () => import('./locales/ar.json'),
  tuv: () => import('./locales/tuv.json'),
};

const EN = en as unknown as LocaleFile;
let current: LocaleFile = EN;
const listeners = new Set<() => void>();

export function lang(): LangCode {
  return current._meta.lang;
}
export function dir(): 'ltr' | 'rtl' {
  return current._meta.dir;
}
export function meta(): LocaleMeta {
  return current._meta;
}
export function englishStrings() {
  return EN.strings;
}

export async function loadLocale(code: LangCode): Promise<LocaleFile> {
  if (code === 'en') return EN;
  return (await loaders[code]()).default as LocaleFile;
}

export async function setLang(code: LangCode) {
  current = await loadLocale(code);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = code === 'tuv' ? 'tuv' : code;
    document.documentElement.dir = current._meta.dir;
  }
  listeners.forEach((l) => l());
}

export function onLangChange(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Translate a key, with {name} placeholders. Falls back to English, then to the key itself. */
export function t(key: string, vars?: Record<string, string | number>): string {
  let s = current.strings[key] ?? EN.strings[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Locale-aware number formatting (Arabic keeps Western digits for gauges: clearer on workshop screens). */
export function fmt(v: number, digits = 1): string {
  if (!Number.isFinite(v)) return '–';
  return v.toFixed(digits);
}
