import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { caseTotals, cloudEnabled, listPublic, listSections, type Totals } from '../community/cloud';
import { sectionPack, type CloudSection } from '../community/section';
import { cleanMaterials, onGraph, type CommunityTask } from '../community/task';
import type { Pack, Source } from '../engine/types';
import { htmlLang } from '../i18n';
import { disciplinesOf } from '../packs/disciplines';
import { CaseGraph } from './CaseGraph';
import type { GraphTask } from './graphLayout';
import { Icon } from './Icon';
import { MaterialList, materialsOf } from './Materials';
import { loadProgress } from './progress';
import { Stars } from './ResultsPanel';
import { playHref, sectionHref, taskHref, welcomeHref } from './route';
import { playable, Rating } from './SectionPage';
import { useSettings } from './settings';
import { PageHead } from './Shell';
import { accentOf } from './useSection';

interface Community {
  sections: CloudSection[];
  tasks: CommunityTask[];
}

/** Teachers' public sections and tasks; empty while loading or without Firebase. */
function useCommunity(): Community {
  const [data, setData] = useState<Community>({ sections: [], tasks: [] });
  useEffect(() => {
    if (!cloudEnabled) return;
    let live = true;
    Promise.all([listSections().catch(() => []), listPublic().catch(() => [])]).then(
      ([sections, tasks]) => live && setData({ sections, tasks }),
    );
    return () => {
      live = false;
    };
  }, []);
  return data;
}

function useCaseRatings(packs: Pack[]): Record<string, Totals> {
  const [ratings, setRatings] = useState<Record<string, Totals>>({});
  useEffect(() => {
    if (!cloudEnabled) return;
    let live = true;
    caseTotals(packs.flatMap((p) => p.levels.map((l) => l.id)))
      .then((x) => live && setRatings(x))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [packs]);
  return ratings;
}

type Filter = 'all' | string;

/** Home: every task of every subject, the map of how they connect, and the materials behind them. */
export function HomePage({ packs }: { packs: Pack[] }) {
  const { t } = useSettings();
  const progress = useMemo(loadProgress, []);
  const { sections, tasks } = useCommunity();
  const ratings = useCaseRatings(packs);
  const [filter, setFilter] = useState<Filter>('all');

  // Teachers' sections become packs, so their tasks are checked and listed like any other.
  const sectionPacks = useMemo(() => sections.map((s) => sectionPack(s, accentOf(packs, s.discipline))), [sections, packs]);
  const all = useMemo(() => [...packs, ...sectionPacks], [packs, sectionPacks]);
  const subjects = disciplinesOf(all);
  const teacherTasks = useMemo(() => new Map(all.map((p) => [p.id, playable(p, tasks)])), [all, tasks]);
  const rated: GraphTask[] = useMemo(
    () => [...teacherTasks.values()].flat().filter(onGraph).map((x) => ({ id: x.id, packId: x.packId, title: x.title, keyPath: x.keyPath })),
    [teacherTasks],
  );

  const cases = packs.reduce((n, p) => n + p.levels.length, 0);
  const teacherCount = [...teacherTasks.values()].reduce((n, xs) => n + xs.length, 0);
  const stars = Object.values(progress).reduce((n, s) => n + s, 0);
  const next = nextCase(packs, progress);
  const shown = subjects.filter((d) => filter === 'all' || d.id === filter);

  return (
    <main className="page home">
      <PageHead title={t('home.title')} lead={t('home.lead')}>
        <a className="primary" href={next ? playHref(next.pack.id, next.n) : playHref()}>
          {next && stars > 0 ? t('home.continue', { title: next.title }) : t('home.start')}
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

const toSource = (m: { title: string; url: string }): Source => (m.url ? { title: m.title, url: m.url } : { title: m.title });

/** The first of our cases not solved yet, in the order of the subjects. */
function nextCase(packs: Pack[], progress: Record<string, number>) {
  for (const pack of packs) {
    const i = pack.levels.findIndex((l) => !(progress[l.id] > 0));
    if (i >= 0) return { pack, n: i + 1, title: pack.levels[i].title };
  }
  return null;
}
