import { useMemo, type CSSProperties } from 'react';
import { cleanMaterials, GRAPH_ON_SUBJECT, GRAPH_PER_SECTION, GRAPH_PER_SUBJECT, onGraph, ratingScore } from '../community/task';
import type { Pack, Source } from '../engine/types';
import { htmlLang } from '../i18n';
import { disciplinesOf, isDiscipline } from '../packs/disciplines';
import { CaseGraph } from './CaseGraph';
import type { GraphTask } from './graphLayout';
import { Icon } from './Icon';
import { ModelMark } from './ModelMark';
import { MaterialList, materialsOf } from './Materials';
import { loadJournal } from './journal';
import { bestOf, resumeOf, startedFrom, TIERS, type Entry, type Ranked } from './picks';
import { loadProgress, type Progress } from './progress';
import { useStoreVersion } from './store';
import { Stars } from './ResultsPanel';
import { bestHref, bestSubjectHref, sectionHref, teachHref, welcomeHref } from './route';
import { useRole } from './me';
import { Rating } from './SectionPage';
import { useSettings } from './settings';
import { PageHead } from './Shell';
import { Meter, starsIn } from './SubjectsPage';
import { useCatalog, weighSections, type Catalog } from './useCatalog';
import { ListMore, ListSearch, useListView } from './ListTools';
import { accentOf } from './useSection';

/**
 * BEST: the best-rated tasks, a card for each subject and the map of how the cases connect. With a
 * subject, that subject's own page: its best tasks, every case and teacher task, its map and materials.
 */
