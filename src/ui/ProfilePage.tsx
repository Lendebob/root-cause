import { useMemo, useState, type CSSProperties } from 'react';
import { cloudEnabled, errorCode, signIn, useUser } from '../community/cloud';
import { signOutAndSave } from './profileSync';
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
 * The profile: who is here (a guest, or someone signed in with Google, learner or teacher), what
 * they have solved, their report, their settings and what is stored. Signed in, the progress is
 * kept in their profile (profileSync.ts).
 */
export function ProfilePage({ packs }: { packs: Pack[] }) {
  const { t } = useSettings();
  const user = useUser();
  const version = useStoreVersion();
  const progress = useMemo<Progress>(loadProgress, [version]);
  const journal = useMemo<Run[]>(loadJournal, [version]);
  const [error, setError] = useState('');
  const [wiping, setWiping] = useState(false);

  const teacher = typeof user === 'object' && user !== null && user.teacher ? user : null;
  const cases = packs.reduce((n, p) => n + p.levels.length, 0);
  const solved = packs.reduce((n, p) => n + p.levels.filter((l) => (progress[l.id] ?? 0) > 0).length, 0);
  const teacherSolved = Object.entries(progress).filter(([k, v]) => k.startsWith('c-') && v > 0).length;
  const stars = Object.values(progress).reduce((n, s) => n + s, 0);

  const go = async () => {
    setError('');
    try {
      await signIn();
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

  return (
    <main className="page profile">
      <PageHead title={t('profile.title')} lead={t('profile.lead')} />

      <section className="profile-card" aria-labelledby="profile-who">
        <span className="profile-avatar" aria-hidden="true">
          <Icon name={teacher ? 'teach' : 'user'} size={28} />
        </span>
        <div className="profile-who">
          <h2 id="profile-who">{teacher ? teacher.name || t('profile.teacher') : t('profile.guest')}</h2>
          <p className="muted">{teacher ? t('profile.teacherLead') : t('profile.guestLead')}</p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="profile-actions">
          {teacher ? (
            <>
              <a className="secondary" href={teachHref}>
                {t('profile.myWork')}
              </a>
              <button type="button" className="secondary" onClick={() => void signOutAndSave()}>
                {t('teach.signOut')}
              </button>
            </>
          ) : (
            cloudEnabled &&
            user !== 'loading' && (
              <button type="button" className="primary" onClick={() => void go()}>
                <Icon name="user" size={18} /> {t('profile.signIn')}
              </button>
            )
          )}
        </div>
      </section>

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

/** Saves text as a file in the browser; nothing is uploaded. */
function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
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
