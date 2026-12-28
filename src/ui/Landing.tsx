import { usePageHeading } from './heading';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import type { Verdict } from '../engine/diagnose';
import type { Pack, Sign } from '../engine/types';
import { LANGS } from '../i18n';
import { disciplinesOf, isDiscipline } from '../packs/disciplines';
import { LiveChain } from './LiveChain';
import { ModelMark } from './ModelMark';
import { SignMark, VERDICT_MARK } from './ResultsPanel';
import { RichText } from './RichText';
import { bestHref, bestSubjectHref, playHref, sectionHref, teachHref } from './route';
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

/** Sections of the page rise into view as they are scrolled to; with reduced motion they are simply there. */
function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const items = [...el.querySelectorAll<HTMLElement>('.rise')];
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      items.forEach((x) => x.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add('in');
          io.unobserve(e.target);
        }
      },
      { rootMargin: '0px 0px -10% 0px' },
    );
    items.forEach((x) => io.observe(x));
    return () => io.disconnect();
  }, [root]);
}

/** A figure that counts up from zero the first time it is seen. */
function CountUp({ to }: { to: number }) {
  const ref = useRef<HTMLElement>(null);
  const [n, setN] = useState(() => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? to : 0));
  useEffect(() => {
    const el = ref.current;
    if (!el || n === to) return;
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const tick = (now: number) => {
        const k = Math.min(1, (now - start) / 700);
        setN(Math.round(to * (1 - (1 - k) ** 3)));
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
    // Counts once, the first time the figure is seen.
  }, [to]);
  return <dd ref={ref}>{n}</dd>;
}

/** In-page links scroll without touching the address, which the router owns. */
const scrollTo = (id: string) => (e: { preventDefault: () => void }) => {
  e.preventDefault();
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.getElementById(id)?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
};

