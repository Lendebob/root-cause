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
  type FitViewOptions,
  type NodeChangeset,
  type XYPosition,
} from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { usePageHeading } from './heading';
import { Icon } from './Icon';
import { diagnose, needsStrength, starsFor } from '../engine/diagnose';
import { buildFeedback } from '../engine/feedback';
import { nextReveal, revealKey, revealText, type RevealAction } from '../engine/reveal';
import { simulate } from '../engine/simulate';
import { linkId, type CausalLink, type Level, type Pack, type Sign, type Strength } from '../engine/types';
import type { MsgKey } from '../i18n';
import { CausalEdgeView } from './CausalEdge';
import { logRun } from './journal';
import type { LinkData, LinkEdge, RunState, VarNode, VarRole } from './flowTypes';
import { LevelContext, type LevelCtx } from './levelContext';
import { ResultsPanel } from './ResultsPanel';
import { MaterialList, materialsOf } from './Materials';
import { RichText } from './RichText';
import { useSettings } from './settings';
import { VariableNodeView } from './VariableNode';

const STEP_MS = 650;
const DRAG_TYPE = 'application/x-rootcause-variable';
const NODE_H = 64;

/** The high-contrast theme has larger cards, so the board is laid out wider and taller too. */
interface Layout {
  nodeW: number;
  nodeH: number;
  sx: number;
  sy: number;
}
const NORMAL: Layout = { nodeW: 170, nodeH: 96, sx: 1, sy: 1 };
const WIDE: Layout = { nodeW: 220, nodeH: 128, sx: 1.12, sy: 1.15 };
const at = (L: Layout, x: number, y: number): XYPosition => ({ x: x * L.sx, y: y * L.sy });

/** Fitting the board: React Flow reads a bare number as pixels, so the margins are explicit.
 *  They keep cards clear of the buttons above and the link builder below. */
const FIT: FitViewOptions = { padding: { top: '72px', bottom: '96px', x: '32px' }, maxZoom: 1 };
/** On a phone in the large-text theme the two buttons above the board wrap to two lines. */
const FIT_TALL_BUTTONS: FitViewOptions = { ...FIT, padding: { top: '112px', bottom: '104px', x: '24px' } };

const nodeTypes = { variable: VariableNodeView };
const edgeTypes = { causal: CausalEdgeView };

// The intervention starts at the left of the middle row and the targets at its right. The board is
// kept narrow so that cards stay readable on a 1280-pixel laptop; rows are far enough apart for cards
// in neighbouring rows never to overlap.
const TARGET_X = 560;
const SLOTS: XYPosition[] = [
  { x: 140, y: 40 },
  { x: 420, y: 40 },
  { x: 140, y: 360 },
  { x: 420, y: 360 },
  { x: 280, y: 200 },
  { x: 0, y: -120 },
  { x: 280, y: -120 },
  { x: 560, y: -120 },
  { x: 0, y: 520 },
  { x: 280, y: 520 },
  { x: 560, y: 520 },
];

// A phone gets a tall board instead: two columns, the change at the top, the predictions at the
// bottom and the free places in rows between them, so cards keep a readable size.
const P_COL = [0, 240];
const P_MID = 120;
const P_BOTTOM = 560;
const P_SLOTS: XYPosition[] = [140, 280, 420, 700, 840, 980].flatMap((y) => P_COL.map((x) => ({ x, y })));
const narrowScreen = () => typeof matchMedia !== 'undefined' && matchMedia('(max-width: 640px)').matches;

const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function makeNode(level: Level, varId: string, position: XYPosition): VarNode {
  const role: VarRole =
    varId === level.intervention.var ? 'intervention' : level.targets.some((t) => t.var === varId) ? 'target' : 'normal';
  return {
    id: varId,
    type: 'variable',
    position,
    data: { role, dir: role === 'intervention' ? level.intervention.dir : undefined },
    deletable: role === 'normal',
  };
}

