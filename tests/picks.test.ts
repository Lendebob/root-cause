import { describe, expect, it } from 'vitest';
import { packs } from '../src/packs';
import type { Run } from '../src/ui/journal';
import { bestOf, bestScore, entriesOf, hrefOf, nextCase, slipsFrom, startedFrom, suggestionsFor, tierOf, type Entry } from '../src/ui/picks';
import { bestHref, newTaskHref, parseRoute } from '../src/ui/route';

const entry = (key: string, ratingSum: number, ratingCount: number): Entry => ({
  key,
  title: key,
  packId: 'lake',
  sectionTitle: 'S',
  discipline: 'biology',
  subject: 'biology',
  accent: '#000',
  href: '#/',
  ratingSum,
  ratingCount,
});

const run = (over: Partial<Run>): Run => ({
  at: '2026-12-28T10:00:00.000Z',
  section: 'lake',
  sectionTitle: 'The Green Lake',
  task: 'lake-2',
  taskTitle: 'Algae',
  verdict: 'wrong',
  misconceptions: [],
  hints: 0,
  reveals: 0,
  seconds: 30,
  ...over,
});

describe('BEST: the best-rated tasks', () => {
  it('evens out a lone vote, so many fours beat a single five', () => {
    expect(bestScore({ ratingSum: 5, ratingCount: 1 })).toBe(4);
    const ranked = bestOf([entry('one-five', 5, 1), entry('ten-fours', 46, 10), entry('unrated', 0, 0)]);
    expect(ranked.map((r) => r.key)).toEqual(['ten-fours', 'one-five']);
    expect(ranked[0]).toMatchObject({ rank: 1, tier: 'S' });
    expect(ranked[1]).toMatchObject({ rank: 2, tier: 'A', average: 5 });
  });

  it('keeps ten at most and puts low scores in the lower tiers', () => {
    const many = Array.from({ length: 14 }, (_, i) => entry(`t${i}`, 4 * (i + 1), i + 1));
    expect(bestOf(many)).toHaveLength(10);
    expect([tierOf(4.3), tierOf(4.29), tierOf(3.8), tierOf(3.2), tierOf(3.19)]).toEqual(['S', 'A', 'A', 'B', 'C']);
  });

  it('lists our cases and teachers’ tasks with links to play them', () => {
    const lake = packs[0];
    const all = entriesOf(packs, { [lake.levels[1].id]: { ratingSum: 9, ratingCount: 2 } }, new Map(), packs);
    expect(all).toHaveLength(packs.reduce((n, p) => n + p.levels.length, 0));
    expect(all.find((e) => e.key === lake.levels[1].id)).toMatchObject({ href: `#/play/${lake.id}/2`, ratingCount: 2 });
  });
});

describe('Home: started tasks and what to try next', () => {
  it('lists started, unsolved tasks, the latest first', () => {
    const runs = [
      run({ task: 'lake-2', at: '2026-12-28T10:00:00Z' }),
      run({ task: 'lake-3', taskTitle: 'Save', at: '2026-12-28T10:05:00Z', verdict: 'lucky' }),
      run({ task: 'lake-2', at: '2026-12-28T10:10:00Z', verdict: 'shallow' }),
      run({ task: 'lake-4', at: '2026-12-28T10:20:00Z' }),
      run({ task: 'lake-4', at: '2026-12-28T10:21:00Z', verdict: 'deep' }),
    ];
    expect(startedFrom(runs, { 'lake-3': 0 })).toEqual([
      expect.objectContaining({ task: 'lake-2', runs: 2, last: 'shallow' }),
      expect.objectContaining({ task: 'lake-3', runs: 1, last: 'lucky' }),
    ]);
    expect(startedFrom(runs, { 'lake-2': 2 }).map((s) => s.task)).toEqual(['lake-3']);
  });

  it('counts each misconception once per case', () => {
    const fish = { id: 'fert-toxic', name: 'Fertiliser poisons the fish' };
    const runs = [run({ misconceptions: [fish] }), run({ misconceptions: [fish] }), run({ task: 'lake-3', misconceptions: [fish] })];
    expect(slipsFrom(runs)).toEqual([{ name: fish.name, cases: 2 }]);
  });

  it('links a journal case to our case by number and to a teacher task by id', () => {
    expect(hrefOf({ section: 'lake', task: 'lake-2' }, packs)).toBe('#/play/lake/2');
    expect(hrefOf({ section: 'abc', task: 'c-xyz' }, packs)).toBe('#/task/xyz');
    expect(hrefOf({ section: 'gone', task: 'gone-1' }, packs)).toBeNull();
  });

  it('suggests the next case in a section begun, then a first case in each untouched subject', () => {
    const lake = packs[0];
    const progress = { [lake.levels[0].id]: 3 };
    const picks = suggestionsFor(packs, progress, new Set(), new Set([lake.levels[1].id]), [], 20);
    expect(picks[0]).toMatchObject({ key: lake.levels[2].id, why: { key: 'next' } });
    const firsts = picks.filter((p) => p.why.key === 'new');
    expect(firsts.every((p) => p.discipline !== lake.discipline)).toBe(true);
    expect(new Set(firsts.map((p) => p.discipline)).size).toBe(firsts.length);
  });

  it('suggests well-rated tasks the learner has not solved', () => {
    const top = entry('market-2', 14, 3);
    const picks = suggestionsFor(packs, {}, new Set(), new Set(), [top, entry('meh', 6, 3)], 20);
    expect(picks.find((p) => p.key === 'market-2')).toMatchObject({ why: { key: 'loved', count: 3 } });
    expect(picks.some((p) => p.key === 'meh')).toBe(false);
  });

  it('skips a well-rated task that is already suggested as the next one', () => {
    const lake = packs[0];
    const next = entry(lake.levels[1].id, 15, 3);
    const other = entry('heat-1', 9, 2);
    const picks = suggestionsFor(packs, { [lake.levels[0].id]: 3 }, new Set(), new Set(), [next, other], 20);
    expect(picks.filter((p) => p.key === next.key)).toHaveLength(1);
    expect(picks.find((p) => p.key === 'heat-1')).toMatchObject({ why: { key: 'loved' } });
  });

  it('starts with the first unsolved case', () => {
    expect(nextCase(packs, { [packs[0].levels[0].id]: 1 })).toMatchObject({ pack: packs[0], n: 2 });
  });
});

describe('routes', () => {
  it('opens BEST and the editor at the AI helper', () => {
    expect(parseRoute(bestHref)).toEqual({ page: 'best' });
    expect(parseRoute('#/')).toEqual({ page: 'home' });
    expect(parseRoute(newTaskHref('lake', true))).toEqual({ page: 'edit', packId: 'lake', ai: true });
    expect(parseRoute(newTaskHref('lake'))).toEqual({ page: 'edit', packId: 'lake' });
  });
});
