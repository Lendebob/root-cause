import { useMemo, useState, type CSSProperties } from 'react';
import { cleanMaterials, onGraph } from '../community/task';
import type { Pack, Source } from '../engine/types';
import { htmlLang } from '../i18n';
import { disciplinesOf, isDiscipline } from '../packs/disciplines';
import { CaseGraph } from './CaseGraph';
import type { GraphTask } from './graphLayout';
import { Icon } from './Icon';
import { MaterialList, materialsOf } from './Materials';
import { loadJournal } from './journal';
import { bestOf, resumeOf, startedFrom, TIERS, type Ranked } from './picks';
import { loadProgress } from './progress';
import { Stars } from './ResultsPanel';
import { playHref, sectionHref, taskHref, welcomeHref } from './route';
import { Rating } from './SectionPage';
import { useSettings } from './settings';
import { PageHead } from './Shell';
import { useCatalog } from './useCatalog';
import { accentOf } from './useSection';

type Filter = 'all' | string;

/** BEST: the best-rated tasks, every task of every subject, the map of how they connect, and the materials behind them. */
export function BestPage({ packs }: { packs: Pack[] }) {
  const { t } = useSettings();
  const progress = useMemo(loadProgress, []);
  const { all, sections, teacherTasks, ratings, entries } = useCatalog(packs);
  const [filter, setFilter] = useState<Filter>('all');
  const best = useMemo(() => bestOf(entries), [entries]);
  const resume = useMemo(() => resumeOf(packs, progress, startedFrom(loadJournal(), progress, 1)), [packs, progress]);

  const subjects = disciplinesOf(all);
  const rated: GraphTask[] = useMemo(
    () => [...teacherTasks.values()].flat().filter(onGraph).map((x) => ({ id: x.id, packId: x.packId, title: x.title, keyPath: x.keyPath })),
    [teacherTasks],
  );

  const cases = packs.reduce((n, p) => n + p.levels.length, 0);
  const teacherCount = [...teacherTasks.values()].reduce((n, xs) => n + xs.length, 0);
  const stars = Object.values(progress).reduce((n, s) => n + s, 0);
  const shown = subjects.filter((d) => filter === 'all' || d.id === filter);

  return (
    <main className="page home">
      <PageHead title={t('nav.best')} lead={t('best.lead')}>
        <a className="primary" href={resume.href}>
          {resume.begun ? t('home.continue', { title: resume.title }) : t('home.start')}
        </a>
        <a className="secondary" href={welcomeHref}>
          {t('home.about')}
        </a>
      </PageHead>

      <dl className="home-stats">
        <div>
          <dd>{subjects.length}</dd>
          <dt>{t('land.stat.subjects')}</dt>
        </div>
        <div>
          <dd>{cases}</dd>
          <dt>{t('home.stat.ours')}</dt>
        </div>
        <div>
          <dd>{teacherCount}</dd>
          <dt>{t('home.stat.teachers')}</dt>
        </div>
        <div>
          <dd>{stars}</dd>
          <dt>{t('home.stat.stars')}</dt>
        </div>
      </dl>

      <BestOfTheBest ranked={best} />

      <section className="home-band" aria-labelledby="home-map">
        <h2 id="home-map">{t('home.map')}</h2>
        <p className="band-lead">{t('home.mapLead')}</p>
        <CaseGraph packs={all} tasks={rated} />
      </section>

      <section className="home-band" aria-labelledby="home-all">
        <div className="home-band-head">
          <h2 id="home-all">{t('home.all')}</h2>
          <div className="filter-chips" role="group" aria-label={t('home.filter')}>
            {[{ id: 'all', name: t('home.filterAll') }, ...subjects.map((d) => ({ id: d.id, name: t(`discipline.${d.id}`) }))].map((c) => (
              <button key={c.id} type="button" className={`chip-toggle${filter === c.id ? ' on' : ''}`} aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>
                {c.name}
              </button>
            ))}
          </div>
        </div>
        {shown.map((d) => (
          <section key={d.id} className="subject-block accented" style={{ '--accent': accentOf(packs, d.id) ?? '#19699c' } as CSSProperties}>
            <h3 className="subject-name">{t(`discipline.${d.id}`)}</h3>
            {d.sections.map((p) => {
              const own = teacherTasks.get(p.id) ?? [];
              const cloud = sections.find((s) => s.id === p.id);
              if (cloud && own.length === 0) return null;
              return (
                <div key={p.id} className="section-block">
                  <h4>
                    <a href={sectionHref(p.id)}>{p.title}</a>
                    <span className="muted"> · {cloud ? t('model.by', { name: cloud.ownerName || t('section.teacher') }) : t('home.ours')}</span>
                  </h4>
                  <ol className="task-list compact">
                    {p.levels.map((l, i) => (
                      <li key={l.id}>
                        <a className="task-row" href={playHref(p.id, i + 1)}>
                          <span className="task-num">{i + 1}</span>
                          <span className="task-main">
                            <span className="task-title">{l.title}</span>
                          </span>
                          {ratings[l.id] && <Rating task={ratings[l.id]} />}
                          <Stars n={progress[l.id] ?? 0} />
                          <Icon name="next" />
                        </a>
                      </li>
                    ))}
                    {own.map((x) => (
                      <li key={x.id}>
                        <a className="task-row" href={taskHref(x.id)}>
                          <span className="task-num teacher" aria-hidden="true">
                            <Icon name="teach" size={18} />
                          </span>
                          <span className="task-main" lang={htmlLang(x.lang)}>
                            <span className="task-title">{x.title}</span>
                            <span className="task-sub">{x.ownerName || t('section.teacher')}</span>
                          </span>
                          <Rating task={x} />
                          <Stars n={progress[`c-${x.id}`] ?? 0} />
                          <Icon name="next" />
                        </a>
                      </li>
                    ))}
                  </ol>
                </div>
              );
            })}
          </section>
        ))}
      </section>

      <section className="home-band" aria-labelledby="home-materials">
        <h2 id="home-materials">{t('mat.allTitle')}</h2>
        <p className="band-lead">{t('mat.allLead')}</p>
        <div className="materials-grid">
          {shown.map((d) => {
            const items = materialsOf(
              d.sections.flatMap((p) => (teacherTasks.get(p.id) ?? []).flatMap((x) => cleanMaterials(x.materials).map(toSource))),
              d.sections.flatMap((p) => p.sources),
            );
            if (items.length === 0) return null;
            return (
              <section key={d.id} className="materials-card accented" style={{ '--accent': accentOf(packs, d.id) ?? '#19699c' } as CSSProperties}>
                <h3>
                  <Icon name="book" size={18} /> {t(`discipline.${d.id}`)}
                </h3>
                <MaterialList items={items} ugc={d.sections.some((p) => (teacherTasks.get(p.id) ?? []).length > 0)} />
              </section>
            );
          })}
        </div>
      </section>
    </main>
  );
}

