import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { cloudEnabled, listRated } from '../community/cloud';
import { GRAPH_MIN_RATINGS, onGraph, type CommunityTask } from '../community/task';
import type { Verdict } from '../engine/diagnose';
import type { Pack, Sign } from '../engine/types';
import { LANGS } from '../i18n';
import { disciplinesOf, isDiscipline } from '../packs/disciplines';
import { CaseGraph } from './CaseGraph';
import type { GraphTask } from './graphLayout';
import { SignMark, VERDICT_MARK } from './ResultsPanel';
import { RichText } from './RichText';
import { playHref, sectionHref, subjectsHref, teachHref } from './route';
import { playable } from './SectionPage';
import { useSettings } from './settings';

const REPO = 'https://github.com/Lendebob/root-cause';

/** A student's model as a row of cards and signed arrows, drawn like the board. */
function MiniModel({ ids, signs, label }: { ids: string[]; signs: Sign[]; label: (id: string) => string }) {
  return (
    <div className="mini-model">
      {ids.map((id, i) => (
        // An arrow stays with the card it leaves, so a wrapped line never starts with an arrow.
        <span className="mini-step" key={id}>
          <span className="mini-card">{label(id)}</span>
          {i < signs.length && (
            <span className={`mini-arrow ${signs[i] > 0 ? 'pos' : 'neg'}`}>
              <SignMark sign={signs[i]} />
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

function StudentCard(props: {
  who: string;
  verdict: Verdict;
  title: string;
  model: ReactNode;
  predicts: ReactNode;
  children: ReactNode;
}) {
  return (
    <figure className={`student v-${props.verdict}`}>
      <figcaption className="student-who">{props.who}</figcaption>
      {props.model}
      <p className="student-predicts">{props.predicts}</p>
      <div className="student-verdict">
        <span className="verdict-mark" aria-hidden="true">
          {VERDICT_MARK[props.verdict]}
        </span>
        <strong>{props.title}</strong>
      </div>
      <div className="student-note">{props.children}</div>
    </figure>
  );
}

/** Teacher tasks that are public, rated well and still pass every check: the ones the map shows. */
function useRatedTasks(packs: Pack[]): GraphTask[] {
  const [tasks, setTasks] = useState<CommunityTask[]>([]);
  useEffect(() => {
    if (!cloudEnabled) return;
    let live = true;
    listRated(GRAPH_MIN_RATINGS)
      .then((xs) => live && setTasks(xs.filter(onGraph)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return useMemo(
    () => packs.flatMap((p) => playable(p, tasks)).map((x) => ({ id: x.id, packId: x.packId, title: x.title, keyPath: x.keyPath })),
    [packs, tasks],
  );
}

export function Landing({ packs }: { packs: Pack[] }) {
  const { t, lang } = useSettings();
  const rated = useRatedTasks(packs);
  const subjects = disciplinesOf(packs).length;
  const lake = packs.find((p) => p.id === 'lake') ?? packs[0];
  const label = (id: string) => lake.variables.find((v) => v.id === id)?.label ?? id;
  const toxic = lake.misconceptions.find((m) => m.id === 'fert-toxic');
  const cases = packs.reduce((n, p) => n + p.levels.length, 0);
  const predicts = (
    <>
      {t('land.same.predicts')} <strong>{label('fish')}</strong> <span className="effect down">{t('effect.down')}</span>
    </>
  );

  return (
    <div className="landing accented">
      <main>
        <section className="hero">
          <div className="hero-text">
            <h1>{t('land.title')}</h1>
            <p className="lead">{t('land.lead')}</p>
            <div className="hero-actions">
              <a className="primary big" href={playHref()}>
                {t('land.play')}
              </a>
              <a className="text-link" href="#how">
                {t('land.seeHow')}
              </a>
            </div>
            <p className="muted">{t('land.free')}</p>
            <dl className="stats">
              <div>
                <dd>{subjects}</dd>
                <dt>{t('land.stat.subjects')}</dt>
              </div>
              <div>
                <dd>{cases}</dd>
                <dt>{t('land.stat.cases')}</dt>
              </div>
              <div>
                <dd>{LANGS.length}</dd>
                <dt>{t('land.stat.langs')}</dt>
              </div>
            </dl>
          </div>

          <div className="hero-visual">
            <h2 className="same-title">{t('land.same.title')}</h2>
            <p className="same-lead">{t('land.same.lead')}</p>
            <StudentCard
              who={t('land.same.a')}
              verdict="lucky"
              title={t('fb.lucky.title')}
              model={<MiniModel ids={['fert', 'fish']} signs={[-1]} label={label} />}
              predicts={predicts}
            >
              {t('land.same.aNote')}{' '}
              {toxic?.question && (
                <span className="socratic">
                  <RichText text={toxic.question} />
                </span>
              )}
            </StudentCard>
            <StudentCard
              who={t('land.same.b')}
              verdict="deep"
              title={t('fb.deep.title')}
              model={<MiniModel ids={['fert', 'algae', 'decomp', 'oxygen', 'fish']} signs={[1, 1, -1, 1]} label={label} />}
              predicts={predicts}
            >
              {t('land.same.bNote')}
            </StudentCard>
          </div>
        </section>

        <section className="band" id="how">
          <h2>{t('land.how.title')}</h2>
          <ol className="steps">
            {(['1', '2', '3'] as const).map((n) => (
              <li key={n}>
                <span className="step-num" aria-hidden="true">
                  {n}
                </span>
                <h3>{t(`land.how.${n}t`)}</h3>
                <p>{t(`land.how.${n}`)}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="band">
          <h2>{t('land.verdicts.title')}</h2>
          <p className="band-lead">{t('land.verdicts.lead')}</p>
          <ul className="verdict-list">
            {(
              [
                ['deep', t('fb.deep.title'), t('land.v.deepText')],
                ['shallow', t('land.v.shallow'), t('land.v.shallowText')],
                ['lucky', t('fb.lucky.title'), t('land.v.luckyText')],
                ['wrong', t('land.v.wrong'), t('land.v.wrongText')],
              ] as const
            ).map(([v, title, text]) => (
              <li key={v} className={`v-${v}`}>
                <span className="verdict-mark" aria-hidden="true">
                  {VERDICT_MARK[v]}
                </span>
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="band" id="subjects">
          <h2>{t('land.subjects.title')}</h2>
          <p className="band-lead">{t('land.subjects.lead')}</p>
          <CaseGraph packs={packs} tasks={rated} />
          <p className="band-more">
            <a className="secondary" href={subjectsHref}>
              {t('land.subjects.all')}
            </a>
          </p>
          <div className="subject-grid">
            {packs.map((p) => (
              <article key={p.id} className="subject accented" style={{ '--accent': p.accent ?? '#19699c' } as CSSProperties}>
                <p className="subject-meta">
                  {isDiscipline(p.discipline) ? t(`discipline.${p.discipline}`) : p.subject} · {p.audience}
                </p>
                <h3>
                  <a href={sectionHref(p.id)}>{p.title}</a>
                </h3>
                <p>{p.intro}</p>
                <ol className="subject-cases">
                  {p.levels.map((l, i) => (
                    <li key={l.id}>
                      <a href={playHref(p.id, i + 1)}>{l.title}</a>
                    </li>
                  ))}
                </ol>
                <a className="secondary" href={sectionHref(p.id)}>
                  {t('land.subjects.play')}
                </a>
              </article>
            ))}
          </div>
        </section>

        <section className="band two-col" id="teachers">
          <div>
            <h2>{t('land.teachers.title')}</h2>
            <dl className="features">
              {(['1', '2', '3', '4'] as const).map((n) => (
                <div key={n}>
                  <dt>{t(`land.t.${n}t`)}</dt>
                  <dd>{t(`land.t.${n}`)}</dd>
                </div>
              ))}
            </dl>
            <a className="secondary" href={teachHref}>
              {t('land.teachers.go')}
            </a>
          </div>
          <div>
            <h2>{t('land.access.title')}</h2>
            <dl className="features">
              {(['1', '2', '3'] as const).map((n) => (
                <div key={n}>
                  <dt>{t(`land.a.${n}t`)}</dt>
                  <dd>{t(`land.a.${n}`)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="cta">
          <p>{t('land.cta')}</p>
          <a className="primary big" href={playHref()}>
            {t('land.play')}
          </a>
        </section>
      </main>

      <footer className="landing-footer">
        <p>
          {t('land.footer.made')}{' '}
          <a href={REPO} target="_blank" rel="noreferrer">
            {t('land.footer.code')}
          </a>
        </p>
        {lang !== 'en' && <p>{t('i18n.note')}</p>}
      </footer>
    </div>
  );
}
