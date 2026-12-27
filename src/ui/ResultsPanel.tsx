import type { Verdict } from '../engine/diagnose';
import { loopKindWord } from '../engine/feedback';
import { findLoops } from '../engine/loops';
import { linkId, type CausalLink, type Level, type LoopKind, type Pack } from '../engine/types';
import type { RunState } from './flowTypes';
import { RichText } from './RichText';
import { EFFECT_TEXT } from './VariableNode';

const MARK: Record<Verdict, string> = { deep: '✓', shallow: '◐', lucky: '!', wrong: '✗' };

export function Stars({ n, total = 3, className = '' }: { n: number; total?: number; className?: string }) {
  return (
    <span className={`stars ${className}`} aria-label={`${n} of ${total} stars`}>
      {'★'.repeat(n)}
      <span className="stars-off">{'☆'.repeat(Math.max(0, total - n))}</span>
    </span>
  );
}

function HowTo() {
  return (
    <div className="howto">
      <h2>How to play</h2>
      <ol>
        <li>Add the variables you think matter.</li>
        <li>
          Drag from the dot on the right of a card onto another card to draw <em>cause → effect</em>.
        </li>
        <li>
          Click <span className="mini pos">+</span> or <span className="mini neg">−</span> on an arrow: does more of the cause
          mean more or less of the effect? The dots set how strong the effect is.
        </li>
        <li>
          Press <strong>Run model</strong>. You get the right answer for free. The game is about finding the right reason.
        </li>
      </ol>
      <div className="legend">
        <div>
          <svg width="44" height="10" aria-hidden="true">
            <line x1="2" y1="5" x2="42" y2="5" className="rc-edge pos" style={{ strokeWidth: 2.75 }} />
          </svg>
          increases
        </div>
        <div>
          <svg width="44" height="10" aria-hidden="true">
            <line x1="2" y1="5" x2="42" y2="5" className="rc-edge neg" style={{ strokeWidth: 2.75 }} />
          </svg>
          decreases
        </div>
      </div>
      <p className="muted small">Select a card or an arrow and press Delete to remove it.</p>
    </div>
  );
}

interface Props {
  pack: Pack;
  level: Level;
  run: RunState | null;
  links: CausalLink[];
  stars: number;
  onNext?: () => void;
}

export function ResultsPanel({ pack, level, run, links, stars, onNext }: Props) {
  const label = (id: string) => pack.variables.find((v) => v.id === id)?.label ?? id;

  if (!run) {
    return (
      <aside className="results">
        <HowTo />
      </aside>
    );
  }
  if (!run.done) {
    return (
      <aside className="results">
        <p className="running" aria-live="polite">
          Running your model…
        </p>
      </aside>
    );
  }

  const { diag, feedback } = run;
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
  const kindText = (kind: LoopKind) => (kind === 'R' ? 'Reinforcing' : 'Balancing');
  const linkLine = (from: string, to: string) => {
    const l = expertById.get(linkId(from, to));
    return (
      <li key={linkId(from, to)}>
        <strong>{label(from)}</strong> {l && l.sign > 0 ? 'increases' : 'decreases'} <strong>{label(to)}</strong>. {l?.why}
      </li>
    );
  };

  return (
    <aside className="results" aria-live="polite">
      <h2>What happened</h2>
      <table className="compare">
        <thead>
          <tr>
            <th />
            <th scope="col">Your model</th>
            <th scope="col">Reality</th>
          </tr>
        </thead>
        <tbody>
          {diag.targets.map((t) => (
            <tr key={t.var}>
              <th scope="row">{label(t.var)}</th>
              <td className={`effect-cell ${t.got}`}>{EFFECT_TEXT[t.got]}</td>
              <td className={`effect-cell ${t.expected}`}>{EFFECT_TEXT[t.expected]}</td>
            </tr>
          ))}
          {level.loop && (
            <tr>
              <th scope="row">Feedback loop</th>
              <td className={`loop-kind ${diag.learnerLoop?.kind ?? 'none'}`}>
                {diag.learnerLoop ? kindText(diag.learnerLoop.kind) : 'none found'}
              </td>
              <td className={`loop-kind ${level.loop.kind}`}>{kindText(level.loop.kind)}</td>
            </tr>
          )}
        </tbody>
      </table>
      <p className="muted small">The right answer is free. The game is about the reason.</p>

      <div className={`verdict v-${feedback.verdict}`}>
        <div className="verdict-head">
          <span className="verdict-mark" aria-hidden="true">
            {MARK[feedback.verdict]}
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
          <h3>Feedback loops in your model</h3>
          <ul>
            {loops.map((l) => (
              <li key={l.nodes.join('>')}>
                <span className={`loop-kind ${l.kind}`}>{l.kind === 'R' ? 'Reinforcing' : 'Balancing'}</span>{' '}
                {[...l.nodes, l.nodes[0]].map(label).join(' → ')}
              </li>
            ))}
          </ul>
        </section>
      )}

      {feedback.verdict === 'deep' ? (
        <section className="solved">
          <div className="solved-head">
            <span>Case solved</span>
            <Stars n={stars} className="big" />
          </div>
          <h3>How it really works</h3>
          <ol className="mechanism">{level.keyPath.slice(0, -1).map((from, i) => linkLine(from, level.keyPath[i + 1]))}</ol>
          {level.loop && (
            <>
              <h3>The feedback loop</h3>
              <p className="small">
                {[...loopVars, loopVars[0]].map(label).join(' → ')}: a {loopKindWord(level.loop.kind)} loop.{' '}
                {level.loop.kind === 'R'
                  ? 'Each change comes back bigger, so the process speeds itself up.'
                  : 'Each change comes back smaller, so the process holds itself back.'}
              </p>
              <ul className="mechanism">
                {loopPairs.filter(([from, to]) => !keyIds.has(linkId(from, to))).map(([from, to]) => linkLine(from, to))}
              </ul>
            </>
          )}
          {alsoTrue.length > 0 && (
            <>
              <h3>Also part of the picture</h3>
              <ul className="mechanism">
                {alsoTrue.map((l) => (
                  <li key={linkId(l.from, l.to)}>
                    <strong>{label(l.from)}</strong> {l.sign > 0 ? 'increases' : 'decreases'} <strong>{label(l.to)}</strong>
                    {l.strength === 1 ? ' (weakly)' : l.strength === 3 ? ' (strongly)' : ''}. {l.why}
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="sources small">
            Sources:{' '}
            {pack.sources.map((s, i) => (
              <span key={s.title}>
                {i > 0 && '; '}
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.title}
                  </a>
                ) : (
                  s.title
                )}
                {s.license ? ` (${s.license})` : ''}
              </span>
            ))}
          </p>
          {onNext ? (
            <button type="button" className="primary wide" onClick={onNext}>
              Next case →
            </button>
          ) : (
            <p className="all-done">You solved every case in this pack.</p>
          )}
        </section>
      ) : (
        <p className="muted small">Change your model and run it again.</p>
      )}
    </aside>
  );
}
