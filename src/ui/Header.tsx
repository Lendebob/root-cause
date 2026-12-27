import { isLang, LANGS } from '../i18n';
import { THEMES, useSettings, type Theme } from './settings';

/** Language and theme, on every page. */
export function Settings() {
  const { t, lang, setLang, theme, setTheme } = useSettings();
  return (
    <div className="settings">
      <label className="field">
        <span className="field-label">{t('settings.language')}</span>
        <select value={lang} onChange={(e) => isLang(e.target.value) && setLang(e.target.value)}>
          {LANGS.map((l) => (
            <option key={l.id} value={l.id} lang={l.html}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field-label">{t('settings.theme')}</span>
        <select value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
          {THEMES.map((x) => (
            <option key={x} value={x}>
              {t(`theme.${x}`)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
