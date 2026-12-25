/**
 * Screen language. The English text itself is the key: t('Settings') shows the
 * Korean when the screen is in Korean and a translation exists, and the English
 * otherwise, so a missing translation never breaks a screen.
 *
 * ponytail: one flat dictionary per language, no plurals or library. To add a
 * language, add a file in ./locales and a line in DICTS and UI_LANGS.
 */
import { ko } from './locales/ko';

export type UiLang = 'en' | 'ko';

export const UI_LANGS: [UiLang, string][] = [
  ['en', 'English'],
  ['ko', '한국어'],
];

const DICTS: Record<UiLang, Record<string, string>> = { en: {}, ko };
const KEY = 'ultron.uiLang';

function readLang(): UiLang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'en' || saved === 'ko') return saved;
  } catch {
    /* no storage: follow the browser */
  }
  const nav = typeof navigator !== 'undefined' ? navigator.language || '' : '';
  return /^ko\b/i.test(nav) ? 'ko' : 'en';
}

let current: UiLang = readLang();

/** The screen language now: the one picked in Settings, or the browser's when none was picked. */
export const uiLang = (): UiLang => current;

/** Pick the screen language. Screens read it when they draw, so the page reloads once. */
export function setUiLang(lang: UiLang, reload = true): void {
  current = lang;
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* kept for this visit only */
  }
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  if (reload && typeof location !== 'undefined') location.reload();
}

/** The text in the screen language. {name} in it is filled from vars. */
export function t(en: string, vars?: Record<string, string | number>): string {
  const text = DICTS[current][en] ?? en;
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}

if (typeof document !== 'undefined') document.documentElement.lang = current;
