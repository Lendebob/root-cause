import { useState, type CSSProperties } from 'react';
import type { Pack } from '../engine/types';
import { htmlLang } from '../i18n';
import { disciplinesOf } from '../packs/disciplines';
import { Icon } from './Icon';
import { ModelMark } from './ModelMark';
import { loadProgress, type Progress } from './progress';
import { useStoreVersion } from './store';
import { bestSubjectHref, sectionHref } from './route';
import { matches } from './ListTools';
import { useCatalog, weighSections } from './useCatalog';
import { useSettings } from './settings';
import { PageHead } from './Shell';

export const starsIn = (progress: Progress, pack: Pack) => pack.levels.reduce((n, l) => n + (progress[l.id] ?? 0), 0);

/** Stars earned out of the stars there are, as a figure and a bar. */
export function Meter({ value, max }: { value: number; max: number }) {
  const { t } = useSettings();
  return (
    <span className="meter">
      <span className="meter-figure">{t('stars.label', { n: value, total: max })}</span>
      <span className="meter-bar" aria-hidden="true">
        <span style={{ width: `${max > 0 ? Math.round((value / max) * 100) : 0}%` }} />
      </span>
    </span>
  );
}

/** How many sections a subject's tile lists before it sends you to the subject's page. */
const TILE_ROWS = 4;

/** Every subject, each with its sections: ours first, then the teachers' with the most tasks. */
export function SubjectsPage({ packs }: { packs: Pack[] }) {
  const { t } = useSettings();
  useStoreVersion();
  const progress = loadProgress();
  const catalog = useCatalog(packs);
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  const subjects = disciplinesOf(catalog.all).map((d) => {
    const all = weighSections(d.sections, catalog);
    const tasks = all.reduce((n, x) => n + x.pack.levels.length + x.tasks, 0);
    const found = searching
      ? all.filter((x) => matches(query, `${x.pack.title} ${x.cloud?.ownerName ?? ''} ${x.cloud?.about ?? x.pack.audience} ${t(`discipline.${d.id}`)}`))
      : all;
    return { d, all, tasks, found };
  });
  const shown = searching ? subjects.filter((x) => x.found.length > 0) : subjects;
  return (
    <main className="page">
      <PageHead title={t('subjects.title')} lead={t('subjects.lead')} />
      <div className="list-search wide">
        <input
          type="search"
          value={query}
          placeholder={t('list.searchSubjects')}
          aria-label={t('list.searchSubjects')}
          onChange={(e) => setQuery(e.target.value)}
        />
        {searching && (
          <span className="muted small" role="status">
            {t('list.foundSections', { n: shown.reduce((n, x) => n + x.found.length, 0) })}
          </span>
        )}
      </div>
      {shown.length === 0 && <p className="empty">{t('list.none')}</p>}
      <div className="tiles">
        {shown.map(({ d, all, tasks, found }) => {
          const rows = searching ? found : found.slice(0, TILE_ROWS);
          const hidden = all.length - rows.length;
          return (
            <section key={d.id} id={d.id} className="tile accented" style={{ '--accent': d.accent } as CSSProperties}>
              <header className="tile-head">
                <h2>
                  <a href={bestSubjectHref(d.id)}>{t(`discipline.${d.id}`)}</a>
                </h2>
                <span className="tile-count">{t('best.tile', { sections: all.length, tasks })}</span>
              </header>
              <ul className="tile-sections">
                {rows.map(({ pack: p, cloud, tasks: own }) => (
                  <li key={p.id}>
                    <a className="tile-section" href={sectionHref(p.id)}>
                      <ModelMark model={p} size={44} />
                      <span className="tile-section-text">
                        <span className="tile-section-title" lang={cloud ? htmlLang(cloud.lang) : undefined}>
                          {p.title}
                        </span>
                        <span className="tile-section-meta">
                          {cloud
                            ? `${t('model.by', { name: cloud.ownerName || t('section.teacher') })} · ${t('section.cases', { n: own })}`
                            : `${t('section.cases', { n: p.levels.length + own })} · ${p.audience}`}
                        </span>
                      </span>
                      {cloud ? (
                        <span className="tile-section-badge">
                          <Icon name="teach" size={16} />
                        </span>
                      ) : (
                        <Meter value={starsIn(progress, p)} max={p.levels.length * 3} />
                      )}
                      <Icon name="next" />
                    </a>
                  </li>
                ))}
              </ul>
              {hidden > 0 && !searching && (
                <a className="tile-all" href={bestSubjectHref(d.id)}>
                  {t('list.allSections', { n: all.length })} <Icon name="next" size={16} />
                </a>
              )}
            </section>
          );
        })}
      </div>
    </main>
  );
}
