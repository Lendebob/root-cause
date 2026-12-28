import { useMemo, useState, type CSSProperties } from 'react';
import { cloudEnabled, errorCode, useUser } from '../community/cloud';
import { profileRead, signInAs, signOutAndSave } from './profileSync';
import { canRename, loadName, loadNameChanges, NAME_CHANGES, NAME_MAX, rename, saveRole, useRole, type Role } from './me';
import { download, TaskReportButton } from './TaskReport';
import type { Pack } from '../engine/types';
import { disciplinesOf } from '../packs/disciplines';
import { Settings } from './Header';
import { VERDICT_MARK } from './ResultsPanel';
import { Icon } from './Icon';
import { clearJournal, clock, loadJournal, reportMarkdown, summarize, type Run } from './journal';
import { loadProgress, saveProgress, type Progress } from './progress';
import { useStoreVersion } from './store';
import { playHref, teachHref } from './route';
import { useSettings } from './settings';
import { PageHead } from './Shell';
import { Meter, starsIn } from './SubjectsPage';

/**
 * The profile: who is here (a guest, or someone signed in with Google as a student or a teacher),
 * the name for reports, what they have solved, the reports, their settings and what is stored.
 * Signed in, all of it is kept in their profile (profileSync.ts).
 */
export function ProfilePage({ packs }: { packs: Pack[] }) {
  const { t } = useSettings();
  const user = useUser();
  const version = useStoreVersion();
  const progress = useMemo<Progress>(loadProgress, [version]);
  const journal = useMemo<Run[]>(loadJournal, [version]);
  const role = useRole();
  const [error, setError] = useState('');
  const [wiping, setWiping] = useState(false);
  const [switching, setSwitching] = useState(false);

  // Someone signed in with Google, student or teacher; an anonymous rater is still a guest here.
  const teacher = typeof user === 'object' && user !== null && user.teacher ? user : null;
  const cases = packs.reduce((n, p) => n + p.levels.length, 0);
  const solved = packs.reduce((n, p) => n + p.levels.filter((l) => (progress[l.id] ?? 0) > 0).length, 0);
  const teacherSolved = Object.entries(progress).filter(([k, v]) => k.startsWith('c-') && v > 0).length;
  const stars = Object.values(progress).reduce((n, s) => n + s, 0);

  const go = async (as: Role) => {
    setError('');
    try {
      await signInAs(as);
    } catch (e) {
      const code = errorCode(e);
      if (code !== 'popup-closed-by-user' && code !== 'cancelled-popup-request') setError(t('teach.signInFailed'));
    }
  };
  const wipe = () => {
    saveProgress({});
    clearJournal();
    setWiping(false);
  };
  const other: Role = role === 'teacher' ? 'student' : 'teacher';
  const lead = !teacher ? t('profile.guestLead') : role === 'teacher' ? t('role.teacherLead') : role === 'student' ? t('role.studentLead') : t('profile.teacherLead');

  return (
    <main className="page profile">
      <PageHead title={t('profile.title')} lead={t('profile.lead')} />

      <section className="profile-card" aria-labelledby="profile-who">
        <span className="profile-avatar" aria-hidden="true">
          <Icon name={teacher && role === 'teacher' ? 'teach' : 'user'} size={28} />
        </span>
        <div className="profile-who">
          <h2 id="profile-who">
            {teacher ? teacher.name || t('profile.teacher') : t('profile.guest')}
            {teacher && role && <span className="role-chip">{t(`role.${role}`)}</span>}
          </h2>
          <p className="muted">{lead}</p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="profile-actions">
          {teacher ? (
            <>
              {role !== 'student' && (
                <a className="secondary" href={teachHref}>
                  {t('profile.myWork')}
                </a>
              )}
              <button type="button" className="secondary" onClick={() => void signOutAndSave()}>
                {t('teach.signOut')}
              </button>
            </>
          ) : (
            cloudEnabled &&
            user !== 'loading' && (
              <>
                <button type="button" className="primary" onClick={() => void go('student')}>
                  <Icon name="user" size={18} /> {t('role.signInStudent')}
                </button>
                <button type="button" className="secondary" onClick={() => void go('teacher')}>
                  <Icon name="teach" size={18} /> {t('role.signInTeacher')}
                </button>
              </>
            )
          )}
        </div>
        {teacher && !role && profileRead() && (
          // An account from before roles: its owner chooses once.
          <div className="role-choose" role="group" aria-labelledby="role-choose">
            <p id="role-choose">
              <strong>{t('role.choose')}</strong> <span className="muted">{t('role.chooseLead')}</span>
            </p>
            <p className="row-actions">
              <button type="button" className="primary" onClick={() => saveRole('student')}>
                {t('role.iStudent')}
              </button>
              <button type="button" className="secondary" onClick={() => saveRole('teacher')}>
                {t('role.iTeacher')}
              </button>
            </p>
          </div>
        )}
        {teacher && role && (
          <div className="role-switch">
            {/* Two steps instead of a browser dialog: the first click asks, the second switches. */}
            {switching ? (
              <p className="row-actions" role="group" aria-label={t(other === 'teacher' ? 'role.askTeacher' : 'role.askStudent')}>
                <span>{t(other === 'teacher' ? 'role.askTeacher' : 'role.askStudent')}</span>
                <button
                  type="button"
                  className="primary"
                  onClick={() => {
                    saveRole(other);
                    setSwitching(false);
                  }}
                >
                  {t('role.yes')}
                </button>
                <button type="button" className="secondary" onClick={() => setSwitching(false)}>
                  {t('profile.cancel')}
                </button>
              </p>
            ) : (
              <button type="button" className="link-button" onClick={() => setSwitching(true)}>
                {t(other === 'teacher' ? 'role.toTeacher' : 'role.toStudent')}
              </button>
            )}
          </div>
        )}
      </section>

      <NameField />

      <section className="task-group" aria-labelledby="profile-progress">
        <h2 id="profile-progress">{t('profile.progress')}</h2>
        <dl className="home-stats">
          <div>
            <dd>
              {solved} / {cases}
            </dd>
            <dt>{t('profile.solved')}</dt>
          </div>
          <div>
            <dd>{teacherSolved}</dd>
            <dt>{t('profile.teacherSolved')}</dt>
          </div>
          <div>
            <dd>{stars}</dd>
            <dt>{t('home.stat.stars')}</dt>
          </div>
        </dl>
        <ul className="profile-subjects">
          {disciplinesOf(packs).map((d) => {
            const max = d.sections.reduce((n, p) => n + p.levels.length * 3, 0);
            const got = d.sections.reduce((n, p) => n + starsIn(progress, p), 0);
            const first = d.sections[0];
            return (
              <li key={d.id} className="accented" style={{ '--accent': d.accent } as CSSProperties}>
                <a href={playHref(first.id)}>{t(`discipline.${d.id}`)}</a>
                <Meter value={got} max={max} />
              </li>
            );
          })}
        </ul>
      </section>

      <TaskReports journal={journal} />

      <Report journal={journal} />

      <section className="task-group" aria-labelledby="profile-settings">
        <h2 id="profile-settings">{t('nav.settings')}</h2>
        <Settings />
      </section>

      <section className="task-group" aria-labelledby="profile-kept">
        <h2 id="profile-kept">{t('profile.kept')}</h2>
        <ul className="plain-list">
          <li>{t('profile.kept.1')}</li>
          <li>{t('profile.kept.2')}</li>
          <li>{t('profile.kept.3')}</li>
        </ul>
        {/* Two steps instead of a browser dialog: the first click asks, the second wipes. */}
        {wiping ? (
          <p className="row-actions" role="group" aria-label={t('profile.wipeAsk')}>
            <span>{t('profile.wipeAsk')}</span>
            <button type="button" className="danger" onClick={wipe}>
              {t('profile.wipeYes')}
            </button>
            <button type="button" className="secondary" onClick={() => setWiping(false)}>
              {t('profile.cancel')}
            </button>
          </p>
        ) : (
          <button type="button" className="secondary" disabled={stars === 0 && journal.length === 0} onClick={() => setWiping(true)}>
            {t('profile.wipe')}
          </button>
        )}
      </section>
    </main>
  );
}

