import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Pack } from '../engine/types';
import { buildGraph, extent, layoutGraph, type CaseGraph as Graph, type EdgeKind, type GraphTask, type NodeKind } from './graphLayout';
import { isDiscipline } from '../packs/disciplines';
import { bestSubjectHref, playHref, sectionHref, subjectsHref, taskHref } from './route';
import { Icon } from './Icon';
import { useSettings } from './settings';

// Drawn on one canvas in the subjects' inks. Depth comes from size and fading, not glow.
const RADIUS: Record<NodeKind, number> = { subject: 9, case: 5.5, teacher: 5 };
const EDGE_ALPHA: Record<EdgeKind, number> = { member: 0.6, shared: 0.22, bridge: 0.55 };
const EDGE_WIDTH: Record<EdgeKind, number> = { member: 1.5, shared: 0.75, bridge: 1 };
const CAMERA = 4;
const SPIN = 0.1; // radians a second
/** How soon the turn starts again once the pointer has left the map, or a touch on it has ended. */
const IDLE_MS = 500;
/** How long the camera takes to close in on a subject, or to step back to the whole map. */
const ZOOM_MS = 450;
/** A stage narrower than this (a phone) is seen more from above and keeps less room at the sides. */
const NARROW = 720;
/** How far the wheel (or a pinch) enlarges the map beyond its fit. */
const MAX_ZOOM = 6;
/** Zoomed in, the map spreads out much more than its dots grow: scale ** this. */
const DOT_GROWTH = 0.35;
/** After a click opens the map full screen, the rest of a double click is not taken for a press inside. */
const CALM_MS = 500;

type Box = { x: number; y: number; w: number; h: number };

/**
 * What the camera frames: the whole map (key null) or one subject's cluster. Positions are seen
 * relative to the centre `c` and divided by `radius`, so a cluster fills the stage like the map does;
 * `side` and `up` are how far the framed nodes then reach, as in extent().
 */
interface View {
  key: string | null;
  c: [number, number, number];
  radius: number;
  side: number;
  up: number;
  /** For a cluster, each node's reach sideways (h) and up (y), so its height fits at any tilt. */
  pts?: { h: number; y: number }[];
}
/** The wheel's zoom over the camera's framing: a scale about the stage's centre, moved by (x, y) px. */
interface Lens {
  s: number;
  x: number;
  y: number;
}
/** How tall the framed part stands at a tilt with this cosine and sine, whatever the turn. */
const tallOf = (v: View, cp: number, sp: number) =>
  v.pts ? Math.max(0.2, ...v.pts.map((q) => q.y * cp + q.h * sp)) : v.up * cp + v.side * sp;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (x: number) => 1 - Math.pow(1 - x, 3);
const mixView = (a: View, b: View, k: number): View => ({
  key: b.key,
  c: [lerp(a.c[0], b.c[0], k), lerp(a.c[1], b.c[1], k), lerp(a.c[2], b.c[2], k)],
  radius: lerp(a.radius, b.radius, k),
  side: lerp(a.side, b.side, k),
  up: lerp(a.up, b.up, k),
  pts: k >= 1 ? b.pts : k <= 0 ? a.pts : undefined,
});
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// The layout depends only on which packs and cases exist, so a language switch keeps
// the map's shape.
const layouts = new Map<string, Float64Array>();

function shapeKey(graph: Graph) {
  return graph.nodes.map((n) => n.key).join('|');
}

interface Palette {
  /** Root font size over 16 px: the large-text theme scales labels and dots with the page. */
  scale: number;
  /** How faint the farthest node may get; high contrast keeps it readable. */
  far: number;
  ink: string;
  muted: string;
  panel: string;
  serif: string;
  sans: string;
  packs: Map<string, string>;
}

