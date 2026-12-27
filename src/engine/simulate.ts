import { DEFAULT_STRENGTH, linkId, type CausalLink, type Effect, type Intervention, type Strength } from './types';

export interface PathInfo {
  nodes: string[];
  /** Product of the signed weights of the path's links (path-tracing rule of path analysis). */
  value: number;
}

/** Powers of two, so products and sums stay exact and ties are detected exactly. */
export const STRENGTH_WEIGHT: Record<Strength, number> = { 1: 0.5, 2: 1, 3: 2 };

export interface SimResult {
  effects: Record<string, Effect>;
  /** Signed sum of all path values per variable. */
  score: Record<string, number>;
  /** Length of the shortest path from the intervention: the ripple's arrival step. */
  depth: Record<string, number>;
  paths: Record<string, PathInfo[]>;
  /** Links that lie on at least one path from the intervention. */
  activeLinks: Set<string>;
}

const MAX_DEPTH = 8;
const MAX_PATHS = 5000;

/** Drop self-loops and keep the last link for each from->to pair. */
export function normalizeLinks<T extends CausalLink>(links: T[]): T[] {
  const byId = new Map<string, T>();
  for (const l of links) if (l.from !== l.to) byId.set(linkId(l.from, l.to), l);
  return [...byId.values()];
}

/**
 * Qualitative signed-graph simulation.
 * Every simple path from the intervention carries the product of its links' signed weights
 * (weak 0.5, normal 1, strong 2), as in the path-tracing rule of linear path analysis.
 * A variable's effect is the sign of the sum over its paths. A zero sum with paths present means
 * two equally strong effects pull against each other ('mixed'). Paths that share a final link are
 * scaled alike, so a variable downstream of a settled conflict follows the settled result.
 */
export function simulate(links: CausalLink[], intervention: Intervention, maxDepth = MAX_DEPTH): SimResult {
  const out = new Map<string, CausalLink[]>();
  for (const l of normalizeLinks(links)) {
    const list = out.get(l.from);
    if (list) list.push(l);
    else out.set(l.from, [l]);
  }

  const start = intervention.var;
  const score: Record<string, number> = {};
  const depth: Record<string, number> = { [start]: 0 };
  const paths: Record<string, PathInfo[]> = {};
  const activeLinks = new Set<string>();
  const onPath = new Set<string>([start]);
  const nodeStack: string[] = [start];
  const linkStack: string[] = [];
  let pathCount = 0;

  const walk = (node: string, value: number) => {
    if (linkStack.length >= maxDepth) return;
    for (const l of out.get(node) ?? []) {
      if (onPath.has(l.to) || pathCount >= MAX_PATHS) continue;
      const v = value * l.sign * STRENGTH_WEIGHT[l.strength ?? DEFAULT_STRENGTH];
      onPath.add(l.to);
      nodeStack.push(l.to);
      linkStack.push(linkId(l.from, l.to));
      pathCount++;

      score[l.to] = (score[l.to] ?? 0) + v;
      (paths[l.to] ??= []).push({ nodes: [...nodeStack], value: v });
      for (const id of linkStack) activeLinks.add(id);
      const d = linkStack.length;
      if (depth[l.to] === undefined || d < depth[l.to]) depth[l.to] = d;

      walk(l.to, v);
      onPath.delete(l.to);
      nodeStack.pop();
      linkStack.pop();
    }
  };
  walk(start, intervention.dir);

  const effects: Record<string, Effect> = { [start]: intervention.dir > 0 ? 'up' : 'down' };
  for (const [id, v] of Object.entries(score)) {
    if (id !== start) effects[id] = v > 0 ? 'up' : v < 0 ? 'down' : 'mixed';
  }
  return { effects, score, depth, paths, activeLinks };
}

export const effectOf = (sim: SimResult, id: string): Effect => sim.effects[id] ?? 'none';

/** Links on paths that end at any of the given variables. */
export function linksReaching(sim: SimResult, targets: string[]): Set<string> {
  const set = new Set<string>();
  for (const t of targets) {
    for (const p of sim.paths[t] ?? []) {
      for (let i = 0; i < p.nodes.length - 1; i++) set.add(linkId(p.nodes[i], p.nodes[i + 1]));
    }
  }
  return set;
}
