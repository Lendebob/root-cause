import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { aiEnabled, aiProvider, caseTotals, cloudEnabled, listSection, useUser, type Totals } from '../community/cloud';
import { useRole } from './me';
import { average, checkTask, ratingScore, toFields, type CommunityTask } from '../community/task';
import type { Pack } from '../engine/types';
import { htmlLang, LANGS, oneDecimal } from '../i18n';
import { isDiscipline } from '../packs/disciplines';
import { Icon } from './Icon';
import { ModelMark } from './ModelMark';
import { MaterialList } from './Materials';
import { ListMore, ListSearch, useListView } from './ListTools';
import { loadProgress, type Progress } from './progress';
import { useStoreVersion } from './store';
import { Stars } from './ResultsPanel';
import { bestSubjectHref, editSectionHref, newTaskHref, playHref, subjectsHref, taskHref } from './route';
import { useSettings } from './settings';
import { PageHead } from './Shell';
import { Meter, starsIn } from './SubjectsPage';
import { useSection } from './useSection';

/** Tasks people liked first: the average pulled towards 3 until a task has a few ratings. */

/** Only tasks that still pass every check are listed; a task stored by going around the site is skipped. */
export function playable(pack: Pack, tasks: CommunityTask[]): CommunityTask[] {
  return tasks
    .filter((x) => x.packId === pack.id && checkTask(pack, toFields(x), x.id).problems.length === 0)
    .sort((a, b) => ratingScore(b) - ratingScore(a) || b.updatedAt - a.updatedAt);
}

export function Rating({ task }: { task: Pick<CommunityTask, 'ratingSum' | 'ratingCount'> }) {
  const { t, lang } = useSettings();
  if (task.ratingCount === 0) return <span className="rating none">{t('rating.none')}</span>;
  const avg = oneDecimal(lang, average(task));
  return (
    <span className="rating" role="img" aria-label={t('rating.summary', { avg, n: task.ratingCount })}>
      <Icon name="star" size={16} />
      <span aria-hidden="true">
        {avg} <span className="muted">· {task.ratingCount}</span>
      </span>
    </span>
  );
}

const langCode = (id: string) => LANGS.find((l) => l.id === id)?.id.toUpperCase() ?? id;

type Loaded = CommunityTask[] | 'loading' | 'error' | 'off';

