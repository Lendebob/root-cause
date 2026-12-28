import type { Pack } from '../engine/types';
import type { Lang } from '../i18n';

// The AI helper on Gemini, through Firebase AI Logic and the Gemini Developer API, which runs on
// Firebase's free Spark plan. The call goes from the teacher's browser; this file builds what is sent
// and reads what comes back. The editor checks the draft like anything typed by hand
// (src/community/draft.ts) and works out the answer from the model, so the AI never decides what is
// true.
//
// Sent: the section's title and audience, its variable ids and labels, the signs of its links, the
// task's language and the teacher's idea. Not sent: the section's cases, explanations or sources,
// or anything about the teacher.

/** Tried in order; a model the project can't use (404) moves on to the next. */
export const GEMINI_MODELS = ['gemini-3.5-flash', 'gemini-3-flash', 'gemini-2.5-flash'];
/** Drafts per day on one device. With no server of its own, the helper can only count here. */
export const DAILY_DRAFTS = 20;
export const IDEA_MAX = 400;

const LANGUAGE: Record<Lang, string> = {
  en: 'English',
  es: 'Spanish (address the learner as tú)',
  fr: 'French (address the learner as tu; French typography)',
  ru: 'Russian (address the learner as вы)',
  zh: 'Simplified Chinese (address the learner as 你)',
  hi: 'Hindi in Devanagari (address the learner as आप)',
};

export function draftPrompt(pack: Pack, lang: Lang): string {
  const vars = pack.variables.map((v) => `- ${v.id}: ${v.label}`).join('\n');
  const links = pack.links.map((l) => `- ${l.from} -> ${l.to} (${l.sign > 0 ? 'more causes more' : 'more causes less'})`).join('\n');
  return `You help a teacher write one task for Root Cause, a game in which learners build a cause-and-effect model and run it to answer a question.

The task belongs to the section "${pack.title}"${pack.audience ? `, for ${pack.audience}` : ''}. Its model has these variables:
${vars}

and these links:
${links}

A task names one change (a variable that goes up or down), one variable to predict, and a few extra variables that sit on the board as distractors. The learner draws the chain of links from the change to the prediction. Pick a prediction that the change reaches along the links above, and extras that are plausible but not on that chain.

Write the title, brief, question and hints in ${LANGUAGE[lang]}. The brief describes an everyday, concrete situation in which the change happens, without naming the mechanism or giving away the answer. The question asks what happens to the predicted variable and why. Hints lead towards the chain without stating it; even the last hint names at most one link and never says what happens to the predicted variable. Use no web addresses, e-mail addresses, phone numbers or names of real people. Keep facts to what the model says; do not add figures you are unsure of.

Build on the teacher's idea where it fits the model; where it does not, keep its spirit and use the model's variables. Answer with JSON only.`;
}

/** The answer's shape, as JSON Schema: ids are limited to the section's own variables. */
export function draftSchema(pack: Pack) {
  const id = { type: 'string', enum: pack.variables.map((v) => v.id) };
  return {
    type: 'object',
    properties: {
      title: { type: 'string', description: '4 to 80 characters' },
      brief: { type: 'string', description: '60 to 700 characters: a short, concrete situation, told like a news item' },
      question: { type: 'string', description: '10 to 200 characters' },
      hints: { type: 'array', items: { type: 'string' }, description: '2 or 3 hints, from gentle to direct, each 5 to 240 characters' },
      change: {
        type: 'object',
        properties: { var: id, dir: { type: 'string', enum: ['more', 'less'] } },
        required: ['var', 'dir'],
      },
      target: { ...id, description: 'a variable the change reaches along the links' },
      extras: { type: 'array', items: id, description: '0 to 3 plausible variables that are not on the chain' },
    },
    required: ['title', 'brief', 'question', 'hints', 'change', 'target', 'extras'],
  };
}

