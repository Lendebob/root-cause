import {
  Background,
  BackgroundVariant,
  Controls,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type EdgeChangeset,
  type NodeChangeset,
  type XYPosition,
} from '@xyflow/react';
import { useCallback, useEffect, useMemo, useState, type DragEvent } from 'react';
import { diagnose } from '../engine/diagnose';
import { buildFeedback } from '../engine/feedback';
import { nextReveal, type RevealAction } from '../engine/reveal';
import { linkId, type CausalLink, type Level, type Pack, type Strength } from '../engine/types';
import { CausalEdgeView } from './CausalEdge';
import type { LinkData, LinkEdge, RunState, VarNode, VarRole } from './flowTypes';
import { LevelContext, type LevelCtx } from './levelContext';
import { ResultsPanel } from './ResultsPanel';
import { RichText } from './RichText';
import { VariableNodeView } from './VariableNode';

const STEP_MS = 650;
const DRAG_TYPE = 'application/x-rootcause-variable';
const NODE_W = 170;
const NODE_H = 64;

const nodeTypes = { variable: VariableNodeView };
const edgeTypes = { causal: CausalEdgeView };

// Free spots on the board between the intervention (left) and the targets (right).
const SLOTS: XYPosition[] = [
  { x: 250, y: 40 },
  { x: 510, y: 40 },
  { x: 250, y: 360 },
  { x: 510, y: 360 },
  { x: 380, y: 200 },
  { x: 120, y: 430 },
  { x: 640, y: 430 },
  { x: 380, y: 520 },
  { x: 120, y: -40 },
  { x: 640, y: -40 },
];

function makeNode(pack: Pack, level: Level, varId: string, position: XYPosition): VarNode {
  const v = pack.variables.find((x) => x.id === varId);
  const role: VarRole =
    varId === level.intervention.var ? 'intervention' : level.targets.some((t) => t.var === varId) ? 'target' : 'normal';
  return {
    id: varId,
    type: 'variable',
    position,
    data: { label: v?.label ?? varId, desc: v?.desc, role, dir: role === 'intervention' ? level.intervention.dir : undefined },
    deletable: role === 'normal',
  };
}

function startNodes(pack: Pack, level: Level): VarNode[] {
  const targets = level.targets.map((t) => t.var);
  return [
    makeNode(pack, level, level.intervention.var, { x: 0, y: 200 }),
    ...targets.map((v, i) => makeNode(pack, level, v, { x: 780, y: targets.length === 1 ? 200 : 60 + i * 300 })),
  ];
}

/** A free board slot; with `near`, the free slot closest to that card. */
function freeSlot(nodes: VarNode[], near?: XYPosition): XYPosition {
  const isFree = (p: XYPosition) => nodes.every((n) => Math.hypot(n.position.x - p.x, n.position.y - p.y) > 150);
  const free = SLOTS.filter(isFree);
  if (near) free.sort((a, b) => Math.hypot(a.x - near.x, a.y - near.y) - Math.hypot(b.x - near.x, b.y - near.y));
  return free[0] ?? { x: 300 + Math.round(Math.random() * 200), y: 120 + Math.round(Math.random() * 200) };
}

const newEdge = (link: CausalLink): LinkEdge => ({
  id: linkId(link.from, link.to),
  source: link.from,
  target: link.to,
  sourceHandle: 'out',
  targetHandle: 'in',
  type: 'causal',
  data: { sign: link.sign, strength: link.strength ?? 2 },
});

interface Props {
  pack: Pack;
  level: Level;
  caseNumber: number;
  stars: number;
  onAward: (stars: number) => void;
  onNext?: () => void;
}

export function LevelView(props: Props) {
  return (
    <ReactFlowProvider>
      <LevelBoard {...props} />
    </ReactFlowProvider>
  );
}