function startNodes(level: Level, L: Layout, guided: boolean, portrait: boolean): VarNode[] {
  const targets = level.targets.map((t) => t.var);
  if (portrait) {
    // A guided case's mechanism zigzags down the two columns, two cards a row, and the predictions
    // sit in the row after it; an open case leaves the rows between free for the learner.
    const middle = guided ? level.keyPath.filter((v) => v !== level.intervention.var && !targets.includes(v)) : [];
    const bottom = guided ? 140 * (Math.ceil(middle.length / 2) + 1) : P_BOTTOM;
    return [
      makeNode(level, level.intervention.var, at(L, P_MID, 0)),
      ...middle.map((v, i) => makeNode(level, v, at(L, P_COL[i % 2], 140 * (Math.floor(i / 2) + 1)))),
      ...targets.map((v, i) => makeNode(level, v, at(L, targets.length === 1 ? P_MID : P_COL[i % 2], bottom + Math.floor(i / 2) * 140))),
    ];
  }
  const nodes = [
    makeNode(level, level.intervention.var, at(L, 0, 200)),
    ...targets.map((v, i) => makeNode(level, v, at(L, TARGET_X, targets.length === 1 ? 200 : 40 + i * 320))),
  ];
  if (!guided) return nodes;
  // A guided case starts with the cards of its mechanism on the board, left to right in their order,
  // above and below the middle row in turn so that the arrows between them stay long enough to read.
  const middle = level.keyPath.filter((v) => !nodes.some((n) => n.id === v));
  middle.forEach((v, i) => {
    const y = middle.length === 1 ? 200 : i % 2 === 0 ? 20 : 380;
    nodes.push(makeNode(level, v, at(L, (TARGET_X * (i + 1)) / (middle.length + 1), y)));
  });
  return nodes;
}

/** A free board slot; with `near`, the free slot closest to that card. */
function freeSlot(nodes: VarNode[], L: Layout, portrait: boolean, near?: XYPosition): XYPosition {
  const clear = (p: XYPosition, n: VarNode) =>
    Math.abs(n.position.x - p.x) >= L.nodeW + 24 || Math.abs(n.position.y - p.y) >= L.nodeH + 24;
  const free = (portrait ? P_SLOTS : SLOTS).map((p) => at(L, p.x, p.y)).filter((p) => nodes.every((n) => clear(p, n)));
  if (near) free.sort((a, b) => Math.hypot(a.x - near.x, a.y - near.y) - Math.hypot(b.x - near.x, b.y - near.y));
  // Every slot taken: start a new row under the lowest card.
  const lowest = Math.max(...nodes.map((n) => n.position.y));
  return free[0] ?? { x: at(L, portrait ? P_MID : TARGET_X / 2, 0).x, y: lowest + L.nodeH + 40 };
}

const newEdge = (link: CausalLink, pending = false): LinkEdge => ({
  id: linkId(link.from, link.to),
  source: link.from,
  target: link.to,
  sourceHandle: 'out',
  targetHandle: 'in-knob',
  type: 'causal',
  data: { sign: link.sign, strength: link.strength ?? 2, pending },
});

/** Focus without letting the browser scroll the board under the cards. */
const focusQuietly = (el: HTMLElement | null | undefined) => el?.focus({ preventScroll: true });

interface Props {
  pack: Pack;
  level: Level;
  caseNumber: number;
  stars: number;
  /** The first case of a subject: its cards are already placed and a strip walks through the steps. */
  guided: boolean;
  onAward: (stars: number) => void;
  onNext?: () => void;
  /** Replaces "Case n · subject", for a teacher's task. */
  caseLabel?: string;
  /** The language of the case's own text when it differs from the page's (a teacher's task). */
  textLang?: string;
  /** Shown under the results once the case is solved: the rating buttons. */
  rate?: ReactNode;
  /** Who wrote a teacher's task, kept with each run for the learner's report. */
  author?: string;
}

export function LevelView(props: Props) {
  return (
    <ReactFlowProvider>
      <LevelBoard {...props} />
    </ReactFlowProvider>
  );
}