/** Gemini's JSON in the shape the editor reads ({ draft }), or null when it isn't JSON. */
export function readDraft(text: string): unknown {
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!d || typeof d !== 'object') return null;
  const change = (d.change ?? {}) as { var?: unknown; dir?: unknown };
  const list = (x: unknown) => (Array.isArray(x) ? x.slice(0, 4) : []);
  return {
    draft: {
      title: d.title,
      brief: d.brief,
      question: d.question,
      hints: list(d.hints),
      change: { var: change.var, dir: change.dir === 'less' ? -1 : 1 },
      target: d.target,
      extras: list(d.extras),
    },
  };
}

const KEY = 'rootcause.ai.v1';

/** Counts a draft on this device, or says the day's drafts are used up. */
export function spendDraft(now = new Date()): boolean {
  const day = now.toISOString().slice(0, 10);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { day?: string; count?: number };
    const used = saved.day === day ? (saved.count ?? 0) : 0;
    if (used >= DAILY_DRAFTS) return false;
    localStorage.setItem(KEY, JSON.stringify({ day, count: used + 1 }));
  } catch {
    // No storage: the helper still works, uncounted.
  }
  return true;
}

// The section helper: from a teacher's topic, a whole model of causes for a new section. Sent: the
// subject, the language and the topic. The draft is checked like a hand-drawn model (section.ts).

export const SUBJECT_NAMES: Record<string, string> = {
  biology: 'biology',
  earth: 'earth science',
  economics: 'economics',
  physics: 'physics',
  health: 'health',
  history: 'history',
  chemistry: 'chemistry',
};

export function sectionPrompt(discipline: string, lang: Lang): string {
  return `You help a teacher build a new section for Root Cause, a game in which school learners build a cause-and-effect model of a real phenomenon and run it to answer questions.

The section belongs to the school subject ${SUBJECT_NAMES[discipline] ?? discipline}. From the teacher's topic, draft the section's model:

- 4 to 8 cards. Each card is a quantity that can rise or fall, named in two to five words, such as "Water temperature" or "Price of bread"; never an event or an action. Give each card an id from v1 upwards.
- 4 to 10 arrows between the cards. An arrow says that when its cause rises, its effect rises ("more") or falls ("less"). Strength is 1 (weak), 2 or 3 (strong). Its reason is one sentence for learners that explains the mechanism.
- At least one chain of three or more arrows, so tasks can ask about effects that are not direct. At most one loop.
- A title of two to six words and a description of two or three sentences that sets the scene without giving the mechanism away.

Write everything in ${LANGUAGE[lang]}. Keep to well-established knowledge taught in schools; do not add figures you are unsure of. Use no web addresses, e-mail addresses, phone numbers or names of living people. Answer with JSON only.`;
}

export function sectionSchema() {
  const ref = { type: 'string', description: 'a card id such as v1' };
  return {
    type: 'object',
    properties: {
      title: { type: 'string', description: '4 to 80 characters' },
      about: { type: 'string', description: '30 to 700 characters' },
      cards: {
        type: 'array',
        items: {
          type: 'object',
          properties: { id: { type: 'string' }, label: { type: 'string', description: '2 to 60 characters' }, note: { type: 'string', description: 'optional, under 200 characters' } },
          required: ['id', 'label'],
        },
      },
      arrows: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            from: ref,
            to: ref,
            effect: { type: 'string', enum: ['more', 'less'] },
            strength: { type: 'integer', enum: [1, 2, 3] },
            why: { type: 'string', description: '3 to 300 characters' },
          },
          required: ['from', 'to', 'effect', 'strength', 'why'],
        },
      },
    },
    required: ['title', 'about', 'cards', 'arrows'],
  };
}

/** Gemini's JSON for a section, or null when it isn't JSON. parseSectionDraft checks the rest. */
export function readSectionDraft(text: string): unknown {
  try {
    const d = JSON.parse(text) as unknown;
    return d && typeof d === 'object' ? d : null;
  } catch {
    return null;
  }
}
