import { describe, expect, it } from 'vitest';
import { draftPrompt, draftSchema } from '../src/community/gemini';
import { checkSection, emptySection, nextVarId, sectionFromDoc, sectionPack, toStored, type SectionFields } from '../src/community/section';
import { checkTask, emptyFields } from '../src/community/task';
import { validatePack } from '../src/engine/validate';
import { editSectionHref, newSectionHref, parseRoute } from '../src/ui/route';

// Sections written by teachers: the checks before saving, how a model is stored and read back, and
// tasks written on a teacher's own model.

function press(over: Partial<SectionFields> = {}): SectionFields {
  return {
    ...emptySection('en', 'history'),
    title: 'The printing press',
    about: 'How cheaper books changed who could read, and what people argued about, in sixteenth-century Europe.',
    variables: [
      { id: 'v1', label: 'Printing presses', desc: '' },
      { id: 'v2', label: 'Price of books', desc: 'What one book costs.' },
      { id: 'v3', label: 'People who read', desc: '' },
      { id: 'v4', label: 'Censorship', desc: '' },
    ],
    links: [
      { from: 'v1', to: 'v2', sign: -1, strength: 2, why: 'More presses make each copy cheaper.' },
      { from: 'v2', to: 'v3', sign: -1, strength: 3, why: 'Cheaper books reach more homes.' },
      { from: 'v3', to: 'v4', sign: 1, strength: 1, why: 'Rulers feared what readers read.' },
    ],
    ...over,
  };
}

const keys = (f: SectionFields) => checkSection(f).map((p) => p.key);

