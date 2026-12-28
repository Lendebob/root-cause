import { useState, type ReactNode } from 'react';
import type { Verdict } from '../engine/diagnose';
import type { Feedback } from '../engine/feedback';
import { findLoops } from '../engine/loops';
import { linkId, type CausalLink, type ExpertLink, type Level, type LoopKind, type Pack, type Sign } from '../engine/types';
import type { RunState } from './flowTypes';
import { loadProgress } from './progress';
import { RichText } from './RichText';
import { useSettings } from './settings';

export const VERDICT_MARK: Record<Verdict, string> = { deep: '✓', shallow: '◐', lucky: '!', wrong: '✗' };

export function Stars({ n, total = 3, className = '' }: { n: number; total?: number; className?: string }) {
  const { t } = useSettings();
  return (
    <span className={`stars ${className}`} role="img" aria-label={t('stars.label', { n, total })}>
      {'★'.repeat(n)}
      <span className="stars-off">{'☆'.repeat(Math.max(0, total - n))}</span>
    </span>
  );
}

/** A + or − badge, read out as "plus" or "minus". */
export function SignMark({ sign }: { sign: Sign }) {
  const { t } = useSettings();
  return (
    <>
      <span className={`mini ${sign > 0 ? 'pos' : 'neg'}`} aria-hidden="true">
        {sign > 0 ? '+' : '−'}
      </span>
      <span className="sr-only">{t(sign > 0 ? 'sign.plus' : 'sign.minus')}</span>
    </>
  );
}

function HowTo({ showStrength, hasLoop, translated, guided }: { showStrength: boolean; hasLoop: boolean; translated: boolean; guided: boolean }) {
  const { t, lang } = useSettings();
  const parts = {
    plus: <span className="mini pos">+</span>,
    minus: <span className="mini neg">−</span>,
  };
  // Open for a newcomer, unless a guided case's strip above the board already walks through the
  // same steps; once a case is solved, one line that opens it again.
  const [open] = useState(() => !guided && !Object.values(loadProgress()).some((n) => n > 0));
  return (
    <div className="howto-wrap">
      <details className="howto" open={open}>
        <summary>
          <h2>{t('howto.title')}</h2>
        </summary>
        <ol>
        <li>{t('howto.1')}</li>
        <li>{t('howto.2')}</li>
        <li>
          <RichText text={t('howto.3')} parts={parts} />
        </li>
        {showStrength && <li>{t('howto.strength')}</li>}
        <li>
          <RichText text={t('howto.4')} />
        </li>
        </ol>
      </details>
      {hasLoop && <p className="howto-bonus">{t('howto.loop')}</p>}
      <div className="legend">
        <div>
          <svg width="44" height="10" aria-hidden="true">
            <line x1="2" y1="5" x2="42" y2="5" className="rc-edge pos" style={{ strokeWidth: 2.75 }} />
          </svg>
          {t('legend.pos')}
        </div>
        <div>
          <svg width="44" height="10" aria-hidden="true">
            <line x1="2" y1="5" x2="42" y2="5" className="rc-edge neg" style={{ strokeWidth: 2.75 }} />
          </svg>
          {t('legend.neg')}
        </div>
      </div>
      <p className="muted small">{t('howto.delete')}</p>
      {/* Built-in sections are translated from English; a teacher's own section is not. */}
      {lang !== 'en' && translated && <p className="muted small i18n-note">{t('i18n.note')}</p>}
    </div>
  );
}

interface Props {
  pack: Pack;
  level: Level;
  run: RunState | null;
  feedback: Feedback | null;
  links: CausalLink[];
  stars: number;
  showStrength: boolean;
  onNext?: () => void;
  /** Shown once the case is solved: the rating buttons. */
  rate?: ReactNode;
  /** A guided first case, whose strip above the board shows the steps. */
  guided?: boolean;
}