/** The ten best-rated tasks, in tiers like a tier list: S at the top. */
function BestOfTheBest({ ranked }: { ranked: Ranked[] }) {
  const { t } = useSettings();
  return (
    <section className="home-band" aria-labelledby="best-tiers">
      <h2 id="best-tiers">{t('best.tiers')}</h2>
      <p className="band-lead">{t('best.tiersLead')}</p>
      {ranked.length === 0 ? (
        <p className="tier-empty">{t('best.empty')}</p>
      ) : (
        <div className="tier-list">
          {TIERS.map((tier) => {
            const xs = ranked.filter((r) => r.tier === tier);
            if (xs.length === 0) return null;
            return (
              <div key={tier} className={`tier tier-${tier.toLowerCase()}`}>
                <h3 className="tier-mark">
                  <span aria-hidden="true">{tier}</span>
                  <span className="sr-only">{t('best.tier', { tier })}</span>
                </h3>
                <ol className="tier-items" start={xs[0].rank}>
                  {xs.map((x) => (
                    <li key={x.key}>
                      <a className="tier-card accented" style={{ '--accent': x.accent } as CSSProperties} href={x.href}>
                        <span className="tier-rank" aria-hidden="true">
                          {x.rank}
                        </span>
                        <span className="tier-main">
                          <span className="tier-title" lang={x.lang ? htmlLang(x.lang) : undefined}>
                            {x.title}
                          </span>
                          <span className="tier-sub">
                            {isDiscipline(x.discipline) ? t(`discipline.${x.discipline}`) : x.subject} · {x.sectionTitle}
                          </span>
                        </span>
                        <Rating task={x} />
                      </a>
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

const toSource = (m: { title: string; url: string }): Source => (m.url ? { title: m.title, url: m.url } : { title: m.title });
