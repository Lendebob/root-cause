import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Pack, Sign } from '../engine/types';
import { isDiscipline } from '../packs/disciplines';
import { SignMark } from './ResultsPanel';
import { useSettings } from './settings';

// The landing page's moving picture: one real case per subject, played the way the game plays it.
// The cards come in, each arrow is drawn, a pulse runs along it, and the next card shows whether it
// grows or falls, until the prediction is reached. Then the next subject. Hovering or focusing the
// picture holds it; with reduced motion it shows the finished chain and moves only when asked.

interface Chain {
  packId: string;
  subject: string;
  title: string;
  accent: string;
  labels: string[];
  signs: Sign[];
  /** +1 grows, -1 falls, for each card; the first is the change. */
  effects: Sign[];
}

/** A case whose mechanism is three to five cards long, as a chain of signed links. */
function chainOf(pack: Pack, subject: string): Chain | null {
  const levels = [...pack.levels].filter((l) => l.keyPath.length >= 3 && l.keyPath.length <= 5);
  levels.sort((a, b) => b.keyPath.length - a.keyPath.length);
  const level = levels[0];
  if (!level) return null;
  const kp = level.keyPath;
  const signs: Sign[] = [];
  for (let i = 1; i < kp.length; i++) {
    const link = pack.links.find((l) => l.from === kp[i - 1] && l.to === kp[i]);
    if (!link) return null;
    signs.push(link.sign);
  }
  const effects: Sign[] = [level.intervention.dir];
  signs.forEach((s, i) => effects.push((effects[i] * s) as Sign));
  return {
    packId: pack.id,
    subject,
    title: level.title,
    accent: pack.accent ?? '#1c5f9e',
    labels: kp.map((v) => pack.variables.find((x) => x.id === v)?.label ?? v),
    signs,
    effects,
  };
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return reduced;
}

type Arrow = { d: string; mx: number; my: number };

