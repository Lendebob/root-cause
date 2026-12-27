import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { cloudEnabled, deleteSection, deleteTask, errorCode, listMine, listMySections, signIn, signOut, useUser } from '../community/cloud';
import type { CloudSection } from '../community/section';
import type { CommunityTask } from '../community/task';
import type { Pack } from '../engine/types';
import { htmlLang } from '../i18n';
import { DISCIPLINES } from '../packs/disciplines';
import { Icon } from './Icon';
import { editSectionHref, editTaskHref, newSectionHref, newTaskHref, sectionHref, taskHref } from './route';
import { Rating } from './SectionPage';
import { useSettings } from './settings';
import { PageHead } from './Shell';
import { accentOf } from './useSection';

/** What every teacher page shows before the editor: the service off, the sign-in, or the loading state. */
export function TeacherGate({ children }: { children: ReactNode }) {
  const { t } = useSettings();
  const user = useUser();
  const [error, setError] = useState('');
  if (!cloudEnabled) {
    return (
      <main className="page">
        <PageHead title={t('teach.title')} lead={t('teach.off')} />
      </main>
    );
  }
  if (user === 'loading') {
    return (
      <main className="page">
        <PageHead title={t('teach.title')} lead={t('section.loading')} />
      </main>
    );
  }
  // Someone who only rated tasks has an anonymous account: teaching still needs Google.
  if (!user || !user.teacher) {
    const go = async () => {
      setError('');
      try {
        await signIn();
      } catch (e) {
        const code = errorCode(e);
        if (code !== 'popup-closed-by-user' && code !== 'cancelled-popup-request') setError(t('teach.signInFailed'));
      }
    };
    return (
      <main className="page">
        <PageHead title={t('teach.title')} lead={t('teach.lead')}>
          <button type="button" className="primary big" onClick={() => void go()}>
            {t('teach.signIn')}
          </button>
        </PageHead>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <Privacy />
      </main>
    );
  }
  return <>{children}</>;
}

function Privacy() {
  const { t } = useSettings();
  return (
    <section className="task-group">
      <h2>{t('teach.privacy.title')}</h2>
      <ul className="plain-list">
        <li>{t('teach.privacy.1')}</li>
        <li>{t('teach.privacy.2')}</li>
        <li>{t('teach.privacy.3')}</li>
      </ul>
    </section>
  );
}

export function TeachPage({ packs }: { packs: Pack[] }) {
  return (
    <TeacherGate>
      <MyTasks packs={packs} />
    </TeacherGate>
  );
}