export function BestPage({ packs, subject }: { packs: Pack[]; subject?: string }) {
  const { t } = useSettings();
  const role = useRole();
  const version = useStoreVersion();
  const progress = useMemo(loadProgress, [version]);
  const catalog = useCatalog(packs);
  const { all, teacherTasks, entries } = catalog;
  const subjects = disciplinesOf(all);
  const one = subjects.find((d) => d.id === subject);
  const best = useMemo(() => bestOf(one ? entries.filter((e) => e.discipline === one.id) : entries), [entries, one]);
  const rated: GraphTask[] = useMemo(() => {
    // Each section's list is already the best rated first; then a subject keeps its best few.
    const subjectOf = new Map(all.map((p) => [p.id, p.discipline]));
    const cap = one ? GRAPH_ON_SUBJECT : GRAPH_PER_SUBJECT;
    const taken = new Map<string, number>();
    return [...teacherTasks.values()]
      .flatMap((list) => list.filter(onGraph).slice(0, GRAPH_PER_SECTION))
      .filter((x) => !one || one.sections.some((p) => p.id === x.packId))
      .sort((a, b) => ratingScore(b) - ratingScore(a) || b.updatedAt - a.updatedAt)
      .filter((x) => {
        const d = subjectOf.get(x.packId) ?? '';
        const n = taken.get(d) ?? 0;
        taken.set(d, n + 1);
        return n < cap;
      })
      .map((x) => ({ id: x.id, packId: x.packId, title: x.title, keyPath: x.keyPath }));
  }, [teacherTasks, one, all],
  );
  // Continue within the subject on its page: its last started case, or its next one.
  const resume = useMemo(() => {
    const own = one ? packs.filter((p) => p.discipline === one.id) : packs;
    const ids = new Set(own.flatMap((p) => p.levels.map((l) => l.id)));
    const mine = Object.fromEntries(Object.entries(progress).filter(([k]) => ids.has(k)));
    const started = startedFrom(loadJournal(), mine, 20).filter((s) => own.some((p) => p.id === s.section));
    return resumeOf(own, mine, started);
  }, [packs, one, progress]);

  // A teacher on a subject's page goes on to write for it; a learner, to the next case in it.
  const head =
    role === 'teacher' ? (
      <a className="primary" href={teachHref}>
        <Icon name="plus" size={18} /> {t('section.write')}
      </a>
    ) : (
      <a className="primary" href={resume.href}>
        {resume.begun ? t('home.continue', { title: resume.title }) : t('home.start')}
      </a>
    );
  const map = (
    <section className="home-band" aria-labelledby="home-map">
      <h2 id="home-map">{t('home.map')}</h2>
      <p className="band-lead">{t('home.mapLead')}</p>
      <CaseGraph key={one?.id ?? 'all'} packs={one ? one.sections : all} tasks={rated} expandable={!one} />
    </section>
  );

  if (one) {
    const tasks = one.sections.reduce((n, p) => n + (teacherTasks.get(p.id) ?? []).length, 0);
    const max = one.sections.reduce((n, p) => n + p.levels.length * 3, 0);
    return (
      <main className="page home accented" style={{ '--accent': accentOf(packs, one.id) ?? '#2453c0' } as CSSProperties}>
        <PageHead trail={<a href={bestHref}>{t('nav.best')}</a>} title={t(`discipline.${one.id}`)} lead={t('best.subjectLead')}>
          {head}
        </PageHead>
        <dl className="home-stats">
          <Stat value={one.sections.length} label={t('best.stat.sections')} />
          <Stat value={one.sections.reduce((n, p) => n + p.levels.length, 0)} label={t('best.stat.cases')} />
          <Stat value={tasks} label={t('home.stat.teachers')} />
          <Stat value={`${one.sections.reduce((n, p) => n + starsIn(progress, p), 0)} / ${max}`} label={t('home.stat.stars')} />
        </dl>
        <BestOfTheBest ranked={best} />
        <section className="home-band" aria-labelledby="best-sections">
          <h2 id="best-sections">{t('best.sections')}</h2>
          <p className="band-lead">{t('best.sectionsLead')}</p>
          <SubjectSections sections={one.sections} catalog={catalog} progress={progress} />
        </section>
        <section className="home-band" aria-labelledby="best-all">
          <h2 id="best-all">{t('best.allTasks')}</h2>
          <SubjectTaskList entries={entries.filter((e) => e.discipline === one.id)} progress={progress} />
        </section>
        {map}
        <SubjectMaterials sections={one.sections} teacherTasks={teacherTasks} />
      </main>
    );
  }

  return (
    <main className="page home">
      {/* A shop window: what is best and where it lives. Going on with a case, and one's own
          figures, are on Home. */}
      <PageHead title={t('nav.best')} lead={t('best.lead')}>
        <a className="secondary" href={welcomeHref}>
          {t('home.about')}
        </a>
      </PageHead>

      <BestOfTheBest ranked={best} />

      <section className="home-band" aria-labelledby="best-subjects">
        <h2 id="best-subjects">{t('best.bySubject')}</h2>
        <p className="band-lead">{t('best.bySubjectLead')}</p>
        <ul className="subject-grid">
          {subjects.map((d) => {
            const top = bestOf(entries.filter((e) => e.discipline === d.id), 1)[0];
            const count = d.sections.reduce((n, p) => n + p.levels.length + (teacherTasks.get(p.id) ?? []).length, 0);
            const max = d.sections.reduce((n, p) => n + p.levels.length * 3, 0);
            return (
              <li key={d.id}>
                <a className="subject-tile accented" style={{ '--accent': accentOf(packs, d.id) ?? '#2453c0' } as CSSProperties} href={bestSubjectHref(d.id)}>
                  <span className="subject-tile-head">
                    <span className="subject-tile-name">{t(`discipline.${d.id}`)}</span>
                    {d.sections[0] ? <ModelMark model={d.sections[0]} size={40} /> : <Icon name="next" size={18} />}
                  </span>
                  <span className="subject-tile-meta">{t('best.tile', { sections: d.sections.length, tasks: count })}</span>
                  {top && (
                    <span className="subject-tile-top">
                      <span className="muted">{t('best.tileTop')}</span> <span lang={top.lang ? htmlLang(top.lang) : undefined}>{top.title}</span>
                    </span>
                  )}
                  <Meter value={d.sections.reduce((n, p) => n + starsIn(progress, p), 0)} max={max} />
                </a>
              </li>
            );
          })}
        </ul>
      </section>

      {map}
    </main>
  );
}

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <div>
      <dd>{value}</dd>
      <dt>{label}</dt>
    </div>
  );
}

