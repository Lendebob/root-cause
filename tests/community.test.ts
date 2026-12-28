import { describe, expect, it } from 'vitest';
import { diagnose } from '../src/engine/diagnose';
import { simulate } from '../src/engine/simulate';
import { parseDraft } from '../src/community/draft';
import { spamProblems } from '../src/community/spam';
import { chainsFor, checkTask, emptyFields, expertPaths, fromDoc, onGraph, reachable, targetsFor, type TaskFields } from '../src/community/task';
import { findPack, packs } from '../src/packs';
import { buildGraph } from '../src/ui/graphLayout';
import { parseRoute, sectionHref, taskHref, editTaskHref, newTaskHref } from '../src/ui/route';
import { levelExpertLinks } from '../src/engine/diagnose';

// Tasks written by teachers: the checks before saving, the answer worked out from the section's
// model, the AI helper's draft, and where the tasks show up.

const lake = findPack('lake')!;

function lakeTask(over: Partial<TaskFields> = {}): TaskFields {
  return {
    ...emptyFields('lake', 'en'),
    title: 'Fish in the pond',
    brief: 'A farm next to the school pond starts using much more fertiliser. By August, the caretaker finds dead fish on the shore.',
    question: 'What happens to the fish, and why?',
    change: { var: 'fert', dir: 1 },
    target: 'fish',
    keyPath: ['fert', 'algae', 'decomp', 'oxygen', 'fish'],
    extras: ['boats'],
    hints: ['Start with what fertiliser feeds.', 'What do bacteria use up when they break down dead algae?'],
    ...over,
  };
}

const keys = (f: TaskFields) => checkTask(lake, f).problems.map((p) => p.key);

describe('teacher tasks', () => {
  it('accepts a complete task and works out its answer from the model', () => {
    const { level, problems } = checkTask(lake, lakeTask(), 'abc');
    expect(problems).toEqual([]);
    expect(level.id).toBe('c-abc');
    expect(level.vars).toEqual(['fert', 'algae', 'decomp', 'oxygen', 'fish', 'boats']);
    // More fertiliser means fewer fish in the lake's own model, so the task can't claim otherwise.
    expect(level.targets).toEqual([{ var: 'fish', expect: 'down' }]);
  });

  it('can be won by drawing the chain the teacher chose', () => {
    const { level, pack } = checkTask(lake, lakeTask(), 'abc');
    const result = diagnose(pack, level, levelExpertLinks(pack, level));
    expect(result.answerCorrect).toBe(true);
    expect(result.verdict).toBe('deep');
  });

  it('turns the answer round when the change is turned round', () => {
    const { level } = checkTask(lake, lakeTask({ change: { var: 'fert', dir: -1 } }));
    expect(level.targets[0].expect).toBe('up');
  });

  it('names each missing or broken part', () => {
    expect(keys(lakeTask({ title: 'Hi' }))).toContain('check.title');
    expect(keys(lakeTask({ brief: 'Too short.' }))).toContain('check.brief');
    expect(keys(lakeTask({ question: 'Why?' }))).toContain('check.question');
    expect(keys(lakeTask({ hints: ['', ''] }))).toContain('check.hints');
    expect(keys(lakeTask({ change: { var: 'nope', dir: 1 } }))).toContain('check.change');
    expect(keys(lakeTask({ target: 'fert' }))).toContain('check.target');
    expect(keys(lakeTask({ extras: ['algae'] }))).toContain('check.extras');
    expect(keys(lakeTask({ keyPath: ['fert', 'oxygen', 'fish'] }))).toContain('check.path');
    expect(keys(lakeTask({ packId: 'market' }))).toContain('check.section');
  });

  it('refuses a prediction the change does not move one way', () => {
    // Boat traffic has no expert link to the fish, so the model gives no answer to teach.
    const f = lakeTask({ change: { var: 'boats', dir: 1 }, keyPath: ['boats', 'fish'] });
    expect(keys(f)).toContain('check.path');
  });

  it('offers only chains that give the whole model\'s answer', () => {
    // Algae make oxygen, but the decay of dead algae uses more: a chain without decay says the fish
    // gain, the whole lake says they lose, so that chain is not offered.
    const chains = chainsFor(lake, 'fert', 'fish');
    expect(chains).toContainEqual(['fert', 'algae', 'decomp', 'oxygen', 'fish']);
    expect(chains).not.toContainEqual(['fert', 'algae', 'oxygen', 'fish']);
    expect(targetsFor(lake, 'fert')).toContain('fish');
    expect(keys(lakeTask({ keyPath: ['fert', 'algae', 'oxygen', 'fish'], extras: [] }))).toContain('check.partial');
  });

  it('allows a shorter brief in Chinese, which says more per character', () => {
    const zh = lakeTask({ lang: 'zh', brief: '学校旁边的农场开始大量使用化肥。到了八月，池塘边出现了死鱼。' });
    expect(keys(zh)).not.toContain('check.brief');
    expect(keys({ ...zh, lang: 'en' })).toContain('check.brief');
  });

  it('finds chains of causes only along expert links, shortest first', () => {
    const paths = expertPaths(lake, 'fert', 'fish');
    expect(paths[0]).toEqual(['fert', 'algae', 'oxygen', 'fish']);
    expect(paths).toContainEqual(['fert', 'algae', 'decomp', 'oxygen', 'fish']);
    for (const p of paths) {
      for (let i = 1; i < p.length; i++) expect(lake.links.some((l) => l.from === p[i - 1] && l.to === p[i])).toBe(true);
    }
    expect(expertPaths(lake, 'fish', 'fert')).toEqual([]);
    expect(reachable(lake, 'buffer').has('fish')).toBe(true);
    expect(reachable(lake, 'fish').has('fert')).toBe(false);
  });

  it('keeps every section able to host a task on each of its own cases', () => {
    for (const p of packs) {
      for (const l of p.levels) {
        const f: TaskFields = {
          ...lakeTask(),
          packId: p.id,
          change: l.intervention,
          target: l.keyPath[l.keyPath.length - 1],
          keyPath: l.keyPath,
          extras: [],
        };
        const { problems, level } = checkTask(p, f);
        const sim = simulate(levelExpertLinks(p, level), l.intervention).effects[f.target];
        if (sim === 'up' || sim === 'down') expect(problems, `${p.id} ${l.id}`).toEqual([]);
      }
    }
  });
});

