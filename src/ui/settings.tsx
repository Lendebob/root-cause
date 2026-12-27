import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { htmlLang, initialLang, makeT, saveLang, type Lang, type T } from '../i18n';

/** light and dark follow the notebook look; contrast is high contrast with large text, for low vision. */
export type Theme = 'light' | 'dark' | 'contrast';
export const THEMES: Theme[] = ['light', 'dark', 'contrast'];

const THEME_KEY = 'rootcause.theme';

/** The saved choice, else what the system asks for. index.html applies the same rule before the first paint. */
export function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (THEMES.includes(saved as Theme)) return saved as Theme;
  } catch {
    // Storage can be unavailable (private mode).
  }
  if (typeof matchMedia !== 'undefined') {
    if (matchMedia('(prefers-contrast: more)').matches) return 'contrast';
    if (matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
  }
  return 'light';
}

interface Settings {
  lang: Lang;
  t: T;
  theme: Theme;
  setLang: (lang: Lang) => void;
  setTheme: (theme: Theme) => void;
}

const SettingsContext = createContext<Settings | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const [theme, setThemeState] = useState<Theme>(initialTheme);

  useEffect(() => {
    document.documentElement.lang = htmlLang(lang);
  }, [lang]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const value = useMemo<Settings>(
    () => ({
      lang,
      theme,
      t: makeT(lang),
      setLang: (l) => {
        saveLang(l);
        setLangState(l);
      },
      setTheme: (x) => {
        try {
          localStorage.setItem(THEME_KEY, x);
        } catch {
          // The choice then lasts for the session only.
        }
        setThemeState(x);
      },
    }),
    [lang, theme],
  );
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

/** The settings, or null outside the provider: for the error screen, which must never fail itself. */
export function useSettingsIfAny(): Settings | null {
  return useContext(SettingsContext);
}

export function useSettings(): Settings {
  const s = useContext(SettingsContext);
  if (!s) throw new Error('SettingsProvider is missing');
  return s;
}
