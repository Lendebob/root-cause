import { diagnose, keyPathSolution, levelExpertLinks } from './diagnose';
import { simulate } from './simulate';
import { linkId, type Pack } from './types';

/**
 * Checks that a pack is consistent and every case can be solved. Run by the test suite,
 * so a pack written by hand, by a script or by an AI fails loudly instead of shipping broken.
 */
export function validatePack(pack: Pack): string[] {
  const errors: string[] = [];
  const err = (msg: string) => errors.push(`${pack.id}: ${msg}`);

  if (pack.mechanic !== 'causal') err(`unknown mechanic "${pack.mechanic}"`);

  const varIds = new Set<string>();
  for (const v of pack.variables) {
    if (varIds.has(v.id)) err(`duplicate variable "${v.id}"`);
    varIds.add(v.id);
  }

  const linkIds = new Set<string>();
  for (const l of pack.links) {
    const id = linkId(l.from, l.to);
    if (!varIds.has(l.from) || !varIds.has(l.to)) err(`link ${id} uses an unknown variable`);
    if (l.from === l.to) err(`link ${id} is a self-loop`);
    if (linkIds.has(id)) err(`duplicate link ${id}`);
    if (l.sign !== 1 && l.sign !== -1) err(`link ${id} has sign ${l.sign}`);
    if (l.strength !== undefined && ![1, 2, 3].includes(l.strength)) err(`link ${id} has strength ${l.strength}`);
    if (!l.why?.trim()) err(`link ${id} has no explanation`);
    linkIds.add(id);
  }

  const levelIds = new Set<string>();
  for (const level of pack.levels) {
    const at = `level ${level.id}`;
    if (levelIds.has(level.id)) err(`duplicate ${at}`);
    levelIds.add(level.id);

    for (const v of level.vars) if (!varIds.has(v)) err(`${at} uses unknown variable "${v}"`);
    const vars = new Set(level.vars);
    if (!vars.has(level.intervention.var)) err(`${at}: intervention is not among its variables`);
    for (const t of level.targets) if (!vars.has(t.var)) err(`${at}: target "${t.var}" is not among its variables`);
    if (level.hints.length === 0) err(`${at} has no hints`);

    const kp = level.keyPath;
    if (kp.length < 2) err(`${at}: key path is too short`);
    if (kp[0] !== level.intervention.var) err(`${at}: key path must start at the intervention`);
    if (!level.targets.some((t) => t.var === kp[kp.length - 1])) err(`${at}: key path must end at a target`);
    for (let i = 0; i < kp.length - 1; i++) {
      if (!linkIds.has(linkId(kp[i], kp[i + 1]))) err(`${at}: key step ${linkId(kp[i], kp[i + 1])} is not an expert link`);
    }

    if (level.loop) {
      const lv = level.loop.vars;
      if (lv.length < 2) err(`${at}: a loop needs at least 2 variables`);
      if (new Set(lv).size !== lv.length) err(`${at}: the loop repeats a variable`);
      for (const v of lv) if (!vars.has(v)) err(`${at}: loop variable "${v}" is not among its variables`);
      let product = 1;
      lv.forEach((from, i) => {
        const to = lv[(i + 1) % lv.length];
        const l = pack.links.find((x) => x.from === from && x.to === to);
        if (l) product *= l.sign;
        else err(`${at}: loop step ${linkId(from, to)} is not an expert link`);
      });
      const kind = product > 0 ? 'R' : 'B';
      if (kind !== level.loop.kind) err(`${at}: the loop's signs make it "${kind}", the level says "${level.loop.kind}"`);
    }

    const reality = simulate(levelExpertLinks(pack, level), level.intervention);
    for (const t of level.targets) {
      const got = reality.effects[t.var] ?? 'none';
      if (got !== t.expect) err(`${at}: expert model gives ${t.var} "${got}", level expects "${t.expect}"`);
    }

    const solution = keyPathSolution(pack, level);
    const solved = diagnose(pack, level, solution);
    if (solved.verdict !== 'deep') err(`${at}: the key path solution is judged "${solved.verdict}", not "deep"`);
    if (level.loop) {
      if (solved.loopStatus !== 'ok') err(`${at}: the solution does not close the loop (loop "${solved.loopStatus}")`);
      // The loop is a bonus: the chain alone solves the case, and does not close the loop by itself.
      const chainOnly = solution.filter((l) => kp.some((v, i) => v === l.from && kp[i + 1] === l.to));
      const chain = diagnose(pack, level, chainOnly);
      if (chain.verdict !== 'deep') err(`${at}: the key path without the loop is judged "${chain.verdict}", not "deep"`);
      if (chain.loopStatus === 'ok') err(`${at}: the key path alone already closes the loop, so it is no bonus`);
    }

    for (const m of pack.misconceptions) {
      if (!vars.has(m.match.from) || !vars.has(m.match.to)) continue;
      const withIt = solution
        .filter((l) => linkId(l.from, l.to) !== linkId(m.match.from, m.match.to))
        .concat({ from: m.match.from, to: m.match.to, sign: m.match.sign });
      const result = diagnose(pack, level, withIt);
      const expected = (m.when ?? 'any') === 'wrong' ? 'wrong' : undefined;
      if (result.verdict === 'deep') err(`${at}: misconception "${m.id}" added to the solution is still judged "deep"`);
      if (expected && result.verdict !== expected) err(`${at}: misconception "${m.id}" should make the answer wrong`);
      if (!result.misconceptions.some((x) => x.id === m.id)) err(`${at}: misconception "${m.id}" is not recognised`);
    }
  }

  for (const m of pack.misconceptions) {
    if (!varIds.has(m.match.from) || !varIds.has(m.match.to)) err(`misconception "${m.id}" uses an unknown variable`);
  }
  return errors;
}