describe('teacher sections', () => {
  it('accepts a complete model', () => {
    expect(checkSection(press())).toEqual([]);
  });

  it('asks for names, a description and arrows between different cards', () => {
    expect(keys(emptySection('en'))).toEqual(expect.arrayContaining(['model.check.title', 'model.check.about', 'model.check.label', 'model.check.links']));
    expect(keys(emptySection('en'))).not.toContain('model.check.same');
    const f = press();
    expect(keys({ ...f, variables: [f.variables[0], { ...f.variables[1], label: ' printing PRESSES ' }, ...f.variables.slice(2)] })).toContain('model.check.same');
    expect(keys({ ...f, links: [...f.links, { from: 'v1', to: 'v1', sign: 1, strength: 2, why: '' }] })).toContain('model.check.links');
    expect(keys({ ...f, links: [...f.links, { from: 'v1', to: 'v9', sign: 1, strength: 2, why: '' }] })).toContain('model.check.links');
    expect(keys({ ...f, links: [...f.links, { ...f.links[0], sign: 1 }] })).toContain('model.check.links');
    expect(keys({ ...f, about: `${f.about} More at cheap-books.shop` })).toContain('spam.link');
    // Learners read each arrow's explanation once they solve a task.
    expect(keys({ ...f, links: [{ ...f.links[0], why: '' }, ...f.links.slice(1)] })).toContain('model.check.why');
  });

  it('never reuses a removed card\'s id', () => {
    expect(nextVarId(press().variables)).toBe('v5');
    expect(nextVarId([{ id: 'v1', label: '', desc: '' }, { id: 'v7', label: '', desc: '' }])).toBe('v8');
  });

  it('stores the model as flat lists and reads it back unchanged', () => {
    const stored = toStored(press());
    expect(stored.links).toEqual(['v1>v2:-2', 'v2>v3:-3', 'v3>v4:+1']);
    const back = sectionFromDoc('tina_s1', { ...stored, ownerUid: 'tina' });
    expect(back).toMatchObject({ id: 'tina_s1', ownerUid: 'tina', ...press() });
  });

  it('keeps a section\'s materials, reads old sections without them, and shows them with its tasks', () => {
    const ms = [
      { title: 'The Printing Revolution in Early Modern Europe', url: '' },
      { title: 'A museum page on Gutenberg', url: 'https://www.gutenberg-museum.de/en/' },
    ];
    const stored = toStored(press({ materials: [...ms, { title: '  ', url: '' }] }));
    expect(stored.matTitles).toEqual(ms.map((m) => m.title));
    expect(sectionFromDoc('tina_s1', { ...stored, ownerUid: 'tina' })?.materials).toEqual(ms);
    const { matTitles: _t, matUrls: _u, ...old } = stored;
    expect(sectionFromDoc('tina_s1', { ...old, ownerUid: 'tina' })?.materials).toEqual([]);
    expect(sectionFromDoc('x', { ...stored, ownerUid: 'tina', matUrls: ['http://example.org', ''] })).toBeNull();
    expect(sectionPack({ id: 'tina_s1', ...press({ materials: ms }) }).materials).toEqual([{ title: ms[0].title }, ms[1]]);
    expect(checkSection(press({ materials: [{ title: 'A page', url: 'ftp://example.org' }] })).map((p) => p.key)).toContain('check.url');
    expect(checkSection(press({ materials: Array.from({ length: 7 }, (_, i) => ({ title: `Book ${i + 1}`, url: '' })) })).map((p) => p.key)).toContain('check.material');
  });

  it('skips a stored section that the editor would refuse', () => {
    const stored = toStored(press());
    expect(sectionFromDoc('x', { ...stored, ownerUid: 'tina', links: ['v1>v2:+5', ...stored.links.slice(1)] })).toBeNull();
    expect(sectionFromDoc('x', { ...stored, ownerUid: 'tina', labels: stored.labels.slice(1) })).toBeNull();
    expect(sectionFromDoc('x', { ...stored, ownerUid: 'tina', labels: ['x'.repeat(61), ...stored.labels.slice(1)] })).toBeNull();
    expect(sectionFromDoc('x', { ...stored, ownerUid: 'tina', discipline: 'astrology' })).toBeNull();
  });

  it('gives the AI helper its own model, so drafts work in teacher sections too', () => {
    const pack = sectionPack({ id: 'tina_s1', ...press() }, '#2f6f8f');
    const prompt = draftPrompt(pack, 'en');
    expect(prompt).toContain('"The printing press"');
    expect(prompt).toContain('- v2: Price of books');
    expect(prompt).toContain('- v1 -> v2 (more causes less)');
    expect(prompt).not.toContain('Rulers feared');
    expect(draftSchema(pack).properties.change.properties.var.enum).toEqual(['v1', 'v2', 'v3', 'v4']);
  });

  it('becomes a pack the engine and the task checks accept', () => {
    const pack = sectionPack({ id: 'tina_s1', ...press() }, '#2f6f8f');
    expect(validatePack(pack)).toEqual([]);
    const task = {
      ...emptyFields('tina_s1', 'en'),
      title: 'Cheap books',
      brief: 'A city gets three new printing workshops in one year. What happens to who can read?',
      question: 'What happens to the number of readers?',
      change: { var: 'v1', dir: 1 as const },
      target: 'v3',
      keyPath: ['v1', 'v2', 'v3'],
      hints: ['What do more presses do to the price of one book?'],
    };
    const checked = checkTask(pack, task, 't1');
    expect(checked.problems).toEqual([]);
    // Fewer, cheaper books: two minus signs make a plus, so there are more readers.
    expect(checked.level.targets).toEqual([{ var: 'v3', expect: 'up' }]);
  });

  it('opens the section editor', () => {
    expect(parseRoute(newSectionHref())).toEqual({ page: 'model' });
    expect(parseRoute(newSectionHref('history'))).toEqual({ page: 'model', discipline: 'history' });
    expect(parseRoute('#/welcome')).toEqual({ page: 'welcome' });
    expect(parseRoute('#/profile')).toEqual({ page: 'profile' });
    expect(parseRoute(editSectionHref('tina_s1'))).toEqual({ page: 'model', sectionId: 'tina_s1' });
    expect(parseRoute('#/teach/section/../x')).toEqual({ page: 'model' });
  });
});
