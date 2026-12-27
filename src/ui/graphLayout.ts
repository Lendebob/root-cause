import type { Pack } from '../engine/types';

// The landing page's map of every case: sections and their cases, and the teachers' tasks that
// people rated well. Two cases are joined when their mechanisms share a variable, inside a section
// and across sections (CO₂ joins climate and the ocean). Built from the packs and the rated tasks,
// so a new case joins the map by itself. Pure data and layout; drawing lives in CaseGraph.tsx.

export type NodeKind = 'subject' | 'case' | 'teacher';
/** member: subject and case. shared: two cases of one subject. bridge: cases of two subjects. */
export type EdgeKind = 'member' | 'shared' | 'bridge';

export interface GraphNode {
  key: string;
  kind: NodeKind;
  /** The node's pack, as a list so drawing code reads every node the same way. */
  packs: string[];
  /** 1-based, for cases. */
  caseNumber?: number;
  /** For a teacher's task. */
  taskId?: string;
  title: string;
}

/** A teacher's task on the map. */
export interface GraphTask {
  id: string;
  packId: string;
  title: string;
  keyPath: string[];
}

export interface GraphEdge {
  a: number;
  b: number;
  kind: EdgeKind;
  /** The pack whose colour the edge takes; empty for a bridge between two subjects. */
  pack: string;
}

export interface CaseGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  neighbours: number[][];
}

export function buildGraph(packs: Pack[], tasks: GraphTask[] = []): CaseGraph {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const mechanism: Set<string>[] = [];

  for (const p of packs) {
    const hub = nodes.push({ key: `s:${p.id}`, kind: 'subject', packs: [p.id], title: p.title }) - 1;
    mechanism[hub] = new Set();
    p.levels.forEach((l, i) => {
      const c = nodes.push({ key: `c:${p.id}/${l.id}`, kind: 'case', packs: [p.id], caseNumber: i + 1, title: l.title }) - 1;
      mechanism[c] = new Set(l.keyPath);
      edges.push({ a: hub, b: c, kind: 'member', pack: p.id });
    });
    for (const x of tasks) {
      if (x.packId !== p.id) continue;
      const c = nodes.push({ key: `t:${x.id}`, kind: 'teacher', packs: [p.id], taskId: x.id, title: x.title }) - 1;
      mechanism[c] = new Set(x.keyPath);
      edges.push({ a: hub, b: c, kind: 'member', pack: p.id });
    }
  }

  for (let a = 0; a < nodes.length; a++) {
    if (nodes[a].kind === 'subject') continue;
    for (let b = a + 1; b < nodes.length; b++) {
      if (nodes[b].kind === 'subject' || ![...mechanism[a]].some((v) => mechanism[b].has(v))) continue;
      const same = nodes[a].packs[0] === nodes[b].packs[0];
      edges.push({ a, b, kind: same ? 'shared' : 'bridge', pack: same ? nodes[a].packs[0] : '' });
    }
  }

  const neighbours = nodes.map(() => [] as number[]);
  for (const e of edges) {
    neighbours[e.a].push(e.b);
    neighbours[e.b].push(e.a);
  }
  return { nodes, edges, neighbours };
}

/** A small seeded generator, so the map has the same shape on every visit. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const REST: Record<EdgeKind, number> = { member: 0.3, shared: 0.34, bridge: 0.55 };

/**
 * A 3D force layout: nodes push each other apart, edges pull like springs, and a pull toward the
 * middle, stronger up and down than sideways, settles the subjects into a wide disc that fits a
 * wide page. Returns x, y, z per node, scaled so the farthest node sits at radius 1. Runs once;
 * the page only turns the result.
 */
export function layoutGraph(graph: CaseGraph, iterations = 300): Float64Array {
  const { nodes, edges } = graph;
  const n = nodes.length;
  const p = new Float64Array(n * 3);
  const v = new Float64Array(n * 3);
  const rand = mulberry32(20261227);

  // Subjects start on a ring; everything else starts near its subject.
  const packIds = nodes.filter((x) => x.kind === 'subject').map((x) => x.packs[0]);
  const hub = new Map<string, number[]>();
  packIds.forEach((id, i) => {
    const a = (i / packIds.length) * Math.PI * 2;
    hub.set(id, [Math.cos(a) * 0.9, (i % 2 ? 0.12 : -0.12), Math.sin(a) * 0.9]);
  });
  nodes.forEach((node, i) => {
    const hs = node.packs.map((id) => hub.get(id) ?? [0, 0, 0]);
    const jitter = node.kind === 'subject' ? 0 : 0.35;
    for (let d = 0; d < 3; d++) {
      p[i * 3 + d] = hs.reduce((s, h) => s + h[d], 0) / hs.length + (rand() - 0.5) * jitter;
    }
  });

  for (let it = 0; it < iterations; it++) {
    const heat = 1 - it / iterations;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = p[i * 3] - p[j * 3];
        const dy = p[i * 3 + 1] - p[j * 3 + 1];
        const dz = p[i * 3 + 2] - p[j * 3 + 2];
        const d2 = dx * dx + dy * dy + dz * dz + 1e-3;
        const f = 0.0006 / (d2 * Math.sqrt(d2));
        v[i * 3] += dx * f;
        v[i * 3 + 1] += dy * f;
        v[i * 3 + 2] += dz * f;
        v[j * 3] -= dx * f;
        v[j * 3 + 1] -= dy * f;
        v[j * 3 + 2] -= dz * f;
      }
    }
    for (const e of edges) {
      const dx = p[e.b * 3] - p[e.a * 3];
      const dy = p[e.b * 3 + 1] - p[e.a * 3 + 1];
      const dz = p[e.b * 3 + 2] - p[e.a * 3 + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      const f = (0.05 * (d - REST[e.kind])) / d;
      v[e.a * 3] += dx * f;
      v[e.a * 3 + 1] += dy * f;
      v[e.a * 3 + 2] += dz * f;
      v[e.b * 3] -= dx * f;
      v[e.b * 3 + 1] -= dy * f;
      v[e.b * 3 + 2] -= dz * f;
    }
    for (let k = 0; k < n * 3; k++) {
      const pull = k % 3 === 1 ? 0.03 : 0.005;
      v[k] = (v[k] - p[k] * pull) * 0.6;
      p[k] += v[k] * (0.2 + 0.8 * heat);
    }
  }

  // Centre on the middle and scale to the unit sphere.
  for (let d = 0; d < 3; d++) {
    let mean = 0;
    for (let i = 0; i < n; i++) mean += p[i * 3 + d];
    mean /= n || 1;
    for (let i = 0; i < n; i++) p[i * 3 + d] -= mean;
  }
  // A lone outlier should not shrink the whole map: scale by the 98th percentile radius.
  const radii = Array.from({ length: n }, (_, i) => Math.hypot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])).sort((a, b) => a - b);
  const far = radii[Math.min(n - 1, Math.floor(n * 0.98))] ?? 0;
  if (far > 0) for (let k = 0; k < n * 3; k++) p[k] /= far;
  return p;
}

/** How far the map reaches sideways (in the x–z plane) and up and down, at the 98th percentile. */
export function extent(p: Float64Array) {
  const n = p.length / 3;
  const side: number[] = [];
  const up: number[] = [];
  for (let i = 0; i < n; i++) {
    side.push(Math.hypot(p[i * 3], p[i * 3 + 2]));
    up.push(Math.abs(p[i * 3 + 1]));
  }
  const at = (xs: number[]) => xs.sort((a, b) => a - b)[Math.min(n - 1, Math.floor(n * 0.98))] ?? 1;
  return { side: at(side) || 1, up: at(up) || 1 };
}