/** A section, built in or a teacher's: its cases, and the tasks teachers wrote on its model. */
export function SectionPage({ packs, packId }: { packs: Pack[]; packId: string }) {
  const { t } = useSettings();
  const found = useSection(packs, packId);
  const user = useUser();
  const role = useRole();
  const version = useStoreVersion();
  const progress = useMemo(loadProgress, [version]);
  const [loaded, setLoaded] = useState<Loaded>(cloudEnabled ? 'loading' : 'off');
  const [caseRatings, setCaseRatings] = useState<Record<string, Totals>>({});
  const builtin = found.kind === 'builtin' ? found.pack : null;
  const shared = found.kind === 'cloud' && found.section.status === 'link';

  useEffect(() => {
    if (!cloudEnabled) return;
    let live = true;
    listSection(packId, shared)
      .then((xs) => live && setLoaded(xs))
      .catch(() => live && setLoaded('error'));
    return () => {
      live = false;
    };
  }, [packId, shared]);

  useEffect(() => {
    if (!builtin) return;
    let live = true;
    caseTotals(builtin.levels.map((l) => l.id))
      .then((x) => live && setCaseRatings(x))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [builtin]);

  if (found.kind === 'loading' || found.kind === 'missing') {
    return (
      <main className="page">
        <PageHead
          title={found.kind === 'loading' ? t('section.loadingTitle') : t('section.missing')}
          lead={found.kind === 'loading' ? t('section.loading') : <a href={subjectsHref}>{t('section.allSubjects')}</a>}
        />
      </main>
    );
  }

  const pack = found.pack;
  const cloud = found.kind === 'cloud' ? found.section : null;
  const own = !!cloud && typeof user === 'object' && user !== null && user.uid === cloud.ownerUid;
  // A student's account writes nothing; a guest may try the editor through the line for teachers.
  const canWrite = (!cloud || own) && role !== 'student';
  // The writing tools are a teacher's: a guest, most likely a student, gets one line for teachers
  // at the bottom instead, so the page leads with the tasks.
  const writer = canWrite && (role === 'teacher' || own);
  const guest = role === null && !own;
  const next = pack.levels.findIndex((l) => (progress[l.id] ?? 0) === 0);
  const tasks = Array.isArray(loaded) ? playable(pack, loaded) : [];

  return (
    <main className="page accented" style={{ '--accent': pack.accent ?? '#2453c0' } as CSSProperties}>
      <PageHead
        trail={
          <>
            <a href={subjectsHref}>{t('nav.subjects')}</a> <span aria-hidden="true">/</span>{' '}
            {isDiscipline(pack.discipline) ? <a href={bestSubjectHref(pack.discipline)}>{t(`discipline.${pack.discipline}`)}</a> : pack.subject}
          </>
        }
        title={pack.title}
        aside={
          <figure className="head-model">
            <ModelMark model={pack} size={120} />
            <figcaption>
              <span>{t('model.markTitle')}</span>
              {t('model.mark', { vars: pack.variables.length, links: pack.links.length })}
            </figcaption>
          </figure>
        }
        lead={
          <>
            <p lang={cloud ? htmlLang(cloud.lang) : undefined}>{pack.intro}</p>
            <p className="muted">
              {cloud ? t('model.by', { name: cloud.ownerName || t('section.teacher') }) : pack.audience}
              {cloud && cloud.status !== 'public' && <span className={`badge status-${cloud.status}`}>{t(`status.${cloud.status}`)}</span>}
            </p>
          </>
        }
      >
        {builtin && (
          <a className="primary big" href={playHref(pack.id, next >= 0 ? next + 1 : 1)}>
            {next > 0 ? t('section.continue', { n: next + 1 }) : t('section.start')}
          </a>
        )}
        {cloud && tasks.length > 0 && (
          <a className="primary big" href={taskHref(tasks[0].id)}>
            {t('model.start')}
          </a>
        )}
        {writer && (
          <a className="secondary big" href={newTaskHref(pack.id)}>
            <Icon name="plus" size={18} /> {t('section.write')}
          </a>
        )}
        {writer && aiEnabled && (builtin || aiProvider === 'gemini') && (
          <a className="secondary big" href={newTaskHref(pack.id, true)}>
            <Icon name="teach" size={18} /> {t('ai.title')}
          </a>
        )}
        {own && cloud && (
          <a className="secondary big" href={editSectionHref(cloud.id)}>
            {t('model.edit')}
          </a>
        )}
        {builtin && <Meter value={starsIn(progress, builtin)} max={builtin.levels.length * 3} />}
      </PageHead>

      {builtin && (
        <section className="task-group">
          <h2>{t('section.cases.title')}</h2>
          <ol className="task-list">
            {builtin.levels.map((l, i) => (
              <li key={l.id}>
                <a className="task-row" href={playHref(pack.id, i + 1)}>
                  <span className="task-num">{i + 1}</span>
                  <span className="task-main">
                    <span className="task-title">{l.title}</span>
                    <span className="task-sub">{l.brief}</span>
                  </span>
                  {caseRatings[l.id] && <Rating task={caseRatings[l.id]} />}
                  <Stars n={progress[l.id] ?? 0} />
                  <Icon name="next" />
                </a>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="task-group">
        <h2>{cloud ? t('model.tasks') : t('section.teachers.title')}</h2>
        {!cloud && <p className="muted">{t('section.teachers.lead')}</p>}
        {loaded === 'off' && <p className="empty">{t('section.teachers.off')}</p>}
        {loaded === 'loading' && <p className="empty">{t('section.loading')}</p>}
        {loaded === 'error' && <p className="empty">{t('section.error')}</p>}
        {Array.isArray(loaded) && tasks.length === 0 && (
          <p className="empty">
            {writer ? (
              <>
                {t('section.teachers.none')} <a href={newTaskHref(pack.id)}>{t('section.teachers.first')}</a>
              </>
            ) : (
              t('model.noTasks')
            )}
          </p>
        )}
        {tasks.length > 0 && <TeacherTasks tasks={tasks} progress={progress} />}
      </section>

      {(pack.materials?.length ?? 0) > 0 && (
        <section className="task-group" aria-labelledby="section-materials">
          <h2 id="section-materials">{t('mat.title')}</h2>
          <div className="materials-card">
            <MaterialList items={pack.materials ?? []} ugc />
          </div>
        </section>
      )}

      {guest && canWrite && (
        <p className="for-teachers">
          <Icon name="teach" size={16} />
          <a href={newTaskHref(pack.id)}>{t('section.forTeachers')}</a>
        </p>
      )}
    </main>
  );
}

/** The teachers' tasks of a section, best first: searchable once there are many, a page at a time. */
function TeacherTasks({ tasks, progress }: { tasks: CommunityTask[]; progress: Progress }) {
  const { t } = useSettings();
  const view = useListView(tasks, (x) => `${x.title} ${x.brief} ${x.ownerName}`, 12);
  return (
    <>
      <ListSearch view={view} label={t('list.searchTasks')} min={12} />
      <ul className="task-list">
        {view.shown.map((x) => (
          <li key={x.id}>
            <a className="task-row" href={taskHref(x.id)}>
              <span className="task-num teacher" aria-hidden="true">
                <Icon name="teach" size={18} />
              </span>
              <span className="task-main" lang={htmlLang(x.lang)}>
                <span className="task-title">{x.title}</span>
                <span className="task-sub">{x.brief}</span>
              </span>
              <span className="task-meta">
                <span>{x.ownerName || t('section.teacher')}</span>
                <span className="lang-code" title={LANGS.find((l) => l.id === x.lang)?.name}>
                  {langCode(x.lang)}
                </span>
              </span>
              <Rating task={x} />
              <Stars n={progress[`c-${x.id}`] ?? 0} />
              <Icon name="next" />
            </a>
          </li>
        ))}
      </ul>
      <ListMore view={view} />
    </>
  );
}
