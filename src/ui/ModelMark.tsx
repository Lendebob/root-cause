import type { Sign } from '../engine/types';
import { useSettings } from './settings';

interface Model {
  variables: { id: string }[];
  links: { from: string; to: string; sign: Sign }[];
}

/**
 * A section's model at a glance: its variables on a ring and its links as arcs, solid where more
 * makes more and dashed where more makes less, the same way the board draws them. It names no
 * variable, so it gives no case away, and no two sections look alike.
 */
export function ModelMark({ model, size = 56, labelled = false }: { model: Model; size?: number; labelled?: boolean }) {
  const { t } = useSettings();
  const n = model.variables.length;
  if (n < 2) return null;
  const C = 50;
  const R = 40;
  const at = new Map(
    model.variables.map((v, i) => {
      const a = -Math.PI / 2 + (i / n) * 2 * Math.PI;
      return [v.id, [C + R * Math.cos(a), C + R * Math.sin(a)] as const];
    }),
  );
  const links = model.links.filter((l) => at.has(l.from) && at.has(l.to) && l.from !== l.to);
  const label = t('model.mark', { vars: n, links: links.length });
  return (
    <svg
      className="model-mark"
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role={labelled ? 'img' : undefined}
      aria-label={labelled ? label : undefined}
      aria-hidden={labelled ? undefined : true}
    >
      {labelled && <title>{label}</title>}
      <circle className="mm-ring" cx={C} cy={C} r={R} />
      {links.map((l) => {
        const [ax, ay] = at.get(l.from)!;
        const [bx, by] = at.get(l.to)!;
        // Each arc bends toward the centre, so links between neighbours stay off the ring.
        const qx = (ax + bx) / 2 + (C - (ax + bx) / 2) * 0.5;
        const qy = (ay + by) / 2 + (C - (ay + by) / 2) * 0.5;
        return <path key={`${l.from}>${l.to}`} className={l.sign > 0 ? 'mm-pos' : 'mm-neg'} d={`M${ax} ${ay}Q${qx} ${qy} ${bx} ${by}`} />;
      })}
      {[...at.values()].map(([x, y], i) => (
        <circle key={i} className="mm-node" cx={x} cy={y} r={5.5} />
      ))}
    </svg>
  );
}
