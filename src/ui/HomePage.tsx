import { useMemo, type CSSProperties } from 'react';
import { useUser } from '../community/cloud';
import type { Pack } from '../engine/types';
import { htmlLang, oneDecimal, type Lang } from '../i18n';
import { disciplinesOf, isDiscipline } from '../packs/disciplines';
import { Icon } from './Icon';
import { ModelMark } from './ModelMark';
import { loadJournal } from './journal';
import { hrefOf, resumeOf, slipsFrom, startedFrom, suggestionsFor, type Suggestion } from './picks';
import { loadProgress } from './progress';
import { useStoreVersion } from './store';
import { VERDICT_MARK } from './ResultsPanel';
import { bestHref, profileHref, sectionHref, teachHref } from './route';
import { useRole } from './me';
import { useSettings } from './settings';
import { PageHead } from './Shell';
import { Meter, starsIn } from './SubjectsPage';
import { useCatalog } from './useCatalog';

/** Home: the learner's own progress. What was started, how it went, and what to try next. */
export function HomePage({ packs }: { packs: Pack[] }) {
  const { t, lang } = useSettings();
  const version = useStoreVersion();
  const progress = useMemo(loadProgress, [version]);
  const journal = useMemo(loadJournal, [version]);
  const { entries } = useCatalog(packs);
  const user = useUser();
  const role = useRole();
  const signedIn = typeof user === 'object' && user !== null && user.teacher;

  const started = useMemo(() => startedFrom(journal, progress), [journal, progress]);
  const suggestions = useMemo(
    () => suggestionsFor(packs, progress, new Set(journal.map((r) => r.task)), new Set(started.map((s) => s.task)), entries),
    [packs, progress, journal, started, entries],
  );
  const slips = useMemo(() => slipsFrom(journal), [journal]);

  const levels = packs.flatMap((p) => p.levels);
  const solved = levels.filter((l) => (progress[l.id] ?? 0) > 0).length;
  const stars = levels.reduce((n, l) => n + (progress[l.id] ?? 0), 0);
  const deep = journal.filter((r) => r.verdict === 'deep').length;
  const resume = resumeOf(packs, progress, started);

  return (
    <main className="page home">
      <PageHead title={t('nav.home')} lead={t('me.lead')}>
        {/* A teacher comes here to write, a learner to go on with a case. */}
        {role === 'teacher' ? (
          <a className="primary" href={teachHref}>
            <Icon name="plus" size={18} /> {t('section.write')}
          </a>
        ) : (
          <a className="primary" href={resume.href}>
            {resume.begun ? t('home.continue', { title: resume.title }) : t('home.start')}
          </a>
        )}
        <a className="secondary" href={bestHref}>
          {t('me.toBest')}
        </a>
      </PageHead>

      <dl className="home-stats">
        <div>
          <dd>{solved}</dd>
          <dt>{t('me.stat.solved', { total: levels.length })}</dt>
        </div>
        <div>
          <dd>{stars}</dd>
          <dt>{t('me.stat.stars', { total: levels.length * 3 })}</dt>
        </div>
        <div>
          <dd>{journal.length}</dd>
          <dt>{t('me.stat.runs')}</dt>
        </div>
        <div>
          <dd>{journal.length > 0 ? `${Math.round((deep / journal.length) * 100)}%` : '0%'}</dd>
          <dt>{t('me.stat.deep')}</dt>
        </div>
      </dl>

      {started.length > 0 && (
        <section className="home-band" aria-labelledby="me-started">
          <h2 id="me-started">{t('me.started')}</h2>
          <p className="band-lead">{t('me.startedLead')}</p>
          <ol className="task-list">
            {started.map((s) => {
              const href = hrefOf(s, packs);
              if (!href) return null;
              return (
                <li key={`${s.section}/${s.task}`}>
                  <a className="task-row" href={href}>
                    <span className={`report-mark v-${s.last}`} title={t(`fb.${s.last}.title`)} aria-hidden="true">
                      {VERDICT_MARK[s.last]}
                    </span>
                    <span className="task-main">
                      <span className="task-title">{s.taskTitle}</span>
                      <span className="task-sub">
                        {s.sectionTitle} · {t('me.runs', { n: s.runs })} · {t('me.last', { verdict: t(`me.v.${s.last}`) })}
                      </span>
                    </span>
                    <Icon name="next" />
                  </a>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section className="home-band" aria-labelledby="me-picks">
        <h2 id="me-picks">{t('me.picks')}</h2>
        {/* One heading per reason, so the cards need not each repeat it; only a rating is the card's own. */}
        {PICK_GROUPS.map((key) => {
          const group = suggestions.filter((s) => s.why.key === key);
          if (group.length === 0) return null;
          return (
            <div key={key} className="pick-group">
              <h3>{t(`me.group.${key}`)}</h3>
              <ul className="pick-grid">
                {group.map((s) => (
                  <li key={s.key}>
                    <a className="pick-card accented" style={{ '--accent': s.accent } as CSSProperties} href={s.href}>
                      {s.why.key === 'loved' && <span className="pick-why">{why(s, t, lang)}</span>}
                      <span className="pick-title" lang={s.lang ? htmlLang(s.lang) : undefined}>
                        {s.title}
                      </span>
                      <span className="pick-sub">
                        {isDiscipline(s.discipline) ? t(`discipline.${s.discipline}`) : s.subject} · {s.sectionTitle}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>

      <section className="home-band" aria-labelledby="me-subjects">
        <h2 id="me-subjects">{t('me.subjects')}</h2>
        <ol className="task-list">
          {disciplinesOf(packs).flatMap((d) =>
            d.sections.map((p) => (
              <li key={p.id}>
                <a className="task-row accented" style={{ '--accent': p.accent ?? '#1c5f9e' } as CSSProperties} href={sectionHref(p.id)}>
                  <ModelMark model={p} size={36} />
                  <span className="task-main">
                    <span className="task-title">{t(`discipline.${d.id}`)}</span>
                    <span className="task-sub">{p.title}</span>
                  </span>
                  <Meter value={starsIn(progress, p)} max={p.levels.length * 3} />
                  <Icon name="next" />
                </a>
              </li>
            )),
          )}
        </ol>
      </section>

      {slips.length > 0 && (
        <section className="home-band" aria-labelledby="me-slips">
          <h2 id="me-slips">{t('me.slips')}</h2>
          <p className="band-lead">{t('me.slipsLead')}</p>
          <ul className="slip-list">
            {slips.map((s) => (
              <li key={s.name}>
                <span>{s.name}</span>
                <span className="muted">{t('me.slipCases', { n: s.cases })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="home-note muted">
        {signedIn ? t('me.saved') : <a href={profileHref}>{t('me.signIn')}</a>} {signedIn && <a href={profileHref}>{t('me.report')}</a>}
      </p>
    </main>
  );
}

const PICK_GROUPS = ['next', 'loved', 'new'] as const;

function why(s: Suggestion, t: ReturnType<typeof useSettings>['t'], lang: Lang): string {
  switch (s.why.key) {
    case 'next':
      return t('me.why.next', { section: s.why.section });
    case 'loved':
      return t('me.why.loved', { avg: oneDecimal(lang, s.why.average), n: s.why.count });
    case 'new':
      return t('me.why.new');
  }
}