describe('spam checks', () => {
  it('catches links, contacts, repetition and capitals', () => {
    expect(spamProblems(['Visit https://example.com'])).toContain('spam.link');
    expect(spamProblems(['see www.cheap-pills'])).toContain('spam.link');
    expect(spamProblems(['buy at shop-now.xyz today'])).toContain('spam.link');
    expect(spamProblems(['write to me@mail.org'])).toContain('spam.contact');
    expect(spamProblems(['call +1 555 123 4567'])).toContain('spam.contact');
    expect(spamProblems(['follow @teacher_bob'])).toContain('spam.contact');
    expect(spamProblems(['soooooooo good'])).toContain('spam.repeat');
    expect(spamProblems(['buy buy buy buy now'])).toContain('spam.repeat');
    expect(spamProblems(['THIS IS THE BEST LAKE TASK EVER'])).toContain('spam.shout');
  });

  it('leaves ordinary teaching text alone, in every script', () => {
    const texts = [
      'Algae grow faster. When they die, bacteria use up oxygen (O₂) at about 3.5 mg per litre.',
      'Почему рыба гибнет летом? Подумайте о кислороде.',
      '为什么夏天鱼会死？想想氧气。',
      'गर्मियों में मछलियाँ क्यों मरती हैं? ऑक्सीजन के बारे में सोचें।',
      'In 1930 the dust storms began. CO2 rose by 2.5 ppm.',
      'Ms Rivera, class 8B',
    ];
    expect(spamProblems(texts)).toEqual([]);
  });

  it('blocks a link in a task before it is saved', () => {
    expect(keys(lakeTask({ ownerName: 'promo.com' }))).toContain('spam.link');
  });
});

