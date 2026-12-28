import { describe, expect, it } from 'vitest';
import { readSectionDraft, sectionPrompt, sectionSchema } from '../src/community/gemini';
import { checkSection, emptySection } from '../src/community/section';
import { parseSectionDraft } from '../src/community/sectionDraft';

const answer = {
  title: 'The printing press',
  about: 'In the fifteenth century a new machine made books in hundreds. What changed in who could read?',
  cards: [
    { id: 'v1', label: 'Printing presses' },
    { id: 'v2', label: 'Price of books', note: 'What one copy costs.' },
    { id: 'v3', label: 'People who read' },
    { id: 'v4', label: 'price of books' },
    { id: 'v5', label: 'Censorship' },
  ],
  arrows: [
    { from: 'v1', to: 'v2', effect: 'less', strength: 3, why: 'More presses make each copy cheaper.' },
    { from: 'v2', to: 'v3', effect: 'less', strength: 2, why: 'Cheaper books reach more homes.' },
    { from: 'v3', to: 'v5', effect: 'more', strength: 7, why: 'Rulers feared what readers read.' },
    { from: 'v1', to: 'v2', effect: 'more', strength: 1, why: 'A repeat of the first arrow.' },
    { from: 'v3', to: 'v3', effect: 'more', strength: 1, why: 'A loop on one card.' },
    { from: 'v9', to: 'v1', effect: 'more', strength: 1, why: 'From a card that is not there.' },
    { from: 'v4', to: 'v3', effect: 'less', strength: 1, why: 'From the dropped duplicate card.' },
  ],
};

describe('AI draft of a section model', () => {
  it('keeps distinct cards and arrows that point somewhere, with the editor’s ids', () => {
    const d = parseSectionDraft(readSectionDraft(JSON.stringify(answer)));
    expect(d?.variables.map((v) => `${v.id}:${v.label}`)).toEqual(['v1:Printing presses', 'v2:Price of books', 'v3:People who read', 'v4:Censorship']);
    expect(d?.variables[1].desc).toBe('What one copy costs.');
    expect(d?.links.map((l) => `${l.from}>${l.to}:${l.sign}:${l.strength}`)).toEqual(['v1>v2:-1:3', 'v2>v3:-1:2', 'v3>v4:1:2']);
  });

  it('passes the same checks as a model drawn by hand', () => {
    const d = parseSectionDraft(answer)!;
    expect(checkSection({ ...emptySection('en', 'history'), ...d })).toEqual([]);
  });

  it('refuses an answer with too few cards or no arrows', () => {
    expect(parseSectionDraft(readSectionDraft('not json'))).toBeNull();
    expect(parseSectionDraft({ ...answer, cards: [answer.cards[0]] })).toBeNull();
    expect(parseSectionDraft({ ...answer, arrows: [] })).toBeNull();
  });

  it('sends the subject, the language and the rules, and asks for JSON', () => {
    const prompt = sectionPrompt('earth', 'ru');
    expect(prompt).toContain('earth science');
    expect(prompt).toContain('Russian');
    expect(prompt).toContain('JSON only');
    expect(sectionSchema().required).toEqual(['title', 'about', 'cards', 'arrows']);
  });
});
