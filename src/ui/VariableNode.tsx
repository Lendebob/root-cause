import { Handle, Position, useConnection, type NodeProps } from '@xyflow/react';
import type { Effect } from '../engine/types';
import type { VarNode } from './flowTypes';
import { useLevelCtx } from './levelContext';

export const EFFECT_TEXT: Record<Effect, string> = {
  up: '↑ rises',
  down: '↓ falls',
  mixed: '? both ways',
  none: '– no change',
};

export function VariableNodeView({ id, data }: NodeProps<VarNode>) {
  const ctx = useLevelCtx();
  // Only re-render when this card starts or stops being a possible drop target.
  const isDropTarget = useConnection((c) => c.inProgress && c.fromNode.id !== id);
  const effect = ctx.effectShown(id);

  const classes = ['var-node', `role-${data.role}`];
  if (ctx.isFocusNode(id)) classes.push('focus');
  if (isDropTarget) classes.push('drop-target');

  return (
    <div className={classes.join(' ')} title={data.desc}>
      {data.role === 'intervention' && <div className="tag">You change this</div>}
      {data.role === 'target' && <div className="tag">Predict this</div>}
      <div className="label">{data.label}</div>
      {data.role === 'intervention' ? (
        <div className={`effect ${data.dir === -1 ? 'down' : 'up'}`}>{data.dir === -1 ? '↓ less' : '↑ more'}</div>
      ) : (
        effect && <div className={`effect ${effect} arrived`}>{EFFECT_TEXT[effect]}</div>
      )}

      {/* Edges attach to "in"/"out"; their drawing is computed from the card borders. */}
      <Handle id="in" type="target" position={Position.Left} className="handle-in" isConnectable={false} />
      {isDropTarget && (
        <Handle id="drop" type="target" position={Position.Left} className="handle-drop" isConnectableStart={false} />
      )}
      <Handle
        id="out"
        type="source"
        position={Position.Right}
        className="knob"
        title="Drag to another card to draw a cause → effect arrow"
      />
    </div>
  );
}
