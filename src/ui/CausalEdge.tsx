import { EdgeLabelRenderer, getStraightPath, useInternalNode, type EdgeProps } from '@xyflow/react';
import type { Strength } from '../engine/types';
import type { LinkEdge } from './flowTypes';
import { floatingPoints } from './floating';
import { useLevelCtx } from './levelContext';

const WIDTH: Record<Strength, number> = { 1: 1.5, 2: 2.75, 3: 4.5 };
const STRENGTH_NAME: Record<Strength, string> = { 1: 'weak', 2: 'normal', 3: 'strong' };

export function CausalEdgeView({ id, source, target, data, selected }: EdgeProps<LinkEdge>) {
  const ctx = useLevelCtx();
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  if (!sourceNode || !targetNode || !data) return null;

  const { sx, sy, tx, ty } = floatingPoints(sourceNode, targetNode, ctx.hasReverse(source, target) ? 8 : 0);
  const [path, labelX, labelY] = getStraightPath({ sourceX: sx, sourceY: sy, targetX: tx, targetY: ty });
  const positive = data.sign > 0;

  const classes = ['rc-edge', positive ? 'pos' : 'neg'];
  if (ctx.isLinkActive(id)) classes.push('active');
  const focused = ctx.isFocusLink(id);

  const signText = positive ? 'increases' : 'decreases';
  return (
    <>
      {focused && <path d={path} className="rc-edge-halo" style={{ strokeWidth: WIDTH[data.strength] + 10 }} />}
      <path
        d={path}
        className={classes.join(' ')}
        style={{ strokeWidth: WIDTH[data.strength] }}
        markerEnd={`url(#rc-arrow-${positive ? 'pos' : 'neg'})`}
      />
      <path d={path} fill="none" stroke="transparent" strokeWidth={20} className="react-flow__edge-interaction" />
      <EdgeLabelRenderer>
        <div
          className={`edge-pill nodrag nopan${selected ? ' selected' : ''}`}
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
        >
          <button
            type="button"
            className={`sign ${positive ? 'pos' : 'neg'}`}
            onClick={() => ctx.flipSign(id)}
            title={`More cause → ${positive ? 'more' : 'less'} effect. Click to flip.`}
            aria-label={`Link ${signText}. Click to flip the sign.`}
          >
            {positive ? '+' : '−'}
          </button>
          <button
            type="button"
            className="strength"
            onClick={() => ctx.cycleStrength(id)}
            title={`Strength: ${STRENGTH_NAME[data.strength]}. Click to change.`}
            aria-label={`Strength ${STRENGTH_NAME[data.strength]}. Click to change.`}
          >
            {[1, 2, 3].map((i) => (
              <span key={i} className={`dot${i <= data.strength ? ' on' : ''}`} />
            ))}
          </button>
          {/* Always rendered so the pill keeps its width and the buttons never move under the cursor. */}
          <button
            type="button"
            className={`remove${selected ? '' : ' concealed'}`}
            onClick={() => ctx.removeLink(id)}
            aria-label="Delete link"
            title="Delete link"
            tabIndex={selected ? 0 : -1}
            aria-hidden={!selected}
          >
            ×
          </button>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

/** Arrowheads shared by all edges; markerUnits keeps them the same size for every stroke width. */
export function EdgeMarkers() {
  return (
    <svg className="rc-defs" aria-hidden="true">
      <defs>
        {(['pos', 'neg'] as const).map((kind) => (
          <marker
            key={kind}
            id={`rc-arrow-${kind}`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="13"
            markerHeight="13"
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
