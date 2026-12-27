import { Handle, Position, useConnection, type NodeProps } from '@xyflow/react';
import type { VarNode } from './flowTypes';
import { useLevelCtx } from './levelContext';
import { useSettings } from './settings';

export function VariableNodeView({ id, data }: NodeProps<VarNode>) {
  const ctx = useLevelCtx();
  const { t } = useSettings();
  // Only re-render when this card starts or stops being a possible drop target. A link drawn from
  // a card's right dot ends on a cause's effect; one drawn from its left ring ends on its cause.
  const dropAs = useConnection((c) => (c.inProgress && c.fromNode.id !== id ? c.fromHandle.type : null));
  const isDropTarget = dropAs !== null;
  const effect = ctx.effectShown(id);

  const classes = ['var-node', `role-${data.role}`];
  if (ctx.isFocusNode(id)) classes.push('focus');
  if (isDropTarget) classes.push('drop-target');

  return (
    <div className={classes.join(' ')} title={ctx.descOf(id)}>
      {data.role === 'intervention' && <div className="tag">{t('card.change')}</div>}
      {data.role === 'target' && <div className="tag">{t('card.predict')}</div>}
      <div className="label">{ctx.labelOf(id)}</div>
      {data.role === 'intervention' ? (
        <div className={`effect ${data.dir === -1 ? 'down' : 'up'}`}>{t(data.dir === -1 ? 'card.less' : 'card.more')}</div>
      ) : (
        effect && <div className={`effect ${effect} arrived`}>{t(`effect.${effect}`)}</div>
      )}

      {/* Arrows run from the right dot ("out") of a cause to the left ring ("in-knob") of its effect. */}
      <Handle id="in-knob" type="target" position={Position.Left} className="knob knob-in" title={t('card.knobIn')} />
      {isDropTarget && (
        <Handle
          id="drop"
          type={dropAs === 'target' ? 'source' : 'target'}
          position={Position.Left}
          className="handle-drop"
          isConnectableStart={false}
        />
      )}
      <Handle id="out" type="source" position={Position.Right} className="knob" title={t('card.knob')} />
    </div>
  );
}