/**
 * The learner's full name for reports: on this device, and in the profile when signed in. The first
 * one is free; each later change asks first and says how many are left, since there are only two.
 */
function NameField() {
  const { t } = useSettings();
  // The stored name, read again when sign-in brings the profile's; a draft only while typing.
  useStoreVersion();
  const [draft, setDraft] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const saved = loadName();
  const used = loadNameChanges();
  const locked = saved !== '' && used >= NAME_CHANGES;
  const name = draft ?? saved;
  const ready = canRename(name);
  const save = () => {
    if (rename(name)) setDraft(null);
    setAsking(false);
  };
  return (
    <section className="task-group" aria-labelledby="profile-name">
      <h2 id="profile-name">{t('rep.nameLabel')}</h2>
      <p className="muted small" id="profile-name-hint">
        {t('rep.nameHint')}{' '}
        {saved === '' ? t('rep.nameFirst', { n: NAME_CHANGES }) : locked ? t('rep.nameLocked') : t('rep.nameLeft', { n: NAME_CHANGES - used, max: NAME_CHANGES })}
      </p>
      <form
        className="name-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) return;
          // Setting the first name costs nothing; changing it uses one of the two changes.
          if (saved === '') save();
          else setAsking(true);
        }}
      >
        <div className="form-field name-input">
          <input
            aria-labelledby="profile-name"
            aria-describedby="profile-name-hint"
            value={name}
            maxLength={NAME_MAX}
            autoComplete="name"
            readOnly={locked}
            onChange={(e) => {
              setDraft(e.target.value);
              setAsking(false);
            }}
          />
        </div>
        {!locked && !asking && (
          <button type="submit" className="secondary" disabled={!ready}>
            {saved === '' ? t('rep.nameSave') : t('rep.nameChange')}
          </button>
        )}
        {draft !== null && draft !== saved && !asking && (
          <button type="button" className="link-button" onClick={() => setDraft(null)}>
            {t('profile.cancel')}
          </button>
        )}
      </form>
      {asking && (
        <p className="row-actions" role="group" aria-label={t('rep.nameAsk', { name: name.trim(), n: NAME_CHANGES - used - 1 })}>
          <span>{t('rep.nameAsk', { name: name.trim(), n: NAME_CHANGES - used - 1 })}</span>
          <button type="button" className="primary" onClick={save}>
            {t('rep.nameYes')}
          </button>
          <button type="button" className="secondary" onClick={() => setAsking(false)}>
            {t('profile.cancel')}
          </button>
        </p>
      )}
    </section>
  );
}

