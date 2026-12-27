import { EdgeLabelRenderer, useInternalNode, type EdgeProps } from '@xyflow/react';
import type { Strength } from '../engine/types';
import type { LinkEdge } from './flowTypes';
import { edgeCurve } from './edgePath';
import { useLevelCtx } from './levelContext';
import { useSettings } from './settings';

const WIDTH: Record<Strength, number> = { 1: 1.5, 2: 2.75, 3: 4.5 };
/** Stroke widths grow with the theme (thicker lines in high contrast). */
const stroke = (px: number) => `calc(${px}px * var(--edge-scale, 1))`;

export function CausalEdgeView({ id, source, target, sourceX, sourceY, targetX, targetY, data, selected }: EdgeProps<LinkEdge>) {
  const ctx = useLevelCtx();
  const { t } = useSettings();
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  if (!sourceNode || !targetNode || !data) return null;

  // From the cause's right dot to the effect's left ring (the handles "out" and "in-knob").
  const [sx, sy, tx, ty] = [sourceX, sourceY, targetX, targetY];
  const clearance = Math.max(sourceNode.measured.height ?? 0, targetNode.measured.height ?? 0) / 2;
  const { path, labelX, labelY } = edgeCurve({ sx, sy, tx, ty, clearance });
  const positive = data.sign > 0;
  const pending = !!data.pending;
  const kind = pending ? 'pending' : positive ? 'pos' : 'neg';
  // Between cards that stand close together the full pill would cover them: keep only the sign.
  const compact = Math.hypot(tx - sx, ty - sy) < 96;

  const classes = ['rc-edge', kind];
  if (ctx.isLinkActive(id)) classes.push('active');
  const focused = ctx.isFocusLink(id);
  const ends = { from: ctx.labelOf(source), to: ctx.labelOf(target) };
  const strengthName = t(`strength.${data.strength}`);

  return (
    <>
      {focused && <path d={path} className="rc-edge-halo" style={{ strokeWidth: `calc(${stroke(WIDTH[data.strength])} + 10px)` }} />}
      <path
        d={path}
        className={classes.join(' ')}
        style={{ strokeWidth: stroke(WIDTH[data.strength]) }}
        markerEnd={`url(#rc-arrow-${kind})`}
      />
      <path d={path} fill="none" stroke="transparent" strokeWidth={20} className="react-flow__edge-interaction" />
      <EdgeLabelRenderer>
        <div
          className={`edge-pill nodrag nopan${selected ? ' selected' : ''}${compact && !selected ? ' compact' : ''}`}
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
        >
          {pending ? (
            <button
              type="button"
              className="sign pending"
              onClick={() => ctx.askSign(id)}
              title={t('edge.pending', ends)}
              aria-label={t('edge.pending', ends)}
            >
              ?
            </button>
          ) : (
            <button
              type="button"
              className={`sign ${kind}`}
              onClick={() => ctx.flipSign(id)}
              title={t(positive ? 'edge.titlePos' : 'edge.titleNeg')}
              aria-label={t('edge.signAria', { ...ends, sign: t(positive ? 'sign.plus' : 'sign.minus') })}
            >
              {positive ? '+' : '−'}
            </button>
          )}
          {ctx.showStrength && !pending && (
            <button
              type="button"
              className="strength"
              onClick={() => ctx.cycleStrength(id)}
              title={t('edge.strengthTitle', { s: strengthName })}
              aria-label={t('links.strength', { ...ends, s: strengthName })}
            >
              {[1, 2, 3].map((i) => (
                <span key={i} className={`dot${i <= data.strength ? ' on' : ''}`} />
              ))}
            </button>
          )}
          {/* Always rendered so the pill keeps its width; shown on hover, focus or selection. */}
          <button
            type="button"
            className={`remove${selected ? '' : ' concealed'}`}
            onClick={() => ctx.removeLink(id)}
            aria-label={t('links.delete', ends)}
            title={t('edge.delete')}
          >
            ×
          </button>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

/** Arrowheads shared by all edges; markerUnits keeps them the same size for every stroke width. */
export function EdgeMarkers({ scale = 1 }: { scale?: number }) {
  const size = 13 * scale;
  return (
    <svg className="rc-defs" aria-hidden="true">
      <defs>
        {(['pos', 'neg', 'pending'] as const).map((kind) => (
          <marker
            key={kind}
            id={`rc-arrow-${kind}`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth={size}
            markerHeight={size}
            markerUnits="userSpaceOnUse"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" className={`rc-arrowhead ${kind}`} />
          </marker>
        ))}
      </defs>
    </svg>
  );
}
