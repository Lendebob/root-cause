import { normalizeLinks } from './simulate';
import type { CausalLink, LoopKind } from './types';

export interface FeedbackLoop {
  nodes: string[];
  /** R: reinforcing (product of signs +), B: balancing (product of signs -). */
  kind: LoopKind;
}

/** All simple cycles, each found once from its smallest node id. Graphs here are small. */
export function findLoops(links: CausalLink[], limit = 50): FeedbackLoop[] {
  const clean = normalizeLinks(links);
  const nodes = [...new Set(clean.flatMap((l) => [l.from, l.to]))].sort();
  const order = new Map(nodes.map((n, i) => [n, i]));
  const out = new Map<string, CausalLink[]>();
  for (const l of clean) {
    const list = out.get(l.from);
    if (list) list.push(l);
    else out.set(l.from, [l]);
  }

  const loops: FeedbackLoop[] = [];
  for (const start of nodes) {
    const startIndex = order.get(start)!;
    const path = [start];
    const onPath = new Set(path);
    const walk = (node: string, sign: number) => {
      for (const l of out.get(node) ?? []) {
        if (loops.length >= limit) return;
        if (l.to === start) {
          loops.push({ nodes: [...path], kind: sign * l.sign > 0 ? 'R' : 'B' });
          continue;
        }
        if (onPath.has(l.to) || order.get(l.to)! < startIndex) continue;
        onPath.add(l.to);
        path.push(l.to);
        walk(l.to, sign * l.sign);
        onPath.delete(l.to);
        path.pop();
      }
    };
    walk(start, 1);
  }
  return loops;
}
