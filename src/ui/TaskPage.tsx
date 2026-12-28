import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { cloudEnabled, errorCode, getTask, useUser, type Totals } from '../community/cloud';
import { checkTask, toFields, type CommunityTask } from '../community/task';
import type { Pack } from '../engine/types';
import { htmlLang } from '../i18n';
import { isDiscipline } from '../packs/disciplines';
import { EdgeMarkers } from './CausalEdge';
import { Icon } from './Icon';
import { LevelView } from './LevelView';
import { saveLastCase } from './lastCase';
import { awardStars, loadProgress, type Progress } from './progress';
import { editTaskHref, sectionHref, subjectsHref, taskHref } from './route';
import { RateButtons } from './Rate';
import { Rating } from './SectionPage';
import { TaskReportButton } from './TaskReport';
import { useSettings } from './settings';
import { PageHead } from './Shell';
import { useSection } from './useSection';

type State = { task: CommunityTask } | 'loading' | 'missing' | 'error' | 'off';

/** A task written by a teacher, played on the same board as the section's own cases. */
export function TaskPage({ packs, taskId }: { packs: Pack[]; taskId: string }) {
  const { t, theme } = useSettings();
  const [state, setState] = useState<State>(cloudEnabled ? 'loading' : 'off');
  const [progress, setProgress] = useState<Progress>(loadProgress);
  // Kept apart from the task, so that a new rating does not rebuild the board.
  const [ratings, setRatings] = useState<{ ratingSum: number; ratingCount: number } | null>(null);

  useEffect(() => {
    if (!cloudEnabled) return;
    let live = true;
    getTask(taskId)
      .then((task) => live && setState(task ? { task } : 'missing'))
      .catch((e) => live && setState(errorCode(e) === 'permission-denied' ? 'missing' : 'error'));
    return () => {
      live = false;
    };
  }, [taskId]);

  const task = typeof state === 'object' ? state.task : null;
  const found = useSection(packs, task?.packId);
  const pack = 'pack' in found ? found.pack : undefined;
  const checked = useMemo(() => (task && pack ? checkTask(pack, toFields(task), task.id) : null), [task, pack]);
  const playableTask = !!checked && checked.problems.length === 0;
  useEffect(() => {
    if (playableTask) saveLastCase(taskHref(taskId));
  }, [playableTask, taskId]);

  if (!task || !pack || !checked || checked.problems.length > 0) {
    const lead =
      state === 'loading' || found.kind === 'loading' ? t('section.loading') : state === 'error' ? t('section.error') : state === 'off' ? t('section.teachers.off') : t('task.missing');
    return (
      <main className="page">
        <PageHead title={state === 'loading' ? t('task.title') : t('task.missingTitle')} lead={lead}>
          <a className="secondary" href={subjectsHref}>
            {t('section.allSubjects')}
          </a>
        </PageHead>
      </main>
    );
  }

  const key = checked.level.id;
  const author = task.ownerName || t('section.teacher');
  const award = (stars: number) => setProgress(awardStars(key, stars));

  return (
    <div className="app accented" style={{ '--accent': pack.accent ?? '#2453c0' } as CSSProperties}>
      <EdgeMarkers scale={theme === 'contrast' ? 1.4 : 1} />
      <header className="topbar game-bar task-bar">
        <a className="back-link" href={sectionHref(pack.id)}>
          <Icon name="back" size={18} /> {pack.title}
        </a>
        <span className="task-by">
          {t('task.by', { name: task.ownerName || t('section.teacher') })}
          {task.status !== 'public' && <span className={`badge status-${task.status}`}>{t(`status.${task.status}`)}</span>}
        </span>
        <Rate task={ratings ? { ...task, ...ratings } : task} onRated={setRatings} />
      </header>
      <LevelView
        key={`${task.id}/${task.updatedAt}`}
        pack={checked.pack}
        level={checked.level}
        caseNumber={1}
        caseLabel={t('task.label', { subject: isDiscipline(pack.discipline) ? t(`discipline.${pack.discipline}`) : pack.subject, section: pack.title })}
        textLang={htmlLang(task.lang)}
        stars={progress[key] ?? 0}
        guided={false}
        onAward={award}
        author={author}
        rate={
          <p className="result-report">
            <TaskReportButton task={key} taskTitle={checked.level.title} sectionTitle={pack.title} author={author} />
          </p>
        }
      />
    </div>
  );
}

/** The task's rating; its author sees a link to edit instead of the buttons. */
function Rate({ task, onRated }: { task: CommunityTask; onRated: (next: Totals) => void }) {
  const { t } = useSettings();
  const user = useUser();
  const own = typeof user === 'object' && user !== null && user.uid === task.ownerUid;
  if (own) {
    return (
      <span className="rate">
        <Rating task={task} />
        <a className="secondary" href={editTaskHref(task.id)}>
          {t('teach.edit')}
        </a>
      </span>
    );
  }
  if (task.status !== 'public') return null;
  return <RateButtons kind="task" id={task.id} totals={task} onRated={onRated} />;
}