export function Landing({ packs }: { packs: Pack[] }) {
  const { t, lang } = useSettings();
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  usePageHeading(heading);
  useReveal(root);
  const subjects = disciplinesOf(packs);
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
    <div className="landing accented" ref={root}>
      <main>
        <section className="hero">
          <div className="hero-text">
            <p className="eyebrow">{t('land.eyebrow')}</p>
            <h1 ref={heading} tabIndex={-1}>
              {t('land.title')} <span className="hero-turn">{t('land.title2')}</span>
            </h1>
            <p className="lead">{t('land.lead')}</p>
            <div className="hero-actions">
              <a className="primary big" href={playHref()}>
                {t('land.play')}
              </a>
              <a className="secondary big" href={bestHref}>
                {t('land.all')}
              </a>
              <a className="text-link" href="#how" onClick={scrollTo('how')}>
                {t('land.seeHow')}
              </a>
            </div>
            <p className="muted">{t('land.free')}</p>
            <dl className="stats">
              <div>
                <CountUp to={subjects.length} />
                <dt>{t('land.stat.subjects')}</dt>
              </div>
              <div>
                <CountUp to={cases} />
                <dt>{t('land.stat.cases')}</dt>
              </div>
              <div>
                <CountUp to={LANGS.length} />
                <dt>{t('land.stat.langs')}</dt>
              </div>
            </dl>
          </div>
          <div className="hero-visual">
            <LiveChain packs={packs} />
          </div>
        </section>

        <section className="band two-up rise">
          <div className="same-head">
            <h2>{t('land.same.title')}</h2>
            <p className="band-lead">{t('land.same.lead')}</p>
          </div>
          <div className="same-pair">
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

        <section className="band rise" id="how">
          <h2>{t('land.how.title')}</h2>
          <ol className="steps">
            {(['1', '2', '3'] as const).map((n) => (
              <li key={n} className="rise" style={{ '--i': Number(n) } as CSSProperties}>
                <span className="step-top">
                  <span className="step-num" aria-hidden="true">
                    {n}
                  </span>
                  <StepGlyph n={n} />
                </span>
                <h3>{t(`land.how.${n}t`)}</h3>
                <p>{t(`land.how.${n}`)}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="band rise">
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
            ).map(([v, title, text], i) => (
              <li key={v} className={`v-${v} rise`} style={{ '--i': i } as CSSProperties}>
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

        <section className="band rise" id="subjects">
          <h2>{t('land.subjects.title')}</h2>
          <p className="band-lead">{t('land.subjects.lead')}</p>
          <div className="subject-strip" role="list">
            {subjects.flatMap((d) =>
              d.sections.map((p, i) => (
                <article
                  key={p.id}
                  role="listitem"
                  className="strip-card accented rise"
                  style={{ '--accent': p.accent ?? '#2453c0', '--i': i } as CSSProperties}
                >
                  <ModelMark model={p} size={44} />
                  <p className="strip-subject">{isDiscipline(d.id) ? <a href={bestSubjectHref(d.id)}>{t(`discipline.${d.id}`)}</a> : p.subject}</p>
                  <h3>
                    <a href={sectionHref(p.id)}>{p.title}</a>
                  </h3>
                  <ol className="subject-cases">
                    {p.levels.map((l, j) => (
                      <li key={l.id}>
                        <a href={playHref(p.id, j + 1)}>{l.title}</a>
                      </li>
                    ))}
                  </ol>
                </article>
              )),
            )}
          </div>
          <p className="band-more">
            <a className="secondary" href={bestHref}>
              {t('land.subjects.all')}
            </a>
          </p>
        </section>

        {/* Two groups of short cards instead of two columns of paragraphs: one line each. */}
        <section className="band rise" id="teachers">
          <h2>{t('land.teachers.title')}</h2>
          <ul className="feature-cards">
            {(['1', '2', '3', '4'] as const).map((n) => (
              <li key={n}>
                <h3>{t(`land.t.${n}t`)}</h3>
                <p>{t(`land.t.${n}`)}</p>
              </li>
            ))}
          </ul>
          <a className="secondary" href={teachHref}>
            {t('land.teachers.go')}
          </a>
          <h2 className="feature-next">{t('land.access.title')}</h2>
          <ul className="feature-cards">
            {(['1', '2', '3'] as const).map((n) => (
              <li key={n}>
                <h3>{t(`land.a.${n}t`)}</h3>
                <p>{t(`land.a.${n}`)}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="cta rise">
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

/**
 * Each step drawn in the board's own marks: two cards and a "+" arrow to build, a change running
 * along a chain to run, and the gap the game asks about to learn why.
 */
function StepGlyph({ n }: { n: '1' | '2' | '3' }) {
  return (
    <svg className="step-glyph" viewBox="0 0 132 44" width="132" height="44" aria-hidden="true">
      {n === '1' && (
        <>
          <rect className="sg-card" x="1" y="12" width="40" height="20" rx="5" />
          <rect className="sg-card" x="91" y="12" width="40" height="20" rx="5" />
          <path className="sg-pos" d="M41 22H84" />
          <path className="sg-pos-head" d="M84 17l7 5-7 5z" />
          <circle className="sg-sign sg-sign-pos" cx="62" cy="22" r="7.5" />
          <path className="sg-pos-mark" d="M58.5 22h7M62 18.5v7" />
        </>
      )}
      {n === '2' && (
        <>
          <rect className="sg-card" x="1" y="12" width="30" height="20" rx="5" />
          <rect className="sg-card" x="51" y="12" width="30" height="20" rx="5" />
          <rect className="sg-card" x="101" y="12" width="30" height="20" rx="5" />
          <path className="sg-pos" d="M31 22H45" />
          <path className="sg-pos-head" d="M45 18l6 4-6 4z" />
          <path className="sg-neg" d="M81 22H95" />
          <path className="sg-neg-head" d="M95 18l6 4-6 4z" />
          <path className="sg-pos-mark" d="M16 27v-10M12 21l4-4 4 4" />
          <path className="sg-pos-mark" d="M66 27v-10M62 21l4-4 4 4" />
          <path className="sg-neg-mark" d="M116 17v10M112 23l4 4 4-4" />
        </>
      )}
      {n === '3' && (
        <>
          <rect className="sg-card" x="1" y="12" width="40" height="20" rx="5" />
          <rect className="sg-card" x="91" y="12" width="40" height="20" rx="5" />
          <path className="sg-gap" d="M41 22H91" />
          <circle className="sg-sign sg-sign-ask" cx="66" cy="22" r="9" />
          <text className="sg-ask" x="66" y="26.5" textAnchor="middle">
            ?
          </text>
        </>
      )}
    </svg>
  );
}