/** One Word report per task with runs: the learner hands the one their teacher asked for. */
function TaskReports({ journal }: { journal: Run[] }) {
  const { t } = useSettings();
  const named = loadName().trim().length > 0;
  const tasks = new Map<string, { task: string; taskTitle: string; sectionTitle: string; runs: number; author?: string; at: string }>();
  for (const r of journal) {
    const x = tasks.get(r.task) ?? { task: r.task, taskTitle: r.taskTitle, sectionTitle: r.sectionTitle, runs: 0, at: r.at };
    x.runs += 1;
    x.at = r.at;
    if (r.author) x.author = r.author;
    tasks.set(r.task, x);
  }
  // Teachers' tasks first, the latest first: those are the ones handed in.
  const list = [...tasks.values()].sort((a, b) => Number(b.task.startsWith('c-')) - Number(a.task.startsWith('c-')) || b.at.localeCompare(a.at));
  return (
    <section className="task-group" aria-labelledby="profile-reports">
      <h2 id="profile-reports">{t('rep.listTitle')}</h2>
      <p className="muted">{t('rep.listLead')}</p>
      {!named && list.length > 0 && <p className="hint-note">{t('rep.needName')}</p>}
      {list.length === 0 ? (
        <p className="muted">{t('rep.empty')}</p>
      ) : (
        <ul className="report-list">
          {list.map((x) => (
            <li key={x.task}>
              <span className="report-task">
                <span className="muted small">
                  {x.sectionTitle}
                  {x.task.startsWith('c-') && ` · ${t('task.by', { name: x.author || t('section.teacher') })}`}
                </span>
                <strong>{x.taskTitle}</strong>
                <span className="muted small">{t('rep.runsShort', { n: x.runs })}</span>
              </span>
              <TaskReportButton task={x.task} taskTitle={x.taskTitle} sectionTitle={x.sectionTitle} author={x.author} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * The session report: for each case, the verdict of every run until it was solved, the misconceptions
 * caught, the help used and the time taken. A learner downloads it to hand in for a class pilot.
 */
function Report({ journal }: { journal: Run[] }) {
  const { t, lang } = useSettings();
  const summary = summarize(journal);
  const day = new Date().toISOString().slice(0, 10);
  const totals = t('report.summary', { runs: summary.runs, cases: summary.cases.length, deep: summary.deep, lucky: summary.lucky });
  const head = [t('report.case'), t('report.runs'), t('report.miscon'), t('report.help'), t('report.time')];
  const markdown = () =>
    reportMarkdown(summary, {
      title: t('report.title'),
      date: new Date().toLocaleString(lang),
      summary: totals,
      legend: t('report.legend'),
      head,
      none: t('report.none'),
      mark: VERDICT_MARK,
    });
  return (
    <section className="task-group" aria-labelledby="profile-report">
      <h2 id="profile-report">{t('report.title')}</h2>
      <p className="muted">{t('report.lead')}</p>
      {summary.runs === 0 ? (
        <p className="muted">{t('report.empty')}</p>
      ) : (
        <>
          <p>{totals}</p>
          <div className="report-scroll">
            <table className="report-table">
              <thead>
                <tr>
                  {head.map((h, i) => (
                    <th key={h} scope="col" className={i >= 3 ? 'num' : undefined}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {summary.cases.map((c) => (
                  <tr key={`${c.section}/${c.task}`}>
                    <th scope="row">
                      <span className="muted small">{c.sectionTitle}</span>
                      <br />
                      {c.taskTitle}
                    </th>
                    <td className="report-marks">
                      {c.verdicts.map((v, i) => (
                        <span key={i} className={`report-mark v-${v}`} title={t(`fb.${v}.title`)}>
                          {VERDICT_MARK[v]}
                        </span>
                      ))}
                      <span className="sr-only">{c.verdicts.map((v) => t(`fb.${v}.title`)).join(', ')}</span>
                    </td>
                    <td>{c.misconceptions.join('; ') || <span className="muted">{t('report.none')}</span>}</td>
                    <td className="num">{c.hints + c.reveals}</td>
                    <td className="num">{clock(c.seconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">{t('report.legend')}</p>
          <p className="row-actions">
            <button type="button" className="secondary" onClick={() => download(`root-cause-report-${day}.md`, 'text/markdown', markdown())}>
              {t('report.md')}
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => download(`root-cause-report-${day}.json`, 'application/json', JSON.stringify({ summary, runs: journal }, null, 2))}
            >
              {t('report.json')}
            </button>
          </p>
        </>
      )}
    </section>
  );
}
