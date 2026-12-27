import { useState, type CSSProperties } from 'react';
import { cloudEnabled, errorCode, signIn, signOut, useUser } from '../community/cloud';
import type { Pack } from '../engine/types';
import { disciplinesOf } from '../packs/disciplines';
import { Settings } from './Header';
import { Icon } from './Icon';
import { loadProgress, saveProgress, type Progress } from './progress';
import { playHref, teachHref } from './route';
import { useSettings } from './settings';
import { PageHead } from './Shell';
import { Meter, starsIn } from './SubjectsPage';

/**
 * The profile: who this browser is (a guest, or a teacher signed in with Google), what it has solved,
 * and what it keeps. Learners never need an account; progress lives in this browser.
 */
export function ProfilePage({ packs }: { packs: Pack[] }) {
  const { t } = useSettings();
  const user = useUser();
  const [progress, setProgress] = useState<Progress>(loadProgress);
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
    setProgress({});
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
              <a className="primary" href={teachHref}>
                {t('profile.myWork')}
              </a>
              <button type="button" className="secondary" onClick={() => void signOut()}>
                {t('teach.signOut')}
              </button>
            </>
          ) : (
            cloudEnabled &&
            user !== 'loading' && (
              <button type="button" className="secondary" onClick={() => void go()}>
                {t('profile.signIn')}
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
          <button type="button" className="secondary" disabled={stars === 0} onClick={() => setWiping(true)}>
            {t('profile.wipe')}
          </button>
        )}
      </section>
    </main>
  );
}
