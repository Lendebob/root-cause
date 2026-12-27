import { describe, expect, it } from 'vitest';
import { diagnose } from '../src/engine/diagnose';
import { buildFeedback } from '../src/engine/feedback';
import { findLoops } from '../src/engine/loops';
import { nextReveal } from '../src/engine/reveal';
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

describe('climate traps', () => {
  const pack = findPack('climate') as Pack;

  it('case 1: "the ozone hole lets heat in" is the right answer for the wrong reason', () => {
    const level = pack.levels[0];
    const d = diagnose(pack, level, [L('fuel', 'ozone', -1), L('ozone', 'temp', -1)]);
    expect(d.answerCorrect).toBe(true);
    expect(d.verdict).toBe('lucky');
    expect(d.misconceptions.map((m) => m.id).sort()).toEqual(['fuel-ozone-hole', 'ozone-hole-heat']);
    const chain = [L('fuel', 'co2', 1), L('co2', 'escape', -1), L('escape', 'temp', -1)];
    expect(diagnose(pack, level, chain).verdict).toBe('deep');
  });

  it('case 2: "melting sea ice raises the sea" is the right answer for the wrong reason', () => {
    const level = pack.levels[1];
    const d = diagnose(pack, level, [L('temp', 'seaice', -1), L('seaice', 'sea', -1)]);
    expect(d.answerCorrect).toBe(true);
    expect(d.verdict).toBe('lucky');
    expect(d.misconceptions.map((m) => m.id)).toEqual(['seaice-raises-sea']);
    expect(diagnose(pack, level, [L('temp', 'landice', -1), L('landice', 'sea', -1)]).verdict).toBe('deep');
  });
});

describe('diagnose with a feedback loop (climate, case 3)', () => {
  const pack = findPack('climate') as Pack;
  const level = pack.levels[2];
  const chain = [L('co2', 'escape', -1), L('escape', 'temp', -1), L('temp', 'seaice', -1)];
  const loop = [L('seaice', 'reflect', 1), L('reflect', 'temp', -1)];

  it('the chain and the loop together are deep', () => {
    const d = diagnose(pack, level, [...chain, ...loop]);
    expect(d.verdict).toBe('deep');
    expect(d.loopStatus).toBe('ok');
    expect(d.learnerLoop?.kind).toBe('R');
  });

  it('the chain without the loop is shallow and asks for the loop', () => {
    const d = diagnose(pack, level, chain);
    expect(d.verdict).toBe('shallow');
    expect(d.loopStatus).toBe('missing');
    const f = buildFeedback(pack, level, d);
    expect(f.title).toBe("Right answer. But the story doesn't stop there");
    expect(f.question).toBe(level.loop?.question);
  });

  it('a loop with a wrong sign is the right answer for the wrong reason', () => {
    const d = diagnose(pack, level, [...chain, L('seaice', 'reflect', 1), L('reflect', 'temp', 1)]);
    expect(d.verdict).toBe('lucky');
    expect(d.loopStatus).toBe('wrong');
    expect(d.learnerLoop?.kind).toBe('B');
    expect(d.misconceptions.map((m) => m.id)).toEqual(['reflection-heats']);
  });

  it('a wrong loop sign that is no known misconception still gets loop feedback', () => {
    const d = diagnose(pack, level, [...chain, L('seaice', 'reflect', -1), L('reflect', 'temp', -1)]);
    expect(d.verdict).toBe('lucky');
    expect(d.misconceptions).toEqual([]);
    expect(buildFeedback(pack, level, d).focusLinks).toEqual(['seaice->reflect']);
  });

  it('a loop closed by a link that skips a step is shallow', () => {
    const d = diagnose(pack, level, [...chain, L('seaice', 'temp', -1)]);
    expect(d.verdict).toBe('shallow');
    expect(d.loopStatus).toBe('shortcut');
    expect(buildFeedback(pack, level, d).focusLinks).toEqual(['seaice->temp']);
  });

  it('a link that skips across the start of the loop is recognised too', () => {
    // reflect -> seaice jumps over reflect -> temp -> seaice
    const d = diagnose(pack, level, [...chain, L('seaice', 'reflect', 1), L('reflect', 'seaice', 1)]);
    expect(d.loopStatus).toBe('shortcut');
    expect(d.verdict).toBe('shallow');
  });

  it('the last-resort hint adds the missing loop links one at a time', () => {
    let links: CausalLink[] = [...chain];
    for (let i = 0; i < 3; i++) {
      const r = nextReveal(pack, level, links);
      if (!r) break;
      expect(r.kind).toBe('add');
      links = [...links, r.link];
    }
    expect(diagnose(pack, level, links).verdict).toBe('deep');
  });
});
