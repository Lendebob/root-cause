import { useState, type CSSProperties } from 'react';
import { findPack, packs } from './packs';
import { EdgeMarkers } from './ui/CausalEdge';
import { LevelView } from './ui/LevelView';
import { loadProgress, saveProgress, type Progress } from './ui/progress';
import { Stars } from './ui/ResultsPanel';

export default function App() {
  const [packId, setPackId] = useState(packs[0].id);
  const [levelIndex, setLevelIndex] = useState(0);
  const [progress, setProgress] = useState<Progress>(loadProgress);

  const pack = findPack(packId) ?? packs[0];
  const level = pack.levels[levelIndex] ?? pack.levels[0];

  const award = (levelId: string, stars: number) =>
    setProgress((p) => {
      if ((p[levelId] ?? 0) >= stars) return p;
      const next = { ...p, [levelId]: stars };
      saveProgress(next);
      return next;
    });

  return (
    <div className="app" style={{ '--accent': pack.accent ?? '#2f6f8f' } as CSSProperties}>
      <EdgeMarkers />
      <header className="topbar">
        <div className="brand">
          <span className="wordmark">Root Cause</span>
          <span className="tagline">Right answers aren't enough. Find the reason.</span>
        </div>

        <nav className="cases" aria-label="Cases">
          {pack.levels.map((l, i) => (
            <button
              key={l.id}
              type="button"
              className={`case${i === levelIndex ? ' active' : ''}`}
              aria-current={i === levelIndex ? 'step' : undefined}
              onClick={() => setLevelIndex(i)}
            >
              <span className="case-num">Case {i + 1}</span>
              <span className="case-name">{l.title}</span>
              <Stars n={progress[l.id] ?? 0} />
            </button>
          ))}
        </nav>

        <label className="pack-select">
          <span className="muted small">Subject</span>
          <select
            value={pack.id}
            onChange={(e) => {
              setPackId(e.target.value);
              setLevelIndex(0);
            }}
          >
            {packs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} · {p.subject}
              </option>
            ))}
          </select>
        </label>
      </header>

      <LevelView
        key={`${pack.id}/${level.id}`}
        pack={pack}
        level={level}
        caseNumber={levelIndex + 1}
        stars={progress[level.id] ?? 0}
        onAward={(stars) => award(level.id, stars)}
        onNext={levelIndex < pack.levels.length - 1 ? () => setLevelIndex(levelIndex + 1) : undefined}
      />
    </div>
  );
}