/** A subject's sections as cards: ours first, then the teachers' with the most tasks. */
function SubjectSections({ sections, catalog, progress }: { sections: Pack[]; catalog: Catalog; progress: Progress }) {
  const { t } = useSettings();
  const list = weighSections(sections, catalog);
  const view = useListView(list, (x) => `${x.pack.title} ${x.cloud?.ownerName ?? ''} ${x.cloud?.about ?? x.pack.audience}`, 6);
  return (
    <>
      <ListSearch view={view} label={t('list.searchSections')} min={6} />
      <ul className="section-cards">
        {view.shown.map(({ pack, cloud, tasks }) => (
          <li key={pack.id}>
            <a className="section-card" href={sectionHref(pack.id)}>
              <ModelMark model={pack} size={52} />
              <span className="section-card-text">
                <span className="section-card-title" lang={cloud ? htmlLang(cloud.lang) : undefined}>
                  {pack.title}
                </span>
                <span className="section-card-meta">
                  {cloud ? t('model.by', { name: cloud.ownerName || t('section.teacher') }) : t('home.ours')} ·{' '}
                  {t('section.cases', { n: pack.levels.length + tasks })}
                </span>
                {pack.levels.length > 0 && <Meter value={starsIn(progress, pack)} max={pack.levels.length * 3} />}
              </span>
            </a>
          </li>
        ))}
      </ul>
      <ListMore view={view} />
    </>
  );
}

/** Every case and teacher task of a subject in one list: ours first, searchable, a page at a time. */
function SubjectTaskList({ entries, progress }: { entries: Entry[]; progress: Progress }) {
  const { t } = useSettings();
  const view = useListView(entries, (e) => `${e.title} ${e.sectionTitle} ${e.author ?? ''}`, 12);
  return (
    <>
      <ListSearch view={view} label={t('list.searchTasks')} min={12} />
      <ol className="task-list compact">
        {view.shown.map((e) => (
          <li key={e.key}>
            <a className="task-row" href={e.href}>
              {e.author === undefined ? (
                <span className="task-num">{e.num}</span>
              ) : (
                <span className="task-num teacher" aria-hidden="true">
                  <Icon name="teach" size={18} />
                </span>
              )}
              <span className="task-main">
                <span className="task-title" lang={e.lang ? htmlLang(e.lang) : undefined}>
                  {e.title}
                </span>
                <span className="task-sub">
                  {e.sectionTitle}
                  {e.author !== undefined && ` · ${e.author || t('section.teacher')}`}
                </span>
              </span>
              {(e.author !== undefined || e.ratingCount > 0) && <Rating task={e} />}
              <Stars n={progress[e.key] ?? 0} />
              <Icon name="next" />
            </a>
          </li>
        ))}
      </ol>
      <ListMore view={view} />
    </>
  );
}

function SubjectMaterials({ sections, teacherTasks }: { sections: Pack[]; teacherTasks: Catalog['teacherTasks'] }) {
  const { t } = useSettings();
  const items = materialsOf(
    sections.flatMap((p) => [...(p.materials ?? []), ...(teacherTasks.get(p.id) ?? []).flatMap((x) => cleanMaterials(x.materials).map(toSource))]),
    sections.flatMap((p) => p.sources),
  );
  if (items.length === 0) return null;
  return (
    <section className="home-band" aria-labelledby="best-materials">
      <h2 id="best-materials">{t('best.materials')}</h2>
      <p className="band-lead">{t('mat.allLead')}</p>
      <div className="materials-card">
        <MaterialList items={items} ugc={sections.some((p) => (p.materials?.length ?? 0) > 0 || (teacherTasks.get(p.id) ?? []).length > 0)} />
      </div>
    </section>
  );
}

/** The ten best-rated tasks, in tiers like a tier list: S at the top. */
function BestOfTheBest({ ranked }: { ranked: Ranked[] }) {
  const { t } = useSettings();
  return (
    <section className="home-band" aria-labelledby="best-tiers">
      <h2 id="best-tiers">{t('best.tiers')}</h2>
      <p className="band-lead">{t('best.tiersLead')}</p>
      <details className="tier-how">
        <summary>{t('best.tiersHow')}</summary>
        <p>{t('best.tiersFormula')}</p>
      </details>
      {ranked.length === 0 ? (
        // The shape of the list before anything is rated: the tiers wait, and S says how to fill them.
        <div className="tier-list is-empty">
          {TIERS.map((tier, i) => (
            <div key={tier} className={`tier tier-${tier.toLowerCase()}`}>
              <span className="tier-mark" aria-hidden="true">
                {tier}
              </span>
              {i === 0 ? <p className="tier-empty">{t('best.empty')}</p> : <span className="tier-slot" aria-hidden="true" />}
            </div>
          ))}
        </div>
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
