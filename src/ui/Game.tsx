import { useEffect, useState, type CSSProperties } from 'react';
import type { Pack } from '../engine/types';
import { EdgeMarkers } from './CausalEdge';
import { Icon } from './Icon';
import { saveLastCase } from './lastCase';
import { LevelView } from './LevelView';
import { CaseRate } from './Rate';
import { awardStars, loadProgress, type Progress } from './progress';
import { Stars } from './ResultsPanel';
import { playHref, sectionHref } from './route';
import { useSettings } from './settings';

export function Game({ packs, packId, caseNumber }: { packs: Pack[]; packId?: string; caseNumber?: number }) {
  const { t, theme } = useSettings();
  const pack = packs.find((p) => p.id === packId) ?? packs[0];
  const [levelIndex, setLevelIndex] = useState(() =>
    Math.min(Math.max((caseNumber ?? 1) - 1, 0), pack.levels.length - 1),
  );
  // The address follows the open case, so a reload or a shared link lands on it. replaceState
  // fires no hashchange, so the game is not remounted.
  const open = (i: number) => {
    setLevelIndex(i);
    window.history.replaceState(null, '', playHref(pack.id, i + 1));
  };
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const level = pack.levels[levelIndex] ?? pack.levels[0];
  useEffect(() => saveLastCase(playHref(pack.id, levelIndex + 1)), [pack.id, levelIndex]);
  // An address with a section or case that does not exist opens the nearest one: the address
  // then says which, so a shared link is not misread.
  useEffect(() => {
    if (packId !== undefined && (packId !== pack.id || caseNumber !== levelIndex + 1)) {
      window.history.replaceState(null, '', playHref(pack.id, levelIndex + 1));
    }
    // Only the address the page opened with.
  }, []);

  const award = (levelId: string, stars: number) => setProgress(awardStars(levelId, stars));

  return (
    <div className="app accented" style={{ '--accent': pack.accent ?? '#2453c0' } as CSSProperties}>
      <EdgeMarkers scale={theme === 'contrast' ? 1.4 : 1} />
      <header className="topbar game-bar">
        <a className="back-link" href={sectionHref(pack.id)} title={t('nav.sectionPage')}>
          <Icon name="back" size={18} /> {pack.title}
        </a>

        <nav className="cases" aria-label={t('nav.cases')}>
          {pack.levels.map((l, i) => (
            <button
              key={l.id}
              type="button"
              className={`case${i === levelIndex ? ' active' : ''}`}
              title={l.title}
              aria-current={i === levelIndex ? 'step' : undefined}
              onClick={() => open(i)}
            >
              <span className="sr-only">{t('nav.case', { n: i + 1 })}</span>
              <span className="case-num" aria-hidden="true">
                {i + 1}
              </span>
              <span className="case-name">{l.title}</span>
              <Stars n={progress[l.id] ?? 0} />
            </button>
          ))}
        </nav>

      </header>

      <LevelView
        key={`${pack.id}/${level.id}`}
        pack={pack}
        level={level}
        caseNumber={levelIndex + 1}
        stars={progress[level.id] ?? 0}
        guided={levelIndex === 0}
        onAward={(stars) => award(level.id, stars)}
        onNext={levelIndex < pack.levels.length - 1 ? () => open(levelIndex + 1) : undefined}
        rate={<CaseRate caseId={level.id} />}
      />
    </div>
  );
}
