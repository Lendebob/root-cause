import type { ReactNode } from 'react';
import { Settings } from './Header';
import { Icon, Mark, type IconName } from './Icon';
import { homeHref, playHref, profileHref, subjectsHref, teachHref, welcomeHref, type Page } from './route';
import { useSettings } from './settings';

/**
 * Every page sits beside one navigation rail, the dark cover of the notebook. Content pages show
 * it with labels; the game folds it to icons to leave the board its width. On phones it becomes a
 * bar along the top.
 */
export function Shell({ page, children }: { page: Page; children: ReactNode }) {
  const compact = page === 'play' || page === 'task';
  return (
    <div className={`shell${compact ? ' compact' : ''}`}>
      <Rail page={page} compact={compact} />
      <div className="shell-main">{children}</div>
    </div>
  );
}

function Rail({ page, compact }: { page: Page; compact: boolean }) {
  const { t } = useSettings();
  const items: { href: string; icon: IconName; label: string; on: boolean }[] = [
    { href: homeHref, icon: 'home', label: t('nav.home'), on: page === 'home' },
    { href: playHref(), icon: 'try', label: t('nav.play'), on: page === 'play' },
    { href: subjectsHref, icon: 'subjects', label: t('nav.subjects'), on: page === 'subjects' || page === 'section' || page === 'task' },
    { href: teachHref, icon: 'teach', label: t('nav.teach'), on: page === 'teach' || page === 'edit' || page === 'model' },
  ];
  return (
    <nav className="rail" aria-label={t('nav.main')}>
      <a className={`rail-brand${page === 'welcome' ? ' on' : ''}`} href={welcomeHref} aria-label={t('app.about')} aria-current={page === 'welcome' ? 'page' : undefined} title={compact ? 'Root Cause' : undefined}>
        <Mark />
        <span className="rail-word">Root Cause</span>
      </a>
      <ul className="rail-items">
        {items.map((i) => (
          <li key={i.href}>
            <a className={`rail-item${i.on ? ' on' : ''}`} href={i.href} aria-current={i.on ? 'page' : undefined} title={compact ? i.label : undefined}>
              <Icon name={i.icon} />
              <span className="rail-label">{i.label}</span>
            </a>
          </li>
        ))}
      </ul>
      <div className="rail-foot">
        <a className={`rail-item${page === 'profile' ? ' on' : ''}`} href={profileHref} aria-current={page === 'profile' ? 'page' : undefined} title={compact ? t('nav.profile') : undefined}>
          <Icon name="user" />
          <span className="rail-label">{t('nav.profile')}</span>
        </a>
        <button type="button" className="rail-item" popoverTarget="settings-pop" title={compact ? t('nav.settings') : undefined}>
          <Icon name="settings" />
          <span className="rail-label">{t('nav.settings')}</span>
        </button>
        <div id="settings-pop" className="settings-pop" popover="auto">
          <Settings />
        </div>
      </div>
    </nav>
  );
}

/** The title row of a content page: where it sits, its name, and what to do next. */
export function PageHead({ trail, title, lead, children }: { trail?: ReactNode; title: string; lead?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      {trail && <p className="trail">{trail}</p>}
      <h1>{title}</h1>
      {lead && <div className="page-lead">{lead}</div>}
      {children && <div className="page-actions">{children}</div>}
    </header>
  );
}
