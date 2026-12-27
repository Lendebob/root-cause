import { describe, expect, it } from 'vitest';
import { packs } from '../src/packs';
import { buildGraph, extent, layoutGraph } from '../src/ui/graphLayout';
import { parseRoute, playHref } from '../src/ui/route';

// The landing page's map of every case, and the links into the game it opens.
describe('case graph', () => {
  const graph = buildGraph(packs);
  const count = (kind: string) => graph.nodes.filter((n) => n.kind === kind).length;

  it('has every subject and case once, and no variables', () => {
    expect(count('subject')).toBe(new Set(packs.map((p) => p.discipline)).size);
    expect(count('case')).toBe(packs.reduce((n, p) => n + p.levels.length, 0));
    expect(graph.nodes.length).toBe(count('subject') + count('case'));
  });

  it('names the hubs after the school subjects', () => {
    const named = buildGraph(packs, [], (d) => `subject ${d}`);
    const hubs = named.nodes.filter((n) => n.kind === 'subject').map((n) => n.title);
    expect(hubs.sort()).toEqual([...new Set(packs.map((p) => `subject ${p.discipline}`))].sort());
  });

  it('links each case to its subject', () => {
    const at = (key: string) => graph.nodes.findIndex((n) => n.key === key);
    for (const p of packs) {
      for (const l of p.levels) {
        const member = graph.edges.find((e) => e.kind === 'member' && e.b === at(`c:${p.id}/${l.id}`));
        expect(member?.a).toBe(at(`s:${p.discipline}`));
      }
    }
  });

  it('joins two cases exactly when their mechanisms share a variable', () => {
    const cases = packs.flatMap((p) => p.levels.map((l) => ({ key: `c:${p.id}/${l.id}`, subject: p.discipline, vars: new Set(l.keyPath) })));
    const at = (key: string) => graph.nodes.findIndex((n) => n.key === key);
    for (let i = 0; i < cases.length; i++) {
      for (let j = i + 1; j < cases.length; j++) {
        const share = [...cases[i].vars].some((v) => cases[j].vars.has(v));
        const edge = graph.edges.find((e) => e.a === at(cases[i].key) && e.b === at(cases[j].key));
        expect(!!edge).toBe(share);
        if (edge) expect(edge.kind).toBe(cases[i].subject === cases[j].subject ? 'shared' : 'bridge');
      }
    }
  });

  it('bridges climate and the ocean, the subjects that share CO₂, and leaves no case alone', () => {
    const bridges = graph.edges.filter((e) => e.kind === 'bridge');
    expect(bridges.length).toBeGreaterThan(0);
    for (const e of bridges) {
      expect([graph.nodes[e.a].packs[0], graph.nodes[e.b].packs[0]].sort()).toEqual(['climate', 'ocean']);
    }
    graph.nodes.forEach((_, i) => expect(graph.neighbours[i].length).toBeGreaterThan(0));
  });

  it('grows with a case added to a pack', () => {
    const [first, ...rest] = packs;
    const extra = { ...first, levels: [...first.levels, { ...first.levels[0], id: `${first.id}-extra`, title: 'Extra' }] };
    const grown = buildGraph([extra, ...rest]);
    expect(grown.nodes.length).toBe(graph.nodes.length + 1);
    expect(grown.nodes.some((n) => n.key === `c:${first.id}/${first.id}-extra`)).toBe(true);
  });

  it('lays out the same wide disc on every visit', () => {
    const a = layoutGraph(graph);
    const b = layoutGraph(graph);
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(a.every(Number.isFinite)).toBe(true);
    const reach = extent(a);
    expect(reach.side).toBeLessThanOrEqual(1.0001);
    expect(reach.side).toBeGreaterThan(reach.up);
  });
});

describe('routes', () => {
  it('opens a subject at a given case', () => {
    expect(parseRoute('#/play/dust/3')).toEqual({ page: 'play', packId: 'dust', caseNumber: 3 });
    expect(parseRoute('#/play/dust')).toEqual({ page: 'play', packId: 'dust', caseNumber: undefined });
    expect(parseRoute('#/play/dust/0')).toEqual({ page: 'play', packId: 'dust', caseNumber: undefined });
    expect(parseRoute('#/play/dust/two')).toEqual({ page: 'play', packId: 'dust', caseNumber: undefined });
    expect(parseRoute('#subjects')).toEqual({ page: 'home' });
  });

  it('writes the same address it reads', () => {
    expect(playHref('dust', 3)).toBe('#/play/dust/3');
    expect(playHref('dust')).toBe('#/play/dust');
    expect(playHref()).toBe('#/play');
    expect(parseRoute(playHref('ocean', 5))).toEqual({ page: 'play', packId: 'ocean', caseNumber: 5 });
  });
});