export function CaseGraph({
  packs,
  tasks = [],
  expandable = false,
}: {
  packs: Pack[];
  tasks?: GraphTask[];
  /** The overall map: in its place on the page a press opens it full screen, and the wheel scrolls the page. */
  expandable?: boolean;
}) {
  const { t, theme, lang } = useSettings();
  const graph = useMemo(
    () => buildGraph(packs, tasks, (d) => (isDiscipline(d) ? t(`discipline.${d}`) : d)),
    [packs, tasks, t],
  );
  const positions = useMemo(() => {
    const key = shapeKey(graph);
    let p = layouts.get(key);
    if (!p) {
      p = layoutGraph(graph);
      layouts.set(key, p);
    }
    return p;
  }, [graph]);

  // The subject the camera has closed in on, for the bar that leads back to the whole map.
  const [zoom, setZoom] = useState<string | null>(null);
  // Whether the wheel has enlarged the map, for the same way back.
  const [scaled, setScaled] = useState(false);
  // Full screen: the same figure, lifted into a fixed overlay; `place` keeps its room on the page.
  const [expanded, setExpanded] = useState(false);
  const [place, setPlace] = useState<CSSProperties>({});
  const fig = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const probes = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const byButton = useRef(false);

  // Everything the drawing loop reads, kept out of React state so turning the map never re-renders.
  const reach = useMemo(() => extent(positions), [positions]);
  const live = useRef({
    graph,
    positions,
    reach,
    packs,
    t,
    palette: null as Palette | null,
    redraw: () => {},
    /** Frames a subject's cluster, or the whole map with null; either way the wheel's zoom eases out. */
    zoomTo: (_key: string | null) => {},
    /** Keeps the framing when the map gains nodes (teacher tasks arrive after the first frame). */
    refit: () => {},
    onZoom: setZoom,
    onScaled: setScaled,
    /** In its place on the page, an expandable map opens full screen on a press and leaves the wheel alone. */
    opens: false,
    expand: () => {},
  });
  live.current.graph = graph;
  live.current.positions = positions;
  live.current.reach = reach;
  live.current.packs = packs;
  live.current.t = t;

  useEffect(() => {
    const el = canvas.current;
    const box = stage.current;
    const ctx = el?.getContext('2d');
    if (!el || !box || !ctx) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const state = {
      yaw: 0.7,
      pitch: -0.3,
      w: 0,
      h: 0,
      hover: -1,
      // A pointer over the map stops the turn, so nothing moves out from under it.
      inside: false,
      drag: null as null | { x: number; y: number; yaw: number; pitch: number; moved: boolean },
      idleUntil: 0,
      visible: true,
      raf: 0,
      last: 0,
      timer: 0,
      sx: new Float32Array(0),
      sy: new Float32Array(0),
      sz: new Float32Array(0),
      ss: new Float32Array(0),
      /** How much of each node shows, 0 to 1: a zoom fades out the other subjects. */
      vis: new Float32Array(0),
      from: null as unknown as View,
      to: null as unknown as View,
      t0: 0,
      /** The wheel's zoom now, and where a camera move started it from (it eases out as the move goes). */
      lens: { s: 1, x: 0, y: 0 } as Lens,
      lens0: { s: 1, x: 0, y: 0 } as Lens,
      scaled: false,
      /** Pointers down on the map, for a two-finger pinch, and the fingers' last distance (0: no pinch). */
      fingers: new Map<number, { x: number; y: number }>(),
      pinch: 0,
      /** After a wheel step, the pointer's spot, to name what is under it now. */
      rehit: null as null | { x: number; y: number },
      /** Until then a press does nothing: the map has just opened full screen under it. */
      calm: 0,
    };

    const viewOf = (key: string | null): View => {
      const { graph: g, positions: p, reach: ext } = live.current;
      const idx = key ? g.nodes.map((_, i) => i).filter((i) => g.nodes[i].subject === key) : [];
      if (idx.length === 0) return { key: null, c: [0, 0, 0], radius: 1, side: ext.side, up: ext.up };
      const c = [0, 1, 2].map((d) => idx.reduce((sum, i) => sum + p[i * 3 + d], 0) / idx.length) as View['c'];
      const radius = Math.max(0.12, ...idx.map((i) => Math.hypot(p[i * 3] - c[0], p[i * 3 + 1] - c[1], p[i * 3 + 2] - c[2])));
      const pts = idx.map((i) => ({ h: Math.hypot(p[i * 3] - c[0], p[i * 3 + 2] - c[2]) / radius, y: Math.abs(p[i * 3 + 1] - c[1]) / radius }));
      const side = Math.max(...pts.map((q) => q.h)) || 1;
      const up = Math.max(...pts.map((q) => q.y)) || 0.3;
      return { key, c, radius, side, up, pts };
    };
    state.from = state.to = viewOf(null);
    /** How far the camera is from its last move to its target, 0 to 1. */
    const progress = (now: number) => (reduced.matches ? 1 : Math.min(1, (now - state.t0) / ZOOM_MS));
    /** The wheel's zoom as drawn: mid-move it eases from where the move began to where it is now. */
    const lensAt = (k: number): Lens =>
      k >= 1 ? state.lens : { s: lerp(state.lens0.s, state.lens.s, k), x: lerp(state.lens0.x, state.lens.x, k), y: lerp(state.lens0.y, state.lens.y, k) };
    const zoomed = () => state.lens.s > 1.001;

    const spinning = () =>
      !reduced.matches &&
      state.visible &&
      !document.hidden &&
      !state.inside &&
      !state.drag &&
      // Fingers still down, as in a pinch, hold it too.
      state.fingers.size === 0 &&
      performance.now() > state.idleUntil;

    const project = (v: View, k: number, tall: number) => {
      const { positions: p, graph: g } = live.current;
      const n = p.length / 3;
      if (state.sx.length !== n) {
        state.sx = new Float32Array(n);
        state.sy = new Float32Array(n);
        state.sz = new Float32Array(n);
        state.ss = new Float32Array(n);
        state.vis = new Float32Array(n);
      }
      const cy = Math.cos(state.yaw);
      const sy = Math.sin(state.yaw);
      const cp = Math.cos(state.pitch);
      const sp = Math.sin(state.pitch);
      // Fit the framed part to the stage at the current tilt, with room for labels at the sides.
      const margin = state.w < NARROW ? 24 : 96;
      const r = Math.min((state.w / 2 - margin) / (v.side * 1.12), (state.h / 2 - 28) / (tall * 1.12));
      // Then the wheel's zoom: positions spread by its scale, dots grow far less.
      const lens = lensAt(k);
      const grow = Math.pow(lens.s, DOT_GROWTH);
      for (let i = 0; i < n; i++) {
        const x = (p[i * 3] - v.c[0]) / v.radius;
        const y = (p[i * 3 + 1] - v.c[1]) / v.radius;
        const z = (p[i * 3 + 2] - v.c[2]) / v.radius;
        const x1 = x * cy + z * sy;
        const z1 = -x * sy + z * cy;
        const y2 = y * cp - z1 * sp;
        const z2 = y * sp + z1 * cp;
        // Close in on a cluster, another subject's nodes may pass behind the camera: they hide.
        const s = CAMERA + z2 > 0.4 ? CAMERA / (CAMERA + z2) : 0;
        state.sx[i] = state.w / 2 + lens.x + x1 * r * s * lens.s;
        state.sy[i] = state.h / 2 + lens.y + y2 * r * s * lens.s;
        state.sz[i] = z2;
        state.ss[i] = s * grow;
        const subject = g.nodes[i]?.subject;
        const was = !state.from.key || subject === state.from.key ? 1 : 0;
        const will = !state.to.key || subject === state.to.key ? 1 : 0;
        state.vis[i] = s > 0 ? lerp(was, will, k) : 0;
      }
    };

    // Near nodes are solid, far ones fade toward the paper.
    const depth = (z: number) => {
      const far = live.current.palette?.far ?? 0.3;
      return far + (1 - far) * Math.min(1, Math.max(0, 1 - (z + 1) / 2));
    };

    const draw = () => {
      const { graph: g, palette } = live.current;
      if (!palette || state.w === 0) return;
      const dpr = el.width / state.w;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, state.w, state.h);
      const k = ease(progress(performance.now()));
      const [cp, sp] = [Math.cos(state.pitch), Math.abs(Math.sin(state.pitch))];
      // Mid-move the height eases between the two framings, which differ in how they measure it.
      project(mixView(state.from, state.to, k), k, lerp(tallOf(state.from, cp, sp), tallOf(state.to, cp, sp), k));
      const vis = state.vis;

      const focus = state.hover;
      const near = new Set<number>(focus >= 0 ? [focus, ...g.neighbours[focus]] : []);
      // Hovering a subject lights up its whole cluster.
      if (focus >= 0 && g.nodes[focus].kind === 'subject') {
        const pack = g.nodes[focus].packs[0];
        g.nodes.forEach((n, i) => n.packs.includes(pack) && near.add(i));
      }
      const colour = (pack: string) => palette.packs.get(pack) ?? palette.ink;

      ctx.lineCap = 'round';
      for (const e of g.edges) {
        const seen = Math.min(vis[e.a], vis[e.b]);
        if (seen < 0.02) continue;
        const lit = focus >= 0 && (near.has(e.a) && near.has(e.b));
        const touches = focus >= 0 && (e.a === focus || e.b === focus);
        let alpha = EDGE_ALPHA[e.kind] * depth((state.sz[e.a] + state.sz[e.b]) / 2);
        if (focus >= 0) alpha = lit || touches ? Math.min(1, alpha * 1.6) : alpha * 0.15;
        ctx.globalAlpha = alpha * seen;
        // A bridge between two subjects is drawn in plain ink, a dashed thread across the map.
        ctx.strokeStyle = e.kind === 'bridge' ? palette.ink : colour(e.pack);
        ctx.lineWidth = EDGE_WIDTH[e.kind] * (touches ? 1.6 : 1);
        ctx.setLineDash(e.kind === 'bridge' ? [4, 4] : []);
        ctx.beginPath();
        ctx.moveTo(state.sx[e.a], state.sy[e.a]);
        ctx.lineTo(state.sx[e.b], state.sy[e.b]);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      const order = g.nodes.map((_, i) => i).sort((a, b) => state.sz[b] - state.sz[a]);
      for (const i of order) {
        if (vis[i] < 0.02) continue;
        const n = g.nodes[i];
        const dim = focus >= 0 && !near.has(i);
        const r = RADIUS[n.kind] * palette.scale * state.ss[i] * (i === focus ? 1.3 : 1);
        ctx.globalAlpha = depth(state.sz[i]) * (dim ? 0.2 : 1) * vis[i];
        ctx.beginPath();
        ctx.arc(state.sx[i], state.sy[i], r, 0, Math.PI * 2);
        // A teacher's task is a ring in its section's ink, the section's own cases are filled dots.
        if (n.kind === 'teacher') {
          ctx.fillStyle = palette.panel;
          ctx.fill();
          ctx.lineWidth = 2.25;
          ctx.strokeStyle = colour(n.packs[0]);
        } else {
          ctx.fillStyle = colour(n.packs[0]);
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = palette.panel;
        }
        ctx.stroke();
      }

      // Subject names always carry a label; a case or a teacher's task is named only under the
      // pointer (on a touch screen, once tapped). A paper halo keeps them readable, and they keep
      // their pixel size at any zoom.
      // A label goes right of its dot, else left, below or above it: the first spot on the stage that
      // overlaps no label placed before. With no free spot it waits until the turn makes room. The
      // node under the pointer goes first, then subjects in a fixed order, so labels keep their places.
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      const rank = (i: number) => (i === focus ? 0 : g.nodes[i].kind === 'subject' ? 1 : 2);
      const labelled = g.nodes
        .map((_, i) => i)
        .filter((i) => vis[i] > 0.5 && (g.nodes[i].kind === 'subject' || i === focus))
        .sort((a, b) => rank(a) - rank(b));
      const small = state.w < NARROW ? 1 : 0;
      const placed: Box[] = [];
      for (const i of labelled) {
        const n = g.nodes[i];
        const dim = focus >= 0 && !near.has(i);
        ctx.globalAlpha = Math.max(0.35, depth(state.sz[i])) * (dim ? 0.25 : 1) * vis[i];
        const size = Math.round(((n.kind === 'subject' ? 13 : 12) - small) * palette.scale);
        ctx.font = n.kind === 'subject' ? `600 ${size}px ${palette.serif}` : `400 ${size}px ${palette.sans}`;
        const gap = RADIUS[n.kind] * palette.scale * state.ss[i] + 6;
        const tw = ctx.measureText(n.title).width;
        const th = size + 4;
        const [x, y] = [state.sx[i], state.sy[i]];
        const spots: Box[] = [
          { x: x + gap, y: y - th / 2, w: tw, h: th },
          { x: x - gap - tw, y: y - th / 2, w: tw, h: th },
          { x: x - tw / 2, y: y + gap - 2, w: tw, h: th },
          { x: x - tw / 2, y: y - gap - th + 2, w: tw, h: th },
        ];
        const onStage = spots.filter((b) => b.x >= 4 && b.x + b.w <= state.w - 4 && b.y >= 2 && b.y + b.h <= state.h - 2);
        const free = onStage.find((b) => !placed.some((o) => overlaps(b, o)));
        const spot = free ?? (i === focus ? (onStage[0] ?? spots[0]) : undefined);
        if (!spot) continue;
        placed.push(spot);
        ctx.lineWidth = 4;
        ctx.strokeStyle = palette.panel;
        ctx.strokeText(n.title, spot.x, spot.y + th / 2);
        ctx.fillStyle = n.kind === 'subject' ? palette.ink : palette.muted;
        ctx.fillText(n.title, spot.x, spot.y + th / 2);
      }
      ctx.globalAlpha = 1;
    };

    const frame = (now: number) => {
      state.raf = 0;
      const dt = state.last ? Math.min(0.05, (now - state.last) / 1000) : 0;
      state.last = now;
      if (spinning()) state.yaw += dt * SPIN;
      draw();
      // After a wheel step, whatever is now under the pointer is the one named.
      const spot = state.rehit;
      if (spot) {
        state.rehit = null;
        const i = hit(spot.x, spot.y);
        if (i !== state.hover) setHover(i);
      }
      // The named node's tip goes with it as the map turns or zooms (a tapped one, on a touch screen).
      if (state.hover >= 0) showTip(state.hover);
      if (state.raf) return;
      if (spinning() || progress(now) < 1) state.raf = requestAnimationFrame(frame);
      else state.last = 0;
    };
    const redraw = () => {
      if (!state.raf && state.visible) state.raf = requestAnimationFrame(frame);
    };
    live.current.redraw = redraw;
    /** Sets the wheel's zoom, kept so the enlarged map always covers the stage (at 1 it sits centred). */
    const setLens = (s: number, x: number, y: number) => {
      const mx = ((s - 1) * state.w) / 2;
      const my = ((s - 1) * state.h) / 2;
      state.lens = { s, x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
      if (zoomed() !== state.scaled) {
        state.scaled = zoomed();
        live.current.onScaled(state.scaled);
      }
    };
    const zoomTo = (key: string | null) => {
      if (key === state.to.key && !zoomed()) return;
      const now = performance.now();
      const k = ease(progress(now));
      // From wherever the camera is now, even halfway through another move.
      state.from = mixView(state.from, state.to, k);
      state.to = viewOf(key);
      // The wheel's zoom eases out on the same move, so the framing is the camera's own.
      state.lens0 = lensAt(k);
      setLens(1, 0, 0);
      state.t0 = now;
      live.current.onZoom(state.to.key);
      // The dot under the pointer moves away: its tip and highlight go.
      setHover(-1);
      redraw();
    };
    live.current.zoomTo = zoomTo;
    live.current.refit = () => {
      const key = state.to.key;
      const still = !!key && live.current.graph.nodes.some((n) => n.kind === 'subject' && n.subject === key);
      state.from = state.to = viewOf(still ? key : null);
      state.t0 = 0;
      if (key && !still) live.current.onZoom(null);
      redraw();
    };
    const pauseThenSpin = () => {
      state.idleUntil = performance.now() + IDLE_MS;
      window.clearTimeout(state.timer);
      state.timer = window.setTimeout(redraw, IDLE_MS + 50);
    };
    /** Zooms by f about the stage point (x, y), which stays where it is; false at either end of the range. */
    const zoomAt = (x: number, y: number, f: number) => {
      const s = Math.min(MAX_ZOOM, Math.max(1, state.lens.s * f));
      if (Math.abs(s - state.lens.s) < 1e-4) return false;
      const k = s / state.lens.s;
      const [cx, cy] = [state.w / 2, state.h / 2];
      setLens(s, x - cx - (x - cx - state.lens.x) * k, y - cy - (y - cy - state.lens.y) * k);
      pauseThenSpin();
      redraw();
      return true;
    };

    const resize = () => {
      const rect = box.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      // On a phone the first view looks down on the disc, so it fills a narrow, tall stage.
      if (state.w === 0 && rect.width > 0 && rect.width < NARROW) state.pitch = -0.9;
      const [w0, h0] = [state.w, state.h];
      state.w = rect.width;
      state.h = rect.height;
      el.width = Math.round(rect.width * dpr);
      el.height = Math.round(rect.height * dpr);
      // The wheel's zoom keeps its spot as the stage changes size; a named node's tip would be left behind.
      if (w0 > 0 && h0 > 0) setLens(state.lens.s, (state.lens.x * state.w) / w0, (state.lens.y * state.h) / h0);
      setHover(-1);
      redraw();
    };

    const hit = (x: number, y: number) => {
      const { graph: g } = live.current;
      let best = -1;
      let bestZ = Infinity;
      for (let i = 0; i < g.nodes.length; i++) {
        if (!(state.vis[i] > 0.5)) continue;
        const r = RADIUS[g.nodes[i].kind] * (live.current.palette?.scale ?? 1) * state.ss[i] + 6;
        const dx = state.sx[i] - x;
        const dy = state.sy[i] - y;
        if (dx * dx + dy * dy <= r * r && state.sz[i] < bestZ) {
          best = i;
          bestZ = state.sz[i];
        }
      }
      return best;
    };

    const showTip = (i: number) => {
      const box2 = tip.current;
      if (!box2) return;
      if (i < 0) {
        box2.classList.remove('on');
        return;
      }
      const { graph: g, packs: ps, t: tr } = live.current;
      const n = g.nodes[i];
      const pack = ps.find((p) => p.id === n.packs[0]);
      let meta = '';
      // A subject names its sections; a case names its section and number.
      const cases = ps.filter((p) => n.packs.includes(p.id)).reduce((s, p) => s + p.levels.length, 0);
      if (n.kind === 'subject') meta = `${ps.filter((p) => n.packs.includes(p.id)).map((p) => p.title).join(', ')} · ${tr('land.graph.cases', { n: cases })}`;
      if (n.kind === 'case' && pack) meta = `${pack.title} · ${tr('nav.case', { n: n.caseNumber ?? 1 })}`;
      if (n.kind === 'teacher' && pack) meta = `${pack.title} · ${tr('land.graph.teacher')}`;
      box2.querySelector('b')!.textContent = n.title;
      box2.querySelector('span')!.textContent = meta;
      const x = Math.min(state.sx[i] + 14, state.w - box2.offsetWidth - 8);
      const y = Math.max(8, state.sy[i] - box2.offsetHeight - 12);
      box2.style.transform = `translate(${Math.max(8, x)}px, ${y}px)`;
      box2.classList.add('on');
    };

    const setHover = (i: number) => {
      if (i === state.hover) return;
      state.hover = i;
      const n = i >= 0 ? live.current.graph.nodes[i] : null;
      box.classList.toggle('over-link', !!n);
      showTip(i);
      if (i < 0) pauseThenSpin();
      redraw();
    };

    const local = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const { x, y } = local(e);
      // A first pointer starts afresh, so a finger whose lift went unseen cannot linger.
      if (e.isPrimary) state.fingers.clear();
      state.fingers.set(e.pointerId, { x, y });
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // A pointer the browser no longer tracks simply goes uncaptured.
      }
      // A second finger makes the gesture a pinch: no turn and no tap from here on.
      if (state.fingers.size > 1) {
        state.drag = null;
        box.classList.remove('dragging');
        setHover(-1);
        const [a, b] = [...state.fingers.values()];
        state.pinch = !live.current.opens && state.fingers.size === 2 ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 0;
        return;
      }
      state.drag = { x, y, yaw: state.yaw, pitch: state.pitch, moved: false };
    };
    const onMove = (e: PointerEvent) => {
      const { x, y } = local(e);
      if (state.fingers.has(e.pointerId)) state.fingers.set(e.pointerId, { x, y });
      if (state.fingers.size > 1) {
        if (state.pinch > 0 && state.fingers.size === 2) {
          const [a, b] = [...state.fingers.values()];
          const apart = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
          zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, apart / state.pinch);
          state.pinch = apart;
        }
        return;
      }
      const d = state.drag;
      if (d) {
        if (!d.moved && Math.hypot(x - d.x, y - d.y) > 4) {
          d.moved = true;
          box.classList.add('dragging');
          setHover(-1);
        }
        if (d.moved) {
          state.yaw = d.yaw + (x - d.x) * 0.008;
          state.pitch = Math.max(-1.3, Math.min(1.3, d.pitch + (y - d.y) * 0.006));
          redraw();
        }
        return;
      }
      // A touch has no hover: its names come from taps.
      if (e.pointerType === 'touch') return;
      setHover(hit(x, y));
    };
    const onUp = (e: PointerEvent) => {
      state.fingers.delete(e.pointerId);
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      // One finger of a pinch lifts: the other neither turns the map nor taps.
      if (state.fingers.size > 0) {
        state.pinch = 0;
        return;
      }
      state.pinch = 0;
      const d = state.drag;
      state.drag = null;
      box.classList.remove('dragging');
      pauseThenSpin();
      if (d && !d.moved) {
        // In its place on the page, the overall map opens full screen wherever it is pressed.
        if (live.current.opens) {
          setHover(-1);
          state.calm = performance.now() + CALM_MS;
          live.current.expand();
          return;
        }
        if (performance.now() < state.calm) return;
        const { x, y } = local(e);
        const i = hit(x, y);
        // A touch screen has no hover: a first tap on a dot names it and a second acts on it, and a
        // tap beside it takes the name away.
        if (e.pointerType === 'touch' && i !== state.hover) {
          setHover(i);
          return;
        }
        const g = live.current.graph;
        const n = i >= 0 ? g.nodes[i] : null;
        // With several subjects, a subject's dot closes in on its cluster; a second press, or one
        // on a page of a single subject, opens it. A press on empty paper steps back.
        const many = g.nodes.filter((x) => x.kind === 'subject').length > 1;
        if (n?.kind === 'subject') {
          if (many && state.to.key !== n.subject) zoomTo(n.subject);
          else if (many) window.location.hash = bestSubjectHref(n.subject);
          else window.location.hash = n.packs.length === 1 ? sectionHref(n.packs[0]) : subjectsHref;
        }
        if (!n && state.to.key) zoomTo(null);
        if (n?.kind === 'case') window.location.hash = playHref(n.packs[0], n.caseNumber);
        if (n?.kind === 'teacher' && n.taskId) window.location.hash = taskHref(n.taskId);
      }
    };
    const onCancel = (e: PointerEvent) => {
      state.fingers.delete(e.pointerId);
      state.pinch = 0;
      state.drag = null;
      box.classList.remove('dragging');
      pauseThenSpin();
    };
    // Over the stage (its buttons included) the turn waits; it starts again soon after the pointer
    // leaves, or after a touch ends.
    const onEnter = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') state.inside = true;
    };
    const onLeave = () => {
      state.inside = false;
      pauseThenSpin();
    };
    // A finger leaves the screen after every tap: the name it showed stays until the next tap.
    const onOut = (e: PointerEvent) => {
      if (!state.drag && e.pointerType !== 'touch') setHover(-1);
    };
    // The wheel zooms toward the pointer; a trackpad's pinch comes as a wheel with ctrl held. In its
    // place on the page the overall map leaves the wheel to the page, and at either end of the range
    // the wheel goes on to scroll it.
    const onWheel = (e: WheelEvent) => {
      if (live.current.opens || e.deltaY === 0) return;
      if (progress(performance.now()) < 1) {
        e.preventDefault();
        return;
      }
      const { x, y } = local(e);
      const step = e.deltaY * (e.deltaMode === 1 ? 0.05 : e.deltaMode ? 1 : 0.002) * (e.ctrlKey ? 10 : 1);
      const done = zoomAt(x, y, Math.pow(2, -step));
      if (done) state.rehit = { x, y };
      if (done || e.ctrlKey) e.preventDefault();
    };
    // A double click beside the dots steps back to the whole map.
    const onDouble = (e: MouseEvent) => {
      if (live.current.opens) return;
      const { x, y } = local(e);
      if (hit(x, y) < 0) zoomTo(null);
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onCancel);
    el.addEventListener('pointerleave', onOut);
    box.addEventListener('pointerenter', onEnter);
    box.addEventListener('pointerleave', onLeave);
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('dblclick', onDouble);

    const sizes = new ResizeObserver(resize);
    sizes.observe(box);
    // Off screen or in a background tab, nothing is drawn.
    const seen = new IntersectionObserver(([entry]) => {
      state.visible = entry.isIntersecting;
      if (state.visible) redraw();
    });
    seen.observe(box);
    const onVisibility = () => !document.hidden && redraw();
    document.addEventListener('visibilitychange', onVisibility);
    reduced.addEventListener('change', redraw);
    resize();

    return () => {
      cancelAnimationFrame(state.raf);
      window.clearTimeout(state.timer);
      sizes.disconnect();
      seen.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      reduced.removeEventListener('change', redraw);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onCancel);
      el.removeEventListener('pointerleave', onOut);
      box.removeEventListener('pointerenter', onEnter);
      box.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('dblclick', onDouble);
      live.current.redraw = () => {};
      live.current.zoomTo = () => {};
      live.current.refit = () => {};
    };
  }, []);

  // Teacher tasks arrive after the first frame: draw them in even while the map stands still.
  useEffect(() => live.current.refit(), [graph]);

  // The theme and the language are applied to the document by the settings provider's own effects,
  // which run after this one, so the colours are read on the next frame.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const root = getComputedStyle(document.documentElement);
      const panel = stage.current ? getComputedStyle(stage.current).backgroundColor : '#fff';
      const map = new Map<string, string>();
      probes.current?.querySelectorAll<HTMLElement>('[data-pack]').forEach((el) => {
        map.set(el.dataset.pack!, getComputedStyle(el).color);
      });
      live.current.palette = {
        scale: (parseFloat(root.fontSize) || 16) / 16,
        far: document.documentElement.dataset.theme === 'contrast' ? 0.7 : 0.3,
        ink: root.getPropertyValue('--ink').trim() || '#000',
        muted: root.getPropertyValue('--muted').trim() || '#555',
        panel,
        serif: root.getPropertyValue('--display').trim() || 'sans-serif',
        sans: root.getPropertyValue('--sans').trim() || 'sans-serif',
        packs: map,
      };
      live.current.redraw();
    });
    return () => cancelAnimationFrame(id);
  }, [theme, lang, packs]);

  const cases = packs.reduce((n, p) => n + p.levels.length, 0);
  const subjects = new Set(packs.map((p) => p.discipline)).size;
  const zoomTitle = zoom ? (isDiscipline(zoom) ? t(`discipline.${zoom}`) : zoom) : '';
  // Stepping back removes the bar's button, so the keyboard's place moves to the map, not the page.
  const zoomOut = () => {
    live.current.zoomTo(null);
    stage.current?.focus({ preventScroll: true });
  };
  // The figure's room on the page is kept while it is lifted out, so nothing under it moves.
  const expand = (fromButton: boolean) => {
    const box = fig.current;
    byButton.current = fromButton;
    setPlace(box ? { height: box.offsetHeight, marginTop: getComputedStyle(box).marginTop } : {});
    setExpanded(true);
  };
  // Back in its place, the overall map shows all of itself again: there it can be neither framed nor zoomed.
  const collapse = () => {
    live.current.zoomTo(null);
    setExpanded(false);
  };
  live.current.opens = expandable && !expanded;
  live.current.expand = () => expand(false);

  // Full screen, the page under the map stands still and the focus goes in; on the way out it comes
  // back to the open button for the keyboard, else to the map.
  useEffect(() => {
    if (!expanded) return;
    const body = document.body.style;
    const was = body.overflow;
    body.overflow = 'hidden';
    closer.current?.focus();
    return () => {
      body.overflow = was;
      (byButton.current ? opener.current : stage.current)?.focus({ preventScroll: true });
    };
  }, [expanded]);

  // Esc steps out of a subject or a zoom first, then out of full screen; Tab stays inside.
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (zoom || scaled) zoomOut();
        else collapse();
      }
      if (e.key === 'Tab' && fig.current) {
        const items = Array.from(fig.current.querySelectorAll<HTMLElement>('button, a[href]'));
        const at = document.activeElement as HTMLElement | null;
        const first = items[0];
        const last = items[items.length - 1];
        if (first && (!at || !items.includes(at) || at === (e.shiftKey ? first : last))) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [expanded, zoom, scaled]);

  const hint = expandable && !expanded ? 'land.graph.hintFull' : subjects > 1 ? 'land.graph.hint' : 'land.graph.hintOne';
  return (
    <div
      className="graph-slot"
      style={expanded ? place : undefined}
      role={expanded ? 'dialog' : undefined}
      aria-modal={expanded || undefined}
      aria-label={expanded ? t('home.map') : undefined}
    >
      <figure
        ref={fig}
        className={expanded ? 'graph is-full' : expandable ? 'graph is-expandable' : 'graph'}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !expanded && (zoom || scaled)) zoomOut();
        }}
      >
        {expanded && (
          <div className="graph-full-bar">
            <span className="graph-full-title">{t('home.map')}</span>
            <button type="button" className="secondary" ref={closer} onClick={collapse} aria-keyshortcuts="Escape">
              <svg className="icon" width={16} height={16} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              {t('land.graph.close')}
            </button>
          </div>
        )}
        <div className="graph-stage" ref={stage} tabIndex={-1}>
          {/* A press anywhere opens the map; this is the keyboard's way, shown when it has the focus. */}
          {expandable && !expanded && (
            <button type="button" className="secondary graph-open" ref={opener} onClick={() => expand(true)}>
              {t('land.graph.expand')}
            </button>
          )}
          <div className="graph-zoom" aria-live="polite">
            {zoom ? (
              <>
                <button type="button" className="secondary" onClick={zoomOut}>
                  <Icon name="back" size={16} />
                  {t('land.graph.all')}
                </button>
                <b>{zoomTitle}</b>
                <a href={bestSubjectHref(zoom)}>{t('land.graph.open')}</a>
              </>
            ) : (
              scaled && (
                <button type="button" className="secondary" onClick={zoomOut}>
                  <Icon name="back" size={16} />
                  {t('land.graph.all')}
                </button>
              )
            )}
          </div>
          <canvas
            ref={canvas}
            role="img"
            aria-label={t('land.graph.aria', { cases, subjects })}
          />
          <div className="graph-tip" ref={tip} aria-hidden="true">
            <b />
            <span />
          </div>
        </div>
        <div ref={probes} hidden>
          {packs.map((p) => (
            <span
              key={p.id}
              data-pack={p.id}
              className="accented graph-probe"
              style={{ '--accent': p.accent ?? '#2453c0' } as CSSProperties}
            />
          ))}
        </div>
        <figcaption className="graph-legend">
          <span className="key">
            <span className="dot dot-subject" aria-hidden="true" />
            {t('land.graph.subject')}
          </span>
          <span className="key">
            <span className="dot dot-case" aria-hidden="true" />
            {t('land.graph.case')}
          </span>
          {tasks.length > 0 && (
            <span className="key">
              <span className="dot dot-teacher" aria-hidden="true" />
              {t('land.graph.teacher')}
            </span>
          )}
          <span className="key">
            <span className="line" aria-hidden="true" />
            {t('land.graph.shared')}
          </span>
          <span className="key">
            <span className="line line-bridge" aria-hidden="true" />
            {t('land.graph.bridge')}
          </span>
          <span className="graph-hint">{t(hint)}</span>
        </figcaption>
      </figure>
    </div>
  );
}
