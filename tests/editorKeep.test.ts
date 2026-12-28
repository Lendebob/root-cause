import { beforeEach, describe, expect, it } from 'vitest';
import { clearDraft, clearDrafts, ideaOf, keepIdea, loadDraft, runJob, saveDraft, takeResult } from '../src/ui/editorKeep';

// What a teacher's editor keeps when they leave it: the form on this device, and an AI draft that
// is still being written when the page closes.

class Memory {
  private m = new Map<string, string>();
  getItem = (k: string) => this.m.get(k) ?? null;
  setItem = (k: string, v: string) => void this.m.set(k, v);
  removeItem = (k: string) => void this.m.delete(k);
  keys = () => [...this.m.keys()];
}

beforeEach(() => {
  const mem = new Memory();
  // Object.keys(localStorage) lists the stored keys, as in a browser.
  const store = new Proxy(mem, { ownKeys: () => mem.keys(), getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
  Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true });
});

describe('kept editor drafts', () => {
  it('keep a form per editor until it is cleared, and forget them all on sign-out', () => {
    saveDraft('task:new/lake', { title: 'Fish' });
    saveDraft('section:new', { title: 'Printing' });
    expect(loadDraft<{ title: string }>('task:new/lake')?.fields.title).toBe('Fish');
    clearDraft('task:new/lake');
    expect(loadDraft('task:new/lake')).toBeNull();
    clearDrafts();
    expect(loadDraft('section:new')).toBeNull();
  });

  it('read nothing from a broken entry', () => {
    localStorage.setItem('rootcause.draft.v1.task:x', '{oops');
    expect(loadDraft('task:x')).toBeNull();
  });
});

describe('AI drafts that outlive the page', () => {
  it('finish while no editor is open, and go into the form exactly once', async () => {
    let finish: (x: unknown) => void = () => {};
    runJob('task:new/lake', () => new Promise((r) => (finish = r)), String);
    // A second press while the first is running asks nothing new.
    runJob('task:new/lake', () => Promise.reject(new Error('should not run')), String);
    expect(takeResult('task:new/lake')).toBeUndefined();
    finish({ title: 'Algae bloom' });
    await Promise.resolve();
    await Promise.resolve();
    expect(takeResult('task:new/lake')).toEqual({ title: 'Algae bloom' });
    expect(takeResult('task:new/lake')).toBeUndefined();
  });

  it('keep the error code and the idea typed', async () => {
    runJob('section:new', () => Promise.reject(Object.assign(new Error('x'), { code: 'resource-exhausted' })), (e) => (e as { code: string }).code);
    await new Promise((r) => setTimeout(r, 0));
    expect(takeResult('section:new')).toBeUndefined();
    keepIdea('section:new', 'Cheaper books, more readers');
    expect(ideaOf('section:new')).toBe('Cheaper books, more readers');
  });
});