function LevelBoard({ pack, level, caseNumber, stars, guided, onAward, onNext, caseLabel, textLang, rate, author }: Props) {
  const { t, theme } = useSettings();
  const layout = theme === 'contrast' ? WIDE : NORMAL;
  // Chosen once per case: turning the phone mid-case keeps the cards where the learner put them.
  const [portrait] = useState(narrowScreen);
  const initialNodes = useMemo(() => startNodes(level, layout, guided, portrait), [level, layout, guided, portrait]);
  const [nodes, setNodes, onNodesChangeBase] = useNodesState<VarNode>(initialNodes);
  const [edges, setEdges, onEdgesChangeBase] = useEdgesState<LinkEdge>([]);
  const [run, setRun] = useState<RunState | null>(null);
  const [hintsShown, setHintsShown] = useState(0);
  const [reveals, setReveals] = useState<RevealAction[]>([]);
  /** When the case was opened, for the time in the session report. */
  const [openedAt] = useState(() => Date.now());
  const [notice, setNotice] = useState<MsgKey | null>(null);
  /** The new arrow whose direction is being asked. */
  const [asking, setAsking] = useState<string | null>(null);
  const [builderOpen, setBuilderOpen] = useState(false);
  /** Where the keyboard focus goes back to once the direction is chosen. */
  const returnFocus = useRef<HTMLElement | null>(null);
  const builderToggle = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  usePageHeading(heading, level.title);
  const { screenToFlowPosition, fitView } = useReactFlow();
  const showStrength = useMemo(() => needsStrength(pack, level), [pack, level]);

  const labelOf = useCallback((id: string) => pack.variables.find((v) => v.id === id)?.label ?? id, [pack]);
  const descOf = useCallback((id: string) => pack.variables.find((v) => v.id === id)?.desc, [pack]);

  // After cards are placed by the game (click-to-add, revealed links), keep the whole board in view.
  const fit = portrait && theme === 'contrast' ? FIT_TALL_BUTTONS : FIT;
  const refit = useCallback(() => {
    window.setTimeout(() => void fitView({ ...fit, duration: reducedMotion() ? 0 : 250 }), 60);
  }, [fitView, fit]);

  // Cards change size with the theme: keep the board in view after a switch.
  const shownTheme = useRef(theme);
  useEffect(() => {
    if (shownTheme.current === theme) return;
    shownTheme.current = theme;
    refit();
  }, [theme, refit]);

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

  // An arrow still asking for its direction is not part of the model yet.
  const links: CausalLink[] = useMemo(
    () =>
      edges
        .filter((e) => !e.data?.pending)
        .map((e) => ({ from: e.source, to: e.target, sign: e.data?.sign ?? 1, strength: e.data?.strength ?? 2 })),
    [edges],
  );
  const askingEdge = edges.find((e) => e.id === asking && e.data?.pending);

  const addVariable = useCallback(
    (varId: string, position?: XYPosition) => {
      setNodes((ns) => (ns.some((n) => n.id === varId) ? ns : [...ns, makeNode(level, varId, position ?? freeSlot(ns, layout, portrait))]));
      if (!position) refit();
    },
    [level, layout, portrait, setNodes, refit],
  );

  const ask = useCallback((id: string, focusAfter?: HTMLElement | null) => {
    const active = document.activeElement;
    returnFocus.current = focusAfter ?? (active instanceof HTMLElement ? active : null);
    setAsking(id);
  }, []);

  /** Draws an arrow that first asks which way it works; false if that link is already on the board. */
  const addLink = useCallback(
    (from: string, to: string, focusAfter?: HTMLElement | null) => {
      if (from === to || edges.some((e) => e.source === from && e.target === to)) return false;
      setEdges((es) => [...es, newEdge({ from, to, sign: 1 }, true)]);
      ask(linkId(from, to), focusAfter);
      invalidate();
      return true;
    },
    [edges, setEdges, ask, invalidate],
  );

  const endAsk = useCallback(() => {
    setAsking(null);
    const el = returnFocus.current;
    returnFocus.current = null;
    if (el?.isConnected) window.setTimeout(() => focusQuietly(el), 0);
  }, []);

  const chooseSign = useCallback(
    (id: string, sign: Sign) => {
      setEdges((es) => es.map((e) => (e.id === id && e.data ? { ...e, data: { ...e.data, sign, pending: false } } : e)));
      invalidate();
      endAsk();
    },
    [setEdges, invalidate, endAsk],
  );

  const cancelAsk = useCallback(
    (id: string) => {
      setEdges((es) => es.filter((e) => !(e.id === id && e.data?.pending)));
      endAsk();
    },
    [setEdges, endAsk],
  );

  const onConnect = useCallback((c: Connection) => void (c.source && c.target && addLink(c.source, c.target)), [addLink]);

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

  // Words are built at render time, so a run's feedback follows a change of language.
  const feedback = useMemo(() => (run ? buildFeedback(pack, level, run.diag, t) : null), [run, pack, level, t]);
  const targetIds = useMemo(() => new Set(level.targets.map((x) => x.var)), [level]);

  const ctx: LevelCtx = useMemo(
    () => ({
      labelOf,
      descOf,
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
      isFocusNode: (id) => !!run?.done && !!feedback?.focusNodes.includes(id),
      isFocusLink: (id) => !!run?.done && !!feedback?.focusLinks.includes(id),
      showStrength,
      askSign: (id) => ask(id),
      flipSign: (id) => updateLink(id, (d) => ({ ...d, sign: d.sign > 0 ? -1 : 1 })),
      cycleStrength: (id) => updateLink(id, (d) => ({ ...d, strength: (d.strength === 3 ? 1 : d.strength + 1) as Strength })),
      removeLink: (id) => {
        setEdges((es) => es.filter((e) => e.id !== id));
        invalidate();
      },
    }),
    [labelOf, descOf, run, feedback, edges, targetIds, showStrength, ask, updateLink, setEdges, invalidate],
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
    const unasked = edges.find((e) => e.data?.pending);
    if (unasked) {
      setNotice('level.needSign');
      ask(unasked.id);
      return;
    }
    if (links.length === 0) {
      setNotice('level.needLink');
      return;
    }
    const diag = diagnose(pack, level, links);
    const maxStep = Math.max(0, ...Object.values(diag.learnerSim.depth));
    setNotice(null);
    setRun({ diag, step: 0, maxStep, done: false });
    logRun({
      at: new Date().toISOString(),
      section: pack.id,
      sectionTitle: pack.title,
      task: level.id,
      taskTitle: level.title,
      verdict: diag.verdict,
      misconceptions: diag.misconceptions.map((m) => ({ id: m.id, name: m.name })),
      hints: hintsShown,
      reveals: reveals.length,
      seconds: Math.round((Date.now() - openedAt) / 1000),
      ...(author ? { author } : {}),
    });
    const earned = starsFor(level, diag, reveals.length > 0);
    if (earned > 0) onAward(earned);
  };

  // The guide of a first case follows the board: 1 draw an arrow, 2 choose its direction,
  // 3 reach the target, 4 run; 5 when the run is over.
  const coachStep = useMemo(() => {
    if (!guided) return 0;
    if (run?.done) return 5;
    if (edges.length === 0) return 1;
    if (edges.some((e) => e.data?.pending)) return 2;
    const sim = simulate(links, level.intervention);
    return level.targets.every((x) => sim.effects[x.var] !== undefined) ? 4 : 3;
  }, [guided, run, edges, links, level]);

  const closeBuilder = () => {
    setBuilderOpen(false);
    window.setTimeout(() => focusQuietly(builderToggle.current), 0);
  };

  // Hints and shown links stay: they are still true after the board is cleared.
  const resetBoard = () => {
    setNodes(initialNodes);
    setEdges([]);
    setAsking(null);
    invalidate();
  };

  const hintsLeft = level.hints.length - hintsShown;
  // The task's own materials, then its teacher's section's, then the built-in section's sources.
  const materials = useMemo(() => materialsOf(level.materials, [...(pack.materials ?? []), ...pack.sources]), [level.materials, pack.materials, pack.sources]);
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
          next = [...next, makeNode(level, v, freeSlot(next, layout, portrait, other?.position))];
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
    // The same link can be shown again after the learner removed it: list it once.
    setReveals((r) => (r.some((x) => revealKey(x) === revealKey(action)) ? r : [...r, action]));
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
    addVariable(varId, { x: p.x - layout.nodeW / 2, y: p.y - NODE_H / 2 });
  };

  const palette = level.vars
    .filter((v) => !nodes.some((n) => n.id === v))
    .map((v) => pack.variables.find((x) => x.id === v))
    .filter((v) => v !== undefined);

  return (
    <LevelContext.Provider value={ctx}>
      <main className="workspace">
        <aside className="sidebar">
          <div className="case-label">{caseLabel ?? t('level.caseOf', { n: caseNumber, subject: pack.subject })}</div>
          <div lang={textLang}>
            <h1 className="case-heading" ref={heading} tabIndex={-1}>
              {level.title}
            </h1>
            <p className="brief">{level.brief}</p>
            <p className="question">
              <RichText text={level.question} />
            </p>
          </div>

          <section className="palette">
            <h2>{t('level.variables')}</h2>
            {palette.length > 0 ? (
              <>
                <p className="muted small">{t('level.dragHint')}</p>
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
                        <span className="chip-add" aria-hidden="true">
                          <Icon name="plus" size={14} />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="muted small">{t('level.allPlaced')}</p>
            )}
          </section>

          <section className="hints">
            <h2>{t('level.hints')}</h2>
            {hintsShown > 0 && (
              <ol>
                {level.hints.slice(0, hintsShown).map((h) => (
                  <li key={h}>
                    <RichText text={h} />
                  </li>
                ))}
              </ol>
            )}
            {reveals.map((r) => (
              <p className="reveal small" key={revealKey(r)}>
                {t('level.shown')} <RichText text={revealText(pack, r, t)} />
              </p>
            ))}
            <button type="button" className="secondary" onClick={onHint} disabled={hintsLeft === 0 && !pendingReveal}>
              {hintsLeft > 0 ? t('level.hint', { n: hintsLeft }) : t('level.reveal')}
            </button>
          </section>

          {materials.length > 0 && (
            <section className="materials-box">
              <h2>{t('mat.title')}</h2>
              <MaterialList items={materials} ugc={level.materials !== undefined || (pack.materials?.length ?? 0) > 0} />
            </section>
          )}
        </aside>

        <div className="canvas">
          {guided && (
            <Coach
              step={coachStep}
              from={labelOf(level.intervention.var)}
              to={labelOf(level.keyPath[level.keyPath.length - 1])}
            />
          )}
          <div className="board">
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
            fitViewOptions={fit}
            minZoom={0.4}
            maxZoom={1.6}
            connectionLineStyle={{ stroke: 'var(--ink)', strokeWidth: 2, strokeDasharray: '5 5' }}
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1.3} color="var(--dots)" />
            <Controls showInteractive={false} position="bottom-left" />
            <Panel position="top-right" className="run-panel">
              {notice && (
                <div className="notice" role="status">
                  {t(notice)}
                </div>
              )}
              <div className="run-buttons">
                <button type="button" className="secondary" onClick={resetBoard}>
                  {t('level.reset')}
                </button>
                <button type="button" className="primary" onClick={runModel} disabled={!!run && !run.done}>
                  {t('level.run')}
                </button>
              </div>
            </Panel>
            <Panel position="bottom-center" className="builder-panel">
              {askingEdge && (
                <SignChooser
                  key={askingEdge.id}
                  from={labelOf(askingEdge.source)}
                  to={labelOf(askingEdge.target)}
                  onChoose={(sign) => chooseSign(askingEdge.id, sign)}
                  onCancel={() => cancelAsk(askingEdge.id)}
                />
              )}
              {builderOpen ? (
                <LinkBuilder ids={nodes.map((n) => n.id)} labelOf={labelOf} onAdd={addLink} onClose={closeBuilder} />
              ) : (
                <button ref={builderToggle} type="button" className="secondary builder-toggle" onClick={() => setBuilderOpen(true)}>
                  {t('links.open')}
                </button>
              )}
            </Panel>
          </ReactFlow>
          </div>
        </div>

        <ResultsPanel
          pack={pack}
          level={level}
          run={run}
          feedback={feedback}
          links={links}
          stars={stars}
          showStrength={showStrength}
          onNext={onNext}
          rate={rate}
          guided={guided}
        />
      </main>
    </LevelContext.Provider>
  );
}

