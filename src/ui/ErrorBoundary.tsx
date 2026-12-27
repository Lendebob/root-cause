import { Component, type ReactNode } from 'react';
import { tEn } from '../i18n';
import { useSettingsIfAny } from './settings';

/** Catches a render error, so a broken case shows a way back instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  render() {
    return this.state.failed ? <Crashed /> : this.props.children;
  }
}

function Crashed() {
  // English if the settings are what broke.
  const t = useSettingsIfAny()?.t ?? tEn;
  const home = () => {
    window.location.hash = '#/';
    window.location.reload();
  };
  return (
    <main className="crashed" role="alert">
      <h1>{t('app.error.title')}</h1>
      <p>{t('app.error.body')}</p>
      <div className="crashed-actions">
        <button type="button" className="primary" onClick={() => window.location.reload()}>
          {t('app.error.reload')}
        </button>
        <button type="button" className="secondary" onClick={home}>
          {t('app.error.home')}
        </button>
      </div>
    </main>
  );
}