function MyTasks({ packs }: { packs: Pack[] }) {
  const { t } = useSettings();
  const [tasks, setTasks] = useState<CommunityTask[] | 'loading' | 'error'>('loading');
  const [sections, setSections] = useState<CloudSection[] | 'loading' | 'error'>('loading');
  const [confirming, setConfirming] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    listMine()
      .then((xs) => live && setTasks(xs.sort((a, b) => b.updatedAt - a.updatedAt)))
      .catch(() => live && setTasks('error'));
    listMySections()
      .then((xs) => live && setSections(xs.sort((a, b) => b.updatedAt - a.updatedAt)))
      .catch(() => live && setSections('error'));
    return () => {
      live = false;
    };
  }, []);

  const removeSection = async (id: string) => {
    setConfirming(null);
    try {
      await deleteSection(id);
      setSections((xs) => (Array.isArray(xs) ? xs.filter((x) => x.id !== id) : xs));
    } catch {
      setSections('error');
    }
  };
  const hasTasks = (id: string) => Array.isArray(tasks) && tasks.some((x) => x.packId === id);

  const remove = async (id: string) => {
    setConfirming(null);
    try {
      await deleteTask(id);
      setTasks((xs) => (Array.isArray(xs) ? xs.filter((x) => x.id !== id) : xs));
    } catch {
      setTasks('error');
    }
  };

  const titleOf = (id: string) =>
    packs.find((p) => p.id === id)?.title ?? (Array.isArray(sections) ? sections.find((x) => x.id === id)?.title : undefined) ?? id;

  return (
    <main className="page">
      <PageHead title={t('teach.title')} lead={t('teach.signedIn')}>
        <button type="button" className="secondary" onClick={() => void signOut()}>
          {t('teach.signOut')}
        </button>
      </PageHead>

      <section className="task-group">
        <h2>{t('teach.new')}</h2>
        <p className="muted">{t('teach.newLead')}</p>
        {/* A task starts from a school subject, then the section whose model it uses. */}
        <div className="subject-picks">
          {DISCIPLINES.map((d) => {
            const ours = packs.filter((p) => p.discipline === d);
            const mine = Array.isArray(sections) ? sections.filter((x) => x.discipline === d) : [];
            return (
              <article key={d} className="subject-pick accented" style={{ '--accent': accentOf(packs, d) ?? '#19699c' } as CSSProperties}>
                <h3>{t(`discipline.${d}`)}</h3>
                <ul>
                  {ours.map((p) => (
                    <li key={p.id}>
                      <a href={newTaskHref(p.id)}>
                        <Icon name="plus" size={16} /> {p.title}
                      </a>
                      <span className="muted small"> · {t('home.ours')}</span>
                    </li>
                  ))}
                  {mine.map((x) => (
                    <li key={x.id} lang={htmlLang(x.lang)}>
                      <a href={newTaskHref(x.id)}>
                        <Icon name="plus" size={16} /> {x.title}
                      </a>
                      <span className="muted small"> · {t('teach.yours')}</span>
                    </li>
                  ))}
                </ul>
                <a className="text-link small" href={newSectionHref(d)}>
                  {t('teach.newSectionIn')}
                </a>
              </article>
            );
          })}
        </div>
      </section>

      <section className="task-group">
        <h2>{t('model.mine')}</h2>
        <p className="muted">{t('model.mineLead')}</p>
        <p>
          <a className="primary" href={newSectionHref()}>
            <Icon name="plus" size={18} /> {t('model.new')}
          </a>
        </p>
        {sections === 'loading' && <p className="empty">{t('section.loading')}</p>}
        {sections === 'error' && <p className="empty">{t('section.error')}</p>}
        {Array.isArray(sections) && sections.length > 0 && (
          <ul className="task-list">
            {sections.map((x) => (
              <li key={x.id} className="task-row static">
                <span className="task-main" lang={htmlLang(x.lang)}>
                  <a className="task-title" href={sectionHref(x.id)}>
                    {x.title}
                  </a>
                  <span className="task-sub">
                    {t(`discipline.${x.discipline}`)} · {t('model.size', { vars: x.variables.length, links: x.links.length })}
                  </span>
                </span>
                <span className={`badge${x.status === 'draft' ? '' : ' on'}`}>{x.status === 'draft' ? t('teach.draft') : t('model.public')}</span>
                <span className="row-actions">
                  <a className="secondary" href={newTaskHref(x.id)}>
                    <Icon name="plus" size={18} /> {t('model.writeTask')}
                  </a>
                  <a className="secondary" href={editSectionHref(x.id)}>
                    {t('teach.edit')}
                  </a>
                  {hasTasks(x.id) ? (
                    <button type="button" className="secondary" disabled title={t('model.deleteFirst')}>
                      {t('teach.delete')}
                    </button>
                  ) : confirming === x.id ? (
                    <button type="button" className="danger" onClick={() => void removeSection(x.id)}>
                      {t('teach.deleteConfirm')}
                    </button>
                  ) : (
                    <button type="button" className="secondary" onClick={() => setConfirming(x.id)}>
                      {t('teach.delete')}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="task-group">
        <h2>{t('teach.mine')}</h2>
        {tasks === 'loading' && <p className="empty">{t('section.loading')}</p>}
        {tasks === 'error' && <p className="empty">{t('section.error')}</p>}
        {Array.isArray(tasks) && tasks.length === 0 && <p className="empty">{t('teach.none')}</p>}
        {Array.isArray(tasks) && tasks.length > 0 && (
          <ul className="task-list">
            {tasks.map((x) => (
              <li key={x.id} className="task-row static">
                <span className="task-main" lang={htmlLang(x.lang)}>
                  <a className="task-title" href={taskHref(x.id)}>
                    {x.title}
                  </a>
                  <span className="task-sub">{titleOf(x.packId)}</span>
                </span>
                <span className={`badge${x.status === 'draft' ? '' : ' on'}`}>{x.status === 'draft' ? t('teach.draft') : t('teach.public')}</span>
                <Rating task={x} />
                <span className="row-actions">
                  <a className="secondary" href={editTaskHref(x.id)}>
                    {t('teach.edit')}
                  </a>
                  {confirming === x.id ? (
                    <button type="button" className="danger" onClick={() => void remove(x.id)}>
                      {t('teach.deleteConfirm')}
                    </button>
                  ) : (
                    <button type="button" className="secondary" onClick={() => setConfirming(x.id)}>
                      {t('teach.delete')}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Privacy />
    </main>
  );
}