export function ResultsPanel({ pack, level, run, feedback, links, stars, showStrength, onNext, rate, guided = false }: Props) {
  const { t } = useSettings();
  const label = (id: string) => pack.variables.find((v) => v.id === id)?.label ?? id;

  if (!run) {
    return (
      <aside className="results">
        <HowTo showStrength={showStrength} hasLoop={!!level.loop} translated={pack.sources.length > 0} guided={guided} />
      </aside>
    );
  }
  if (!run.done || !feedback) {
    return (
      <aside className="results">
        <p className="running" aria-live="polite">
          {t('res.running')}
        </p>
      </aside>
    );
  }

  const { diag } = run;
  const loops = findLoops(links);
  const expertById = new Map(pack.links.map((l) => [linkId(l.from, l.to), l]));
  const keyIds = new Set(level.keyPath.slice(0, -1).map((from, i) => linkId(from, level.keyPath[i + 1])));
  const loopVars = level.loop?.vars ?? [];
  const loopPairs = loopVars.map((from, i) => [from, loopVars[(i + 1) % loopVars.length]] as const);
  const loopIds = new Set(loopPairs.map(([from, to]) => linkId(from, to)));
  const vars = new Set(level.vars);
  const alsoTrue = pack.links.filter((l) => {
    const id = linkId(l.from, l.to);
    return vars.has(l.from) && vars.has(l.to) && !keyIds.has(id) && !loopIds.has(id);
  });
  const kindText = (kind: LoopKind) => t(kind === 'R' ? 'loop.R' : 'loop.B');
  const arrow = (ids: string[]) => ids.map(label).join(' → ');
  const linkLine = (l: ExpertLink | undefined, from: string, to: string) => (
    <li key={linkId(from, to)}>
      <strong>{label(from)}</strong> → <strong>{label(to)}</strong> {l && <SignMark sign={l.sign} />}
      {l?.strength === 1 && <span className="strength-tag">{t('strength.1')}</span>}
      {l?.strength === 3 && <span className="strength-tag">{t('strength.3')}</span>} {l?.why}
    </li>
  );

  return (
    <aside className="results" aria-live="polite">
      <h2>{t('res.whatHappened')}</h2>
      <table className="compare">
        <thead>
          <tr>
            <th />
            <th scope="col">{t('res.yourModel')}</th>
            <th scope="col">{t('res.reality')}</th>
          </tr>
        </thead>
        <tbody>
          {diag.targets.map((x) => (
            <tr key={x.var}>
              <th scope="row">{label(x.var)}</th>
              <td className={`effect-cell ${x.got}`}>{t(`effect.${x.got}`)}</td>
              <td className={`effect-cell ${x.expected}`}>{t(`effect.${x.expected}`)}</td>
            </tr>
          ))}
          {level.loop && (
            <tr>
              <th scope="row">{t('res.loopRow')}</th>
              <td className={`loop-kind ${diag.learnerLoop?.kind ?? 'none'}`}>
                {diag.learnerLoop ? kindText(diag.learnerLoop.kind) : t('res.noLoop')}
              </td>
              <td className={`loop-kind ${level.loop.kind}`}>{kindText(level.loop.kind)}</td>
            </tr>
          )}
        </tbody>
      </table>
      <p className="muted small">{t('res.free')}</p>

      <div className={`verdict v-${feedback.verdict}`}>
        <div className="verdict-head">
          <span className="verdict-mark" aria-hidden="true">
            {VERDICT_MARK[feedback.verdict]}
          </span>
          <h3>{feedback.title}</h3>
        </div>
        <p>
          <RichText text={feedback.message} />
        </p>
        {feedback.question && (
          <p className="socratic">
            <RichText text={feedback.question} />
          </p>
        )}
        {feedback.notes.map((n) => (
          <p className="note small" key={n}>
            <RichText text={n} />
          </p>
        ))}
      </div>

      {loops.length > 0 && (
        <section className="loops">
          <h3>{t('res.loopsTitle')}</h3>
          <ul>
            {loops.map((l) => (
              <li key={l.nodes.join('>')}>
                <span className={`loop-kind ${l.kind}`}>{kindText(l.kind)}</span> {arrow([...l.nodes, l.nodes[0]])}
              </li>
            ))}
          </ul>
        </section>
      )}

      {feedback.verdict === 'deep' ? (
        <section className="solved">
          <div className="solved-head">
            <span>{t('res.solved')}</span>
            <Stars n={stars} className="big" />
          </div>
          {feedback.bonus && (
            <div className={`bonus${feedback.bonus.found ? ' found' : ''}`}>
              <h3>
                <span className="bonus-star" aria-hidden="true">
                  {feedback.bonus.found ? '★' : '☆'}
                </span>
                {t('res.bonus.title')}
              </h3>
              <p>
                <RichText text={feedback.bonus.message} />
              </p>
              {feedback.bonus.question && (
                <p className="socratic">
                  <RichText text={feedback.bonus.question} />
                </p>
              )}
            </div>
          )}
          <h3>{t('res.how')}</h3>
          <ol className="mechanism">
            {level.keyPath.slice(0, -1).map((from, i) => {
              const to = level.keyPath[i + 1];
              return linkLine(expertById.get(linkId(from, to)), from, to);
            })}
          </ol>
          {/* The loop is explained once it is found, so that the bonus is still there to find. */}
          {level.loop && feedback.bonus?.found && (
            <>
              <h3>{t('res.loopTitle')}</h3>
              <p className="small">
                <strong>{arrow([...loopVars, loopVars[0]])}</strong>. {t(level.loop.kind === 'R' ? 'res.loopR' : 'res.loopB')}
              </p>
              <ul className="mechanism">
                {loopPairs
                  .filter(([from, to]) => !keyIds.has(linkId(from, to)))
                  .map(([from, to]) => linkLine(expertById.get(linkId(from, to)), from, to))}
              </ul>
            </>
          )}
          {alsoTrue.length > 0 && (
            <>
              <h3>{t('res.also')}</h3>
              <ul className="mechanism">{alsoTrue.map((l) => linkLine(l, l.from, l.to))}</ul>
            </>
          )}
          {pack.sources.length > 0 && (
          <p className="sources small">
            {t('res.sources')}{' '}
            {pack.sources.map((s, i) => (
              <span key={s.title}>
                {i > 0 && '; '}
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noreferrer" lang="en">
                    {s.title}
                  </a>
                ) : (
                  s.title
                )}
                {s.license ? ` (${s.license})` : ''}
              </span>
            ))}
          </p>
          )}
          {rate}
          {onNext ? (
            <button type="button" className="primary wide" onClick={onNext}>
              {t('res.next')}
            </button>
          ) : (
            <p className="all-done">{t('res.allDone')}</p>
          )}
        </section>
      ) : (
        <p className="muted small">{t('res.tryAgain')}</p>
      )}
    </aside>
  );
}
