import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseDraft } from '../src/community/draft';
import { DAILY_DRAFTS, draftPrompt, draftSchema, readDraft, spendDraft } from '../src/community/gemini';
import { findPack, packs } from '../src/packs';

const lake = findPack('lake')!;

describe('the Gemini prompt', () => {
  it('names the section, its variables and the signs of its links', () => {
    const prompt = draftPrompt(lake, 'ru');
    expect(prompt).toContain(lake.title);
    for (const v of lake.variables) expect(prompt).toContain(`- ${v.id}: ${v.label}`);
    expect(prompt).toContain('fert -> algae (more causes more)');
    expect(prompt).toContain('Russian');
  });

  it('sends none of the cases, their explanations, misconceptions or sources', () => {
    for (const pack of packs) {
      const prompt = draftPrompt(pack, 'en');
      for (const level of pack.levels) {
        expect(prompt).not.toContain(level.brief);
        expect(prompt).not.toContain(level.title);
      }
      for (const m of pack.misconceptions) {
        expect(prompt).not.toContain(m.name);
        expect(prompt).not.toContain(m.feedback);
      }
      for (const s of pack.sources) {
        expect(prompt).not.toContain(s.title);
        if (s.url) expect(prompt).not.toContain(s.url);
      }
      for (const l of pack.links) if (l.why) expect(prompt).not.toContain(l.why);
    }
  });

  it('limits every id in the answer to the section’s own variables', () => {
    const schema = draftSchema(lake);
    const ids = lake.variables.map((v) => v.id);
    expect(schema.properties.change.properties.var.enum).toEqual(ids);
    expect(schema.properties.target.enum).toEqual(ids);
    expect(schema.properties.extras.items.enum).toEqual(ids);
    expect(schema.properties.change.properties.dir.enum).toEqual(['more', 'less']);
  });
});

describe('reading a Gemini draft', () => {
  it('turns more and less into the signs the editor reads, then checks it like any draft', () => {
    const raw = readDraft(
      JSON.stringify({
        title: 'Fish in the pond',
        brief: 'A farm next to the school pond starts using much more fertiliser, and in August dead fish wash up.',
        question: 'What happens to the fish, and why?',
        hints: ['Start with what fertiliser feeds.', 'What do the algae need when they die?'],
        change: { var: 'fert', dir: 'more' },
        target: 'fish',
        extras: ['boats', 'fert', 'magic'],
      }),
    );
    const d = parseDraft(raw, lake)!;
    expect(d.change).toEqual({ var: 'fert', dir: 1 });
    expect(d.target).toBe('fish');
    expect(d.keyPath[0]).toBe('fert');
    expect(d.keyPath.at(-1)).toBe('fish');
    expect(d.extras).toEqual(['boats']);
    expect(readDraft(JSON.stringify({ change: { var: 'fert', dir: 'less' } }))).toMatchObject({ draft: { change: { dir: -1 } } });
  });

  it('gives null for text that is not JSON', () => {
    expect(readDraft('Sure! Here is a task:')).toBeNull();
    expect(readDraft('null')).toBeNull();
  });
});

describe('the daily count on this device', () => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
  afterEach(() => store.clear());

  it('allows 20 drafts a day and starts again the next day', () => {
    const today = new Date('2026-12-28T10:00:00Z');
    for (let i = 0; i < DAILY_DRAFTS; i++) expect(spendDraft(today)).toBe(true);
    expect(spendDraft(today)).toBe(false);
    expect(spendDraft(new Date('2026-12-29T08:00:00Z'))).toBe(true);
  });
});