function LevelBoard({ pack, level, caseNumber, stars, onAward, onNext }: Props) {
  const initialNodes = useMemo(() => startNodes(pack, level), [pack, level]);
  const [nodes, setNodes, onNodesChangeBase] = useNodesState<VarNode>(initialNodes);
  const [edges, setEdges, onEdgesChangeBase] = useEdgesState<LinkEdge>([]);
  const [run, setRun] = useState<RunState | null>(null);
  const [hintsShown, setHintsShown] = useState(0);
  const [reveals, setReveals] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const { screenToFlowPosition, fitView } = useReactFlow();

  // After cards are placed by the game (click-to-add, revealed links), keep the whole board in view.
  const refit = useCallback(() => {
    window.setTimeout(() => void fitView({ padding: 0.3, maxZoom: 1, duration: 250 }), 60);
  }, [fitView]);

  const invalidate = useCallback(() => {
    setRun(null);
    setNotice(null);
  }, []);

  const onNodesChange = useCallback(
    (changes: NodeChangeset<VarNode>) => {
      if (changes.getByType('remove').length > 0) invalidate();
      onNodesChangeBase(changes);
    },
    [invalidate, onNodesChangeBase],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChangeset<LinkEdge>) => {
      if (changes.getByType('remove').length > 0) invalidate();
      onEdgesChangeBase(changes);
    },
    [invalidate, onEdgesChangeBase],
  );

  const links: CausalLink[] = useMemo(
    () => edges.map((e) => ({ from: e.source, to: e.target, sign: e.data?.sign ?? 1, strength: e.data?.strength ?? 2 })),
    [edges],
  );

  const addVariable = useCallback(
    (varId: string, position?: XYPosition) => {
      setNodes((ns) => (ns.some((n) => n.id === varId) ? ns : [...ns, makeNode(pack, level, varId, position ?? freeSlot(ns))]));
      if (!position) refit();
    },
    [pack, level, setNodes, refit],
  );

  const onConnect = useCallback(
    (c: Connection) => {
      if (!c.source || !c.target || c.source === c.target) return;
      const id = linkId(c.source, c.target);
      setEdges((es) => (es.some((e) => e.id === id) ? es : [...es, newEdge({ from: c.source, to: c.target, sign: 1 })]));
      invalidate();
    },
    [setEdges, invalidate],
  );

  const isValidConnection = useCallback(
    (c: LinkEdge | Connection) => c.source !== c.target && !edges.some((e) => e.source === c.source && e.target === c.target),
    [edges],
  );

  const updateLink = useCallback(
    (id: string, change: (d: LinkData) => LinkData) => {
      setEdges((es) => es.map((e) => (e.id === id && e.data ? { ...e, data: change(e.data) } : e)));
      invalidate();
    },
    [setEdges, invalidate],
  );

  const targetIds = useMemo(() => new Set(level.targets.map((t) => t.var)), [level]);

  const ctx: LevelCtx = useMemo(
    () => ({
      effectShown: (id) => {
        if (!run) return null;
        const depth = run.diag.learnerSim.depth[id];
        if (depth === undefined) return run.done && targetIds.has(id) ? 'none' : null;
        return depth <= run.step ? (run.diag.learnerSim.effects[id] ?? null) : null;
      },
      isLinkActive: (id) => {
        if (!run || run.done || !run.diag.learnerSim.activeLinks.has(id)) return false;
        const fromDepth = run.diag.learnerSim.depth[id.split('->')[0]];
        return fromDepth !== undefined && fromDepth < run.step;
      },
      isFocusNode: (id) => !!run?.done && run.feedback.focusNodes.includes(id),
      isFocusLink: (id) => !!run?.done && run.feedback.focusLinks.includes(id),
      hasReverse: (from, to) => edges.some((e) => e.source === to && e.target === from),
      flipSign: (id) => updateLink(id, (d) => ({ ...d, sign: d.sign > 0 ? -1 : 1 })),
      cycleStrength: (id) => updateLink(id, (d) => ({ ...d, strength: (d.strength === 3 ? 1 : d.strength + 1) as Strength })),
      removeLink: (id) => {
        setEdges((es) => es.filter((e) => e.id !== id));
        invalidate();
      },
    }),
    [run, edges, targetIds, updateLink, setEdges, invalidate],
  );

  // The ripple: reveal effects one step of distance at a time.
  useEffect(() => {
    if (!run || run.done) return;
    const timer = window.setTimeout(() => {
      setRun((r) => (!r ? r : r.step >= r.maxStep ? { ...r, done: true } : { ...r, step: r.step + 1 }));
    }, STEP_MS);
    return () => window.clearTimeout(timer);
  }, [run]);

  const runModel = () => {
    if (links.length === 0) {
      setNotice('Draw at least one arrow first: drag from the dot on the right of a card onto another card.');
      return;
    }
    const diag = diagnose(pack, level, links);
    const feedback = buildFeedback(pack, level, diag);
    const maxStep = Math.max(0, ...Object.values(diag.learnerSim.depth));
    setNotice(null);
    setRun({ diag, feedback, step: 0, maxStep, done: false });
    if (diag.verdict === 'deep') onAward(reveals.length > 0 ? 2 : 3);
    else if (diag.answerCorrect) onAward(1);
  };

  const resetBoard = () => {
    setNodes(initialNodes);
    setEdges([]);
    invalidate();
  };

  const hintsLeft = level.hints.length - hintsShown;
  const pendingReveal = useMemo(
    () => (hintsLeft > 0 ? null : nextReveal(pack, level, links)),
    [hintsLeft, pack, level, links],
  );

  const applyReveal = (action: RevealAction) => {
    const { link } = action;
    const id = linkId(link.from, link.to);
    if (action.kind === 'remove') {
      setEdges((es) => es.filter((e) => e.id !== id));
    } else {
      setNodes((ns) => {
        let next = ns;
        for (const v of [link.from, link.to]) {
          if (next.some((n) => n.id === v)) continue;
          const other = next.find((n) => n.id === (v === link.from ? link.to : link.from));
          next = [...next, makeNode(pack, level, v, freeSlot(next, other?.position))];
        }
        return next;
      });
      setEdges((es) => {
        const existing = es.find((e) => e.id === id);
        const data: LinkData = { sign: link.sign, strength: link.strength ?? existing?.data?.strength ?? 2 };
        return existing ? es.map((e) => (e.id === id ? { ...e, data } : e)) : [...es, newEdge({ ...link, strength: data.strength })];
      });
      refit();
    }
    setReveals((r) => [...r, action.text]);
    invalidate();
  };

  const onHint = () => {
    if (hintsLeft > 0) setHintsShown((h) => h + 1);
    else if (pendingReveal) applyReveal(pendingReveal);
  };

  const onDragOver = (e: DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const varId = e.dataTransfer.getData(DRAG_TYPE);
    if (!varId || !level.vars.includes(varId)) return;
    const p = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    addVariable(varId, { x: p.x - NODE_W / 2, y: p.y - NODE_H / 2 });
  };

  const palette = level.vars
    .filter((v) => !nodes.some((n) => n.id === v))
    .map((v) => pack.variables.find((x) => x.id === v))
    .filter((v) => v !== undefined);

  return (
    <LevelContext.Provider value={ctx}>
      <div className="workspace">
        <aside className="sidebar">
          <div className="case-label">
            Case {caseNumber} · {pack.subject}
          </div>
          <h1 className="case-heading">{level.title}</h1>
          <p className="brief">{level.brief}</p>
          <p className="question">
            <RichText text={level.question} />
          </p>

          <section className="palette">
            <h2>Variables</h2>
            {palette.length > 0 ? (
              <>
                <p className="muted small">Drag onto the board, or click to add.</p>
                <ul>
                  {palette.map((v) => (
                    <li key={v.id}>
                      <button
                        type="button"
                        className="chip"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData(DRAG_TYPE, v.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onClick={() => addVariable(v.id)}
                      >
                        <span className="chip-label">{v.label}</span>
                        {v.desc && <span className="chip-desc">{v.desc}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="muted small">All variables are on the board. Not every one of them has to matter.</p>
            )}
          </section>

          <section className="hints">
            <h2>Hints</h2>
            {hintsShown > 0 && (
              <ol>
                {level.hints.slice(0, hintsShown).map((h) => (
                  <li key={h}>
                    <RichText text={h} />
                  </li>
                ))}
              </ol>
            )}
            {reveals.map((r, i) => (
              <p className="reveal small" key={`${i}-${r}`}>
                Shown: <RichText text={r} />
              </p>
            ))}
            <button type="button" className="secondary" onClick={onHint} disabled={hintsLeft === 0 && !pendingReveal}>
              {hintsLeft > 0 ? `Get a hint (${hintsLeft} left)` : 'Show one link (costs a star)'}
            </button>
          </section>
        </aside>

        <div className="canvas">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            isValidConnection={isValidConnection}
            onDrop={onDrop}
            onDragOver={onDragOver}
            deleteKeyCode={['Backspace', 'Delete']}
            fitView
            fitViewOptions={{ padding: 0.3, maxZoom: 1 }}
            minZoom={0.4}
            maxZoom={1.6}
            connectionLineStyle={{ stroke: '#1e2428', strokeWidth: 2, strokeDasharray: '5 5' }}
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1.3} color="#d2c9b6" />
            <Controls showInteractive={false} position="bottom-left" />
            <Panel position="top-right" className="run-panel">
              {notice && (
                <div className="notice" role="status">
                  {notice}
                </div>
              )}
              <div className="run-buttons">
                <button type="button" className="secondary" onClick={resetBoard}>
                  Reset board
                </button>
                <button type="button" className="primary" onClick={runModel} disabled={!!run && !run.done}>
                  Run model
                </button>
              </div>
            </Panel>
          </ReactFlow>
        </div>

        <ResultsPanel pack={pack} level={level} run={run} links={links} stars={stars} onNext={onNext} />
      </div>
    </LevelContext.Provider>
  );
}
