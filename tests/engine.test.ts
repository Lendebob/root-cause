import { describe, expect, it } from 'vitest';
import { diagnose } from '../src/engine/diagnose';
import { buildFeedback } from '../src/engine/feedback';
import { findLoops } from '../src/engine/loops';
import { simulate } from '../src/engine/simulate';
import type { CausalLink, Pack } from '../src/engine/types';
import { findPack } from '../src/packs';

const L = (from: string, to: string, sign: 1 | -1, strength?: 1 | 2 | 3): CausalLink => ({ from, to, sign, strength });

describe('simulate', () => {
  it('multiplies signs along a chain', () => {
    const sim = simulate([L('a', 'b', 1), L('b', 'c', -1), L('c', 'd', -1)], { var: 'a', dir: 1 });
    expect(sim.effects).toMatchObject({ a: 'up', b: 'up', c: 'down', d: 'up' });
    expect(sim.depth).toMatchObject({ a: 0, b: 1, c: 2, d: 3 });
  });

  it('propagates a decrease', () => {
    const sim = simulate([L('a', 'b', -1), L('b', 'c', 1)], { var: 'a', dir: 1 });
    expect(sim.effects.c).toBe('down');
    const sim2 = simulate([L('a', 'b', -1), L('b', 'c', 1)], { var: 'a', dir: -1 });
    expect(sim2.effects.c).toBe('up');
  });

  it('marks equally strong competing effects as mixed', () => {
    const links = [L('a', 'b', 1), L('b', 'd', 1), L('a', 'c', 1), L('c', 'd', -1)];
    expect(simulate(links, { var: 'a', dir: 1 }).effects.d).toBe('mixed');
  });

  it('lets strength settle competing effects', () => {
    const links = [L('a', 'b', 1), L('b', 'd', 1, 1), L('a', 'c', 1), L('c', 'd', -1, 3)];
    expect(simulate(links, { var: 'a', dir: 1 }).effects.d).toBe('down');
  });

  it('does not loop forever on cycles and leaves unreachable nodes out', () => {
    const sim = simulate([L('a', 'b', 1), L('b', 'c', 1), L('c', 'a', 1), L('x', 'y', 1)], { var: 'a', dir: 1 });
    expect(sim.effects).toMatchObject({ a: 'up', b: 'up', c: 'up' });
    expect(sim.effects.y).toBeUndefined();
  });
});

describe('findLoops', () => {
  it('classifies reinforcing and balancing loops', () => {
    const loops = findLoops([L('t', 'ice', -1), L('ice', 'albedo', 1), L('albedo', 't', -1), L('g', 'i', 1), L('i', 'g', -1)]);
    const kinds = loops.map((l) => `${l.kind}:${[...l.nodes].sort().join(',')}`).sort();
    expect(kinds).toEqual(['B:g,i', 'R:albedo,ice,t']);
  });
});

describe('diagnose on the lake, case 1', () => {
  const pack = findPack('lake') as Pack;
  const level = pack.levels[0];
  const verdictOf = (links: CausalLink[]) => diagnose(pack, level, links).verdict;
  const chain = [L('fert', 'algae', 1), L('algae', 'decomp', 1), L('decomp', 'oxygen', -1), L('oxygen', 'fish', 1)];

  it('right answer, right reason', () => {
    expect(verdictOf(chain)).toBe('deep');
  });

  it('right answer, wrong reason: "fertilizer is poison"', () => {
    const d = diagnose(pack, level, [L('fert', 'fish', -1)]);
    expect(d.answerCorrect).toBe(true);
    expect(d.verdict).toBe('lucky');
    expect(d.misconceptions.map((m) => m.id)).toEqual(['fert-toxic']);
    expect(buildFeedback(pack, level, d).title).toBe('Right answer, wrong reason');
  });

  it('right answer, wrong reason: two sign errors cancel out', () => {
    const links = [L('fert', 'algae', 1), L('algae', 'decomp', 1), L('decomp', 'oxygen', 1), L('oxygen', 'fish', -1)];
    const d = diagnose(pack, level, links);
    expect(d.answerCorrect).toBe(true);
    expect(d.verdict).toBe('lucky');
  });

  it('right answer, shallow reason: a step is skipped', () => {
    const d = diagnose(pack, level, [L('fert', 'algae', 1), L('algae', 'fish', -1)]);
    expect(d.verdict).toBe('shallow');
    expect(buildFeedback(pack, level, d).focusLinks).toEqual(['algae->fish']);
  });

  it('wrong answer names the misconception "more algae, more oxygen"', () => {
    const d = diagnose(pack, level, [L('fert', 'algae', 1), L('algae', 'oxygen', 1), L('oxygen', 'fish', 1)]);
    expect(d.verdict).toBe('wrong');
    expect(d.misconceptions.map((m) => m.id)).toContain('algae-oxygen-wins');
  });

  it('competing effects of equal strength are wrong until strength is set', () => {
    const both = [...chain, L('algae', 'oxygen', 1)];
    expect(verdictOf(both)).toBe('wrong');
    const settled = [...chain.slice(0, 2), L('decomp', 'oxygen', -1, 3), chain[3], L('algae', 'oxygen', 1, 1)];
    expect(verdictOf(settled)).toBe('deep');
  });

  it('either making decomposition strong or photosynthesis weak settles the conflict', () => {
    const strongDecomp = [...chain.slice(0, 2), L('decomp', 'oxygen', -1, 3), chain[3], L('algae', 'oxygen', 1)];
    const weakAlgae = [...chain, L('algae', 'oxygen', 1, 1)];
    expect(verdictOf(strongDecomp)).toBe('deep');
    expect(verdictOf(weakAlgae)).toBe('deep');
  });

  it('a strong but wrong photosynthesis link makes the answer wrong', () => {
    expect(verdictOf([...chain, L('algae', 'oxygen', 1, 3)])).toBe('wrong');
  });

  it('an empty model does not reach the target', () => {
    const d = diagnose(pack, level, []);
    expect(d.verdict).toBe('wrong');
    expect(buildFeedback(pack, level, d).title).toBe('Your model does not reach the target yet');
  });
});