export function LiveChain({ packs }: { packs: Pack[] }) {
  const { t } = useSettings();
  const chains = useMemo(
    () =>
      packs
        .map((p) => chainOf(p, isDiscipline(p.discipline) ? t(`discipline.${p.discipline}`) : p.subject))
        .filter((c): c is Chain => c !== null),
    [packs, t],
  );
  const reduced = useReducedMotion();
  const [at, setAt] = useState(0);
  const [step, setStep] = useState(0);
  const [held, setHeld] = useState(false);
  const chain = chains[at % Math.max(chains.length, 1)];
  const n = chain ? chain.signs.length : 0;
  // Step 0: the cards come in. Step k: the k-th arrow runs. Step n + 1: the verdict.
  const shown = reduced ? n + 1 : step;

  useEffect(() => {
    // A finished picture holds while it is pointed at or focused; one being drawn always finishes.
    if (reduced || !chain || (held && step > n)) return;
    const wait = step === 0 ? 1000 : step <= n ? 850 : 3400;
    const id = window.setTimeout(() => {
      if (step > n) {
        setAt((a) => (a + 1) % chains.length);
        setStep(0);
      } else {
        setStep((s) => s + 1);
      }
    }, wait);
    return () => window.clearTimeout(id);
  }, [step, held, reduced, n, chain, chains.length]);

  // Arrows run between the cards as they are laid out, so they follow any width and font.
  const stage = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLLIElement | null)[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [arrows, setArrows] = useState<Arrow[]>([]);
  useLayoutEffect(() => {
    const box = stage.current;
    if (!box) return;
    // Layout offsets, not screen boxes: the cards slide in, and a transform would skew the arrows.
    const measure = () => {
      const r = cards.current.slice(0, n + 1);
      const next: Arrow[] = [];
      for (let i = 0; i < n; i++) {
        const a = r[i];
        const b = r[i + 1];
        if (!a || !b) continue;
        const ac = a.offsetLeft + a.offsetWidth / 2;
        const bc = b.offsetLeft + b.offsetWidth / 2;
        const side = bc > ac ? 1 : -1;
        const sx = ac + (a.offsetWidth / 4) * side;
        const sy = a.offsetTop + a.offsetHeight;
        const ex = bc - (b.offsetWidth / 4) * side;
        const ey = b.offsetTop - 2;
        const dy = Math.max(ey - sy, 16) * 0.7;
        next.push({ d: `M ${sx} ${sy} C ${sx} ${sy + dy}, ${ex} ${ey - dy}, ${ex} ${ey}`, mx: (sx + ex) / 2, my: (sy + ey) / 2 });
      }
      setArrows(next);
      setSize({ w: box.clientWidth, h: box.clientHeight });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, [chain, n]);

  if (!chain) return null;
  const last = chain.labels.length - 1;
  const pick = (i: number) => {
    setAt(i);
    setStep(0);
  };

  return (
    <figure
      className="live"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <div className="live-chips" role="group" aria-label={t('land.live.pick')}>
        {chains.map((c, i) => (
          <button
            key={c.packId}
            type="button"
            className={`chip-toggle accented${i === at ? ' on' : ''}`}
            aria-pressed={i === at}
            style={{ '--accent': c.accent } as CSSProperties}
            onClick={() => pick(i)}
          >
            {c.subject}
          </button>
        ))}
      </div>

      <div
        key={`${chain.packId}/${at}`}
        className="live-stage accented"
        ref={stage}
        style={{ '--accent': chain.accent } as CSSProperties}
        aria-hidden="true"
      >
        <p className="live-case">{chain.title}</p>
        <svg className="live-arrows" width={size.w} height={size.h} viewBox={`0 0 ${size.w || 1} ${size.h || 1}`}>
          <defs>
            {arrows.map((a, i) => (
              <mask key={i} id={`live-mask-${i}`} maskUnits="userSpaceOnUse">
                <path d={a.d} className={`live-reveal${shown > i ? ' on' : ''}`} pathLength={1} />
              </mask>
            ))}
            <marker id="live-head-pos" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M0 0 10 5 0 10z" className="live-head pos" />
            </marker>
            <marker id="live-head-neg" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M0 0 10 5 0 10z" className="live-head neg" />
            </marker>
          </defs>
          {arrows.map((a, i) => (
            <path
              key={i}
              d={a.d}
              mask={`url(#live-mask-${i})`}
              className={`live-arrow ${chain.signs[i] > 0 ? 'pos' : 'neg'}`}
              markerEnd={`url(#live-head-${chain.signs[i] > 0 ? 'pos' : 'neg'})`}
            />
          ))}
        </svg>
        {arrows.map((a, i) => (
          <span key={`p${i}`} className={`live-pulse${shown === i + 1 ? ' run' : ''}${shown > i + 1 ? ' done' : ''}`} style={{ offsetPath: `path('${a.d}')` }} />
        ))}
        {arrows.map((a, i) => (
          <span
            key={`s${i}`}
            className={`live-sign ${chain.signs[i] > 0 ? 'pos' : 'neg'}${shown > i ? ' on' : ''}`}
            style={{ transform: `translate(${a.mx}px, ${a.my}px)` }}
          >
            <SignMark sign={chain.signs[i]} />
          </span>
        ))}
        <ol className="live-cards">
          {chain.labels.map((label, i) => (
            <li
              key={i}
              ref={(el) => {
                cards.current[i] = el;
              }}
              className={`live-card${i % 2 ? ' right' : ''}${i === 0 ? ' change' : ''}${i === last ? ' predict' : ''}`}
              style={{ '--i': i } as CSSProperties}
            >
              {(i === 0 || i === last) && <span className="live-role">{i === 0 ? t('card.change') : t('card.predict')}</span>}
              <span className="live-label">{label}</span>
              <span className={`effect ${chain.effects[i] > 0 ? 'up' : 'down'}${shown >= i ? ' on' : ''}`}>
                {i === 0 ? (chain.effects[0] > 0 ? t('card.more') : t('card.less')) : t(chain.effects[i] > 0 ? 'effect.up' : 'effect.down')}
              </span>
            </li>
          ))}
        </ol>
        <p className={`live-verdict${shown > n ? ' on' : ''}`}>
          <span className="verdict-mark">✓</span> {t('fb.deep.title')}
        </p>
      </div>
      <figcaption className="sr-only">
        {t('land.live.aria', { subject: chain.subject, title: chain.title, chain: chain.labels.join(' → ') })}
      </figcaption>
    </figure>
  );
}
