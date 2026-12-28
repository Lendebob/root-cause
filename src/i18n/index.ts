import { en } from './messages/en';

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

// English is in the main bundle; every other catalog is fetched when its language is chosen, so a
// visitor downloads one language's words, not six.
const CATALOGS: Partial<Record<Lang, Messages>> = { en };
const LOADERS: Record<Exclude<Lang, 'en'>, () => Promise<Messages>> = {
  es: () => import('./messages/es').then((m) => m.es),
  fr: () => import('./messages/fr').then((m) => m.fr),
  hi: () => import('./messages/hi').then((m) => m.hi),
  ru: () => import('./messages/ru').then((m) => m.ru),
  zh: () => import('./messages/zh').then((m) => m.zh),
};

/** Fetches a language's catalog once; `makeT` uses it from then on. */
export async function loadCatalog(lang: Lang): Promise<void> {
  if (CATALOGS[lang] || lang === 'en') return;
  CATALOGS[lang] = await LOADERS[lang]();
}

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

/** A figure with one decimal in the language's own format: 4.5 in English, 4,5 in Russian. */
export function oneDecimal(lang: Lang, x: number): string {
  return new Intl.NumberFormat(LANGS.find((l) => l.id === lang)?.html ?? 'en', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);
}
