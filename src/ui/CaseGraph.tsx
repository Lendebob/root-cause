import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import type { Pack } from '../engine/types';
import { buildGraph, extent, layoutGraph, type CaseGraph as Graph, type EdgeKind, type GraphTask, type NodeKind } from './graphLayout';
import { isDiscipline } from '../packs/disciplines';
import { playHref, sectionHref, subjectsHref, taskHref } from './route';
import { useSettings } from './settings';

// Drawn on one canvas in the subjects' inks. Depth comes from size and fading, not glow.
const RADIUS: Record<NodeKind, number> = { subject: 9, case: 5.5, teacher: 5 };
const EDGE_ALPHA: Record<EdgeKind, number> = { member: 0.6, shared: 0.22, bridge: 0.55 };
const EDGE_WIDTH: Record<EdgeKind, number> = { member: 1.5, shared: 0.75, bridge: 1 };
const CAMERA = 4;
const SPIN = 0.1; // radians a second
const IDLE_MS = 2500;
/** A stage narrower than this (a phone) is seen more from above and keeps less room at the sides. */
const NARROW = 720;

type Box = { x: number; y: number; w: number; h: number };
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

export function CaseGraph({ packs, tasks = [] }: { packs: Pack[]; tasks?: GraphTask[] }) {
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

  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const probes = useRef<HTMLDivElement>(null);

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
    };

    const spinning = () =>
      !reduced.matches &&
      state.visible &&
      !document.hidden &&
      !state.inside &&
      !state.drag &&
      performance.now() > state.idleUntil;

    const project = () => {
      const { positions: p, reach: ext } = live.current;
      const n = p.length / 3;
      if (state.sx.length !== n) {
        state.sx = new Float32Array(n);
        state.sy = new Float32Array(n);
        state.sz = new Float32Array(n);
        state.ss = new Float32Array(n);
      }
      const cy = Math.cos(state.yaw);
      const sy = Math.sin(state.yaw);
      const cp = Math.cos(state.pitch);
      const sp = Math.sin(state.pitch);
      // Fit the disc to the stage at the current tilt, with room for labels at the sides.
      const tall = ext.up * cp + ext.side * Math.abs(sp);
      const margin = state.w < NARROW ? 24 : 96;
      const r = Math.min((state.w / 2 - margin) / (ext.side * 1.12), (state.h / 2 - 28) / (tall * 1.12));
      for (let i = 0; i < n; i++) {
        const x = p[i * 3];
        const y = p[i * 3 + 1];
        const z = p[i * 3 + 2];
        const x1 = x * cy + z * sy;
        const z1 = -x * sy + z * cy;
        const y2 = y * cp - z1 * sp;
        const z2 = y * sp + z1 * cp;
        const s = CAMERA / (CAMERA + z2);
        state.sx[i] = state.w / 2 + x1 * r * s;
        state.sy[i] = state.h / 2 + y2 * r * s;
        state.sz[i] = z2;
        state.ss[i] = s;
      }
    };

    // Near nodes are solid, far ones fade toward the paper.
    const depth = (z: number) => {
      const far = live.current.palette?.far ?? 0.3;
      return far + (1 - far) * (1 - (z + 1) / 2);
    };

    const draw = () => {
      const { graph: g, palette } = live.current;
      if (!palette || state.w === 0) return;
      const dpr = el.width / state.w;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, state.w, state.h);
      project();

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
        const lit = focus >= 0 && (near.has(e.a) && near.has(e.b));
        const touches = focus >= 0 && (e.a === focus || e.b === focus);
        let alpha = EDGE_ALPHA[e.kind] * depth((state.sz[e.a] + state.sz[e.b]) / 2);
        if (focus >= 0) alpha = lit || touches ? Math.min(1, alpha * 1.6) : alpha * 0.15;
        ctx.globalAlpha = alpha;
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
        const n = g.nodes[i];
        const dim = focus >= 0 && !near.has(i);
        const r = RADIUS[n.kind] * palette.scale * state.ss[i] * (i === focus ? 1.3 : 1);
        ctx.globalAlpha = depth(state.sz[i]) * (dim ? 0.2 : 1);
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

      // Subject names carry a label, and so does the case under the pointer; a paper halo keeps
      // them readable.
      // A label goes right of its dot, else left, below or above it: the first spot on the stage that
      // overlaps no label placed before. With no free spot it waits until the turn makes room. The
      // node under the pointer goes first, then subjects in a fixed order, so labels keep their places.
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      const rank = (i: number) => (i === focus ? 0 : g.nodes[i].kind === 'subject' ? 1 : 2);
      const labelled = g.nodes
        .map((_, i) => i)
        .filter((i) => g.nodes[i].kind === 'subject' || i === focus)
        .sort((a, b) => rank(a) - rank(b));
      const small = state.w < NARROW ? 1 : 0;
      const placed: Box[] = [];
      for (const i of labelled) {
        const n = g.nodes[i];
        const dim = focus >= 0 && !near.has(i);
        ctx.globalAlpha = Math.max(0.35, depth(state.sz[i])) * (dim ? 0.25 : 1);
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
      if (spinning()) state.raf = requestAnimationFrame(frame);
      else state.last = 0;
    };
    const redraw = () => {
      if (!state.raf && state.visible) state.raf = requestAnimationFrame(frame);
    };
    live.current.redraw = redraw;
    const pauseThenSpin = () => {
      state.idleUntil = performance.now() + IDLE_MS;
      window.clearTimeout(state.timer);
      state.timer = window.setTimeout(redraw, IDLE_MS + 50);
    };

    const resize = () => {
      const rect = box.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      // On a phone the first view looks down on the disc, so it fills a narrow, tall stage.
      if (state.w === 0 && rect.width > 0 && rect.width < NARROW) state.pitch = -0.9;
      state.w = rect.width;
      state.h = rect.height;
      el.width = Math.round(rect.width * dpr);
      el.height = Math.round(rect.height * dpr);
      redraw();
    };

    const hit = (x: number, y: number) => {
      const { graph: g } = live.current;
      let best = -1;
      let bestZ = Infinity;
      for (let i = 0; i < g.nodes.length; i++) {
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

    const local = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const { x, y } = local(e);
      state.drag = { x, y, yaw: state.yaw, pitch: state.pitch, moved: false };
      el.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      const { x, y } = local(e);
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
      setHover(hit(x, y));
    };
    const onUp = (e: PointerEvent) => {
      const d = state.drag;
      state.drag = null;
      box.classList.remove('dragging');
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      pauseThenSpin();
      if (d && !d.moved) {
        const { x, y } = local(e);
        const i = hit(x, y);
        const n = i >= 0 ? live.current.graph.nodes[i] : null;
        if (n?.kind === 'subject') window.location.hash = n.packs.length === 1 ? sectionHref(n.packs[0]) : subjectsHref;
        if (n?.kind === 'case') window.location.hash = playHref(n.packs[0], n.caseNumber);
        if (n?.kind === 'teacher' && n.taskId) window.location.hash = taskHref(n.taskId);
      }
    };
    const onCancel = () => {
      state.drag = null;
      box.classList.remove('dragging');
      pauseThenSpin();
    };
    const onEnter = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') state.inside = true;
    };
    const onLeave = () => {
      state.inside = false;
      if (!state.drag) setHover(-1);
      pauseThenSpin();
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onCancel);
    el.addEventListener('pointerenter', onEnter);
    el.addEventListener('pointerleave', onLeave);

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
      el.removeEventListener('pointerenter', onEnter);
      el.removeEventListener('pointerleave', onLeave);
      live.current.redraw = () => {};
    };
  }, []);

  // Rated teacher tasks arrive after the first frame: draw them in even while the map stands still.
  useEffect(() => live.current.redraw(), [graph]);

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
        serif: root.getPropertyValue('--serif').trim() || 'serif',
        sans: root.getPropertyValue('--sans').trim() || 'sans-serif',
        packs: map,
      };
      live.current.redraw();
    });
    return () => cancelAnimationFrame(id);
  }, [theme, lang, packs]);

  const cases = packs.reduce((n, p) => n + p.levels.length, 0);
  return (
    <figure className="graph">
      <div className="graph-stage" ref={stage}>
        <canvas
          ref={canvas}
          role="img"
          aria-label={t('land.graph.aria', { cases, subjects: new Set(packs.map((p) => p.discipline)).size })}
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
            style={{ '--accent': p.accent ?? '#19699c' } as CSSProperties}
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
        <span className="graph-hint">{t('land.graph.hint')}</span>
      </figcaption>
    </figure>
  );
}