describe('AI drafts', () => {
  const raw = {
    draft: {
      title: '  Fertiliser and fish  ',
      brief: 'x'.repeat(2000),
      question: 'What happens to the fish?',
      hints: ['First hint', 42, ''],
      change: { var: 'fert', dir: 1 },
      target: 'fish',
      extras: ['boats', 'algae', 'made-up', 'boats'],
    },
  };

  it('keeps only what fits the section and takes the chain from the model', () => {
    const d = parseDraft(raw, lake)!;
    expect(d.title).toBe('Fertiliser and fish');
    expect(d.brief.length).toBe(700);
    expect(d.keyPath).toEqual(['fert', 'algae', 'decomp', 'oxygen', 'fish']);
    expect(d.extras).toEqual(['boats']);
    expect(d.hints).toEqual(['First hint']);
  });

  it('refuses a draft whose change is not in the model, and drops a prediction it can\'t answer', () => {
    expect(parseDraft({ draft: { ...raw.draft, change: { var: 'magic', dir: 1 } } }, lake)).toBeNull();
    expect(parseDraft({ draft: { ...raw.draft, target: 'fert' } }, lake)).toMatchObject({ target: '', keyPath: [] });
    expect(parseDraft({ draft: { ...raw.draft, change: { var: 'fish', dir: 1 }, target: 'fert' } }, lake)).toMatchObject({ target: '', keyPath: [] });
    expect(parseDraft(null, lake)).toBeNull();
    expect(parseDraft({ nothing: true }, lake)).toBeNull();
  });
});

describe('stored tasks', () => {
  const doc = { ...lakeTask(), ownerUid: 'u1', ratingSum: 13, ratingCount: 3, updatedAt: { toMillis: () => 5 } };

  it('reads a well-formed document and rejects anything else', () => {
    expect(fromDoc('t1', doc)?.updatedAt).toBe(5);
    expect(fromDoc('t1', { ...doc, ratingCount: -1 })).toBeNull();
    expect(fromDoc('t1', { ...doc, keyPath: 'fert,fish' })).toBeNull();
    expect(fromDoc('t1', { ...doc, lang: 'xx' })).toBeNull();
    expect(fromDoc('t1', { ...doc, change: { var: 'fert', dir: 2 } })).toBeNull();
  });

  it('reaches the map when public, rated or not, unless enough people rated it poorly', () => {
    const t = fromDoc('t1', doc)!;
    expect(onGraph(t)).toBe(true);
    expect(onGraph({ ...t, ratingCount: 0, ratingSum: 0 })).toBe(true);
    expect(onGraph({ ...t, ratingCount: 2, ratingSum: 2 })).toBe(true);
    expect(onGraph({ ...t, ratingCount: 3, ratingSum: 6 })).toBe(false);
    expect(onGraph({ ...t, status: 'draft' })).toBe(false);
  });

  it('joins the map as a ring beside its section, linked to cases that share its variables', () => {
    const graph = buildGraph(packs, [{ id: 't1', packId: 'lake', title: 'Fish', keyPath: ['fert', 'algae', 'oxygen', 'fish'] }]);
    const at = (key: string) => graph.nodes.findIndex((n) => n.key === key);
    const t = at('t:t1');
    expect(graph.nodes[t]).toMatchObject({ kind: 'teacher', taskId: 't1' });
    expect(graph.edges.some((e) => e.kind === 'member' && e.a === at('s:biology') && e.b === t)).toBe(true);
    expect(graph.edges.some((e) => e.kind === 'shared' && (e.a === t || e.b === t))).toBe(true);
  });
});

describe('addresses', () => {
  it('opens sections, tasks and the editor, and ignores ids that could not be ids', () => {
    expect(parseRoute(sectionHref('lake'))).toEqual({ page: 'section', packId: 'lake' });
    expect(parseRoute(taskHref('abc_1'))).toEqual({ page: 'task', taskId: 'abc_1' });
    expect(parseRoute(newTaskHref('lake'))).toMatchObject({ page: 'edit', packId: 'lake' });
    expect(parseRoute(editTaskHref('abc_1'))).toMatchObject({ page: 'edit', taskId: 'abc_1' });
    expect(parseRoute('#/teach')).toEqual({ page: 'teach' });
    expect(parseRoute('#/subjects')).toEqual({ page: 'subjects' });
    expect(parseRoute('#/task/<script>')).toEqual({ page: 'subjects' });
    expect(parseRoute('#/section/../../x')).toEqual({ page: 'subjects' });
    expect(parseRoute('#how')).toEqual({ page: 'home' });
  });
});