/** The four steps of a guided case; `step` is the current one, 5 when all are done. */
function Coach({ step, from, to }: { step: number; from: string; to: string }) {
  const { t } = useSettings();
  const steps = [t('coach.1'), t('coach.2'), t('coach.3', { from: `**${from}**`, to: `**${to}**` }), t('coach.4')];
  return (
    <div className="coach">
      <span className="coach-title">{t('coach.title')}</span>
      <ol>
        {steps.map((text, i) => {
          const n = i + 1;
          const state = n < step ? 'done' : n === step ? 'now' : 'later';
          return (
            <li key={n} className={state} aria-current={state === 'now' ? 'step' : undefined}>
              <span className="coach-num" aria-hidden="true">
                {state === 'done' ? '✓' : n}
              </span>
              <span>
                <RichText text={text} />
                {state === 'done' && <span className="sr-only"> ({t('coach.done')})</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** A new arrow asks which way it works: when the cause goes up, does the effect go up or down? */
function SignChooser({
  from,
  to,
  onChoose,
  onCancel,
}: {
  from: string;
  to: string;
  onChoose: (sign: Sign) => void;
  onCancel: () => void;
}) {
  const { t } = useSettings();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => focusQuietly(first.current), []);
  return (
    <div
      className="ask"
      role="group"
      aria-labelledby="ask-title"
      aria-describedby="ask-question"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onCancel();
      }}
    >
      <p id="ask-title" className="ask-title">
        <RichText text={t('ask.title', { from: `**${from}**`, to: `**${to}**` })} />
      </p>
      <span id="ask-question" className="ask-question">
        {t('ask.question')}
      </span>
      <span className="ask-buttons">
        <button ref={first} type="button" className="ask-choice pos" onClick={() => onChoose(1)}>
          <span className="mini pos" aria-hidden="true">
            +
          </span>
          {t('ask.up')}
        </button>
        <button type="button" className="ask-choice neg" onClick={() => onChoose(-1)}>
          <span className="mini neg" aria-hidden="true">
            −
          </span>
          {t('ask.down')}
        </button>
        <button type="button" className="ask-cancel" onClick={onCancel} aria-label={t('ask.cancel')} title={t('ask.cancel')}>
          ×
        </button>
      </span>
    </div>
  );
}

/** Links without dragging: for the keyboard, switch access and touch screens. */
function LinkBuilder({
  ids,
  labelOf,
  onAdd,
  onClose,
}: {
  ids: string[];
  labelOf: (id: string) => string;
  onAdd: (from: string, to: string, focusAfter?: HTMLElement | null) => boolean;
  onClose: () => void;
}) {
  const { t } = useSettings();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [exists, setExists] = useState(false);
  const causeRef = useRef<HTMLSelectElement>(null);
  const effectRef = useRef<HTMLSelectElement>(null);
  useEffect(() => focusQuietly(causeRef.current), []);
  // A choice whose card has left the board is dropped.
  const cause = ids.includes(from) ? from : '';
  const effect = ids.includes(to) && to !== cause ? to : '';

  return (
    <div
      className="builder"
      role="group"
      aria-labelledby="builder-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <span id="builder-title" className="builder-title">
        {t('links.title')}
      </span>
      <select
        ref={causeRef}
        aria-label={t('links.cause')}
        value={cause}
        onChange={(e) => {
          setFrom(e.target.value);
          setExists(false);
        }}
      >
        <option value="">{t('links.cause')}…</option>
        {ids.map((id) => (
          <option key={id} value={id}>
            {labelOf(id)}
          </option>
        ))}
      </select>
      <span aria-hidden="true">→</span>
      <select
        ref={effectRef}
        aria-label={t('links.effect')}
        value={effect}
        onChange={(e) => {
          setTo(e.target.value);
          setExists(false);
        }}
      >
        <option value="">{t('links.effect')}…</option>
        {ids
          .filter((id) => id !== cause)
          .map((id) => (
            <option key={id} value={id}>
              {labelOf(id)}
            </option>
          ))}
      </select>
      <button
        type="button"
        className="secondary"
        disabled={!cause || !effect}
        onClick={() => {
          // The new arrow asks its direction next; the focus then comes back to the effect list.
          const added = onAdd(cause, effect, effectRef.current);
          setExists(!added);
          if (added) setTo('');
        }}
      >
        {t('links.add')}
      </button>
      <button type="button" className="builder-close" onClick={onClose} aria-label={t('links.close')} title={t('links.close')}>
        ×
      </button>
      {exists && (
        <span className="builder-status" role="status">
          {t('links.exists')}
        </span>
      )}
    </div>
  );
}
