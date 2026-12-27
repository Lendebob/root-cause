import { en } from './messages/en';
import { es } from './messages/es';
import { fr } from './messages/fr';
import { hi } from './messages/hi';
import { ru } from './messages/ru';
import { zh } from './messages/zh';

export type MsgKey = keyof typeof en;
export type Messages = Record<MsgKey, string>;
export type Params = Record<string, string | number>;
export type T = (key: MsgKey, params?: Params) => string;

export type Lang = 'en' | 'es' | 'fr' | 'ru' | 'zh' | 'hi';

/** Languages in the switcher, each named in itself. `html` is the value of the lang attribute. */
export const LANGS: { id: Lang; name: string; html: string }[] = [
  { id: 'en', name: 'English', html: 'en' },
  { id: 'es', name: 'Español', html: 'es' },
  { id: 'fr', name: 'Français', html: 'fr' },
  { id: 'ru', name: 'Русский', html: 'ru' },
  { id: 'zh', name: '中文（简体）', html: 'zh-Hans' },
  { id: 'hi', name: 'हिन्दी', html: 'hi' },
  
];

const CATALOGS: Record<Lang, Messages> = { en, ru, es, fr, zh, hi };

/** Fills {name} placeholders. Unknown placeholders are left as they are, so a typo shows up on screen. */
export function fmt(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}

export function makeT(lang: Lang): T {
  const messages = CATALOGS[lang] ?? en;
  return (key, params) => fmt(messages[key] ?? en[key], params);
}

/** English, for tests and for code that runs outside the UI. */
export const tEn: T = makeT('en');

export const isLang = (x: unknown): x is Lang => LANGS.some((l) => l.id === x);

const KEY = 'rootcause.lang';

/** The saved choice, else the first browser language we have, else English. */
export function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (isLang(saved)) return saved;
  } catch {
    // Storage can be unavailable (private mode).
  }
  const wanted = typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language]);
  for (const tag of wanted) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLang(base)) return base;
  }
  return 'en';
}

export function saveLang(lang: Lang): void {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    // The choice then lasts for the session only.
  }
}

export const htmlLang = (lang: Lang) => LANGS.find((l) => l.id === lang)?.html ?? 'en';
