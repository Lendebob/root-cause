import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { usePageHeading } from './heading';
import { Settings } from './Header';
import { Icon, Mark, type IconName } from './Icon';
import { lastCaseHref } from './lastCase';
import { useRole } from './me';
import { bestHref, homeHref, playHref, profileHref, subjectsHref, teachHref, welcomeHref, type Page } from './route';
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

/** Where the open page's item sits in the rail, for the mark that slides to it. */
type Spot = { x: number; y: number; w: number; h: number };

/** The layout box of `el` inside `root`. Offsets ignore transforms, so the items' entrance and
 *  press animations never move the mark. */
function spotIn(el: HTMLElement, root: HTMLElement): Spot {
  let x = 0;
  let y = 0;
  for (let n: HTMLElement | null = el; n && n !== root; n = n.offsetParent as HTMLElement | null) {
    x += n.offsetLeft;
    y += n.offsetTop;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

function Rail({ page, compact }: { page: Page; compact: boolean }) {
  const { t, lang } = useSettings();
  const role = useRole();
  const nav = useRef<HTMLElement>(null);
  // The last place stays when no item is open (the landing page), so the mark fades where it was.
  const [spot, setSpot] = useState<Spot | null>(null);
  const [shown, setShown] = useState(false);
  // The first placement must not slide in from the corner; later ones glide.
  const [placed, setPlaced] = useState(false);
  useLayoutEffect(() => {
    const rail = nav.current;
    if (!rail) return;
    const place = () => {
      const on = rail.querySelector<HTMLElement>('.rail-item.on');
      setShown(!!on);
      if (on) setSpot(spotIn(on, rail));
    };
    place();
    const sizes = new ResizeObserver(place);
    sizes.observe(rail);
    return () => sizes.disconnect();
  }, [page, compact, lang]);
  useLayoutEffect(() => {
    if (!spot || placed) return;
    const id = requestAnimationFrame(() => setPlaced(true));
    return () => cancelAnimationFrame(id);
  }, [spot, placed]);
  const markStyle = spot
    ? ({ '--spot-x': `${spot.x}px`, '--spot-y': `${spot.y}px`, width: spot.w, height: spot.h } as CSSProperties)
    : undefined;
  const all: { href: string; icon: IconName; label: string; on: boolean }[] = [
    { href: homeHref, icon: 'home', label: t('nav.home'), on: page === 'home' },
    { href: bestHref, icon: 'best', label: t('nav.best'), on: page === 'best' },
    { href: lastCaseHref() ?? playHref(), icon: 'try', label: t('nav.play'), on: page === 'play' || page === 'task' },
    { href: subjectsHref, icon: 'subjects', label: t('nav.subjects'), on: page === 'subjects' || page === 'section' },
    { href: teachHref, icon: 'teach', label: t('nav.teach'), on: page === 'teach' || page === 'edit' || page === 'model' },
  ];
  // A student has no teacher pages, and a teacher no case to solve: each role sees its own tabs.
  const items = all.filter((i) => (i.icon === 'teach' ? role !== 'student' : i.icon === 'try' ? role !== 'teacher' : true));
  return (
    <nav ref={nav} className={`rail${spot ? ' has-spot' : ''}${placed ? ' placed' : ''}`} aria-label={t('nav.main')}>
      <span className={`rail-spot${shown ? ' shown' : ''}`} style={markStyle} aria-hidden="true" />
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
export function PageHead({
  trail,
  title,
  lead,
  children,
  aside,
}: {
  trail?: ReactNode;
  title: string;
  lead?: ReactNode;
  children?: ReactNode;
  /** A figure beside the title, such as a section's model. */
  aside?: ReactNode;
}) {
  const h1 = useRef<HTMLHeadingElement>(null);
  usePageHeading(h1, title);
  const body = (
    <>
      {trail && <p className="trail">{trail}</p>}
      <h1 ref={h1} tabIndex={-1}>
        {title}
      </h1>
      {lead && <div className="page-lead">{lead}</div>}
      {children && <div className="page-actions">{children}</div>}
    </>
  );
  return aside ? (
    <header className="page-head has-aside">
      <div className="page-head-main">{body}</div>
      <div className="page-head-aside">{aside}</div>
    </header>
  ) : (
    <header className="page-head">{body}</header>
  );
}
