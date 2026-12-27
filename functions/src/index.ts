import Anthropic from '@anthropic-ai/sdk';
import { betaStandardSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/beta/standard-schema';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { defineBoolean, defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import models from './packs/models.json' with { type: 'json' };

// draftTask: the AI helper in the task editor. A signed-in teacher sends a section, a language and
// an idea in a sentence or two; Claude proposes a title, a brief, a question, hints and a choice of
// variables from that section's model. The editor then checks the draft like anything typed by hand
// and works out the answer from the model, so the AI never decides what is true.
//
// Sent to the model: the section's variable ids and labels, the signs of its links, and the idea.
// Not sent: the section's cases, explanations or sources, or anything about the teacher.

initializeApp();

const ANTHROPIC_API_KEY = defineSecret('ANTHROPIC_API_KEY');
const ENFORCE_APP_CHECK = defineBoolean('ENFORCE_APP_CHECK', { default: false });

/** Drafts per teacher per day (UTC). */
const DAILY = 20;
const IDEA_MAX = 400;

type Lang = 'en' | 'es' | 'fr' | 'ru' | 'zh' | 'hi';
const LANGUAGE: Record<Lang, string> = {
  en: 'English',
  es: 'Spanish (address the learner as tú)',
  fr: 'French (address the learner as tu; French typography)',
  ru: 'Russian (address the learner as вы)',
  zh: 'Simplified Chinese (address the learner as 你)',
  hi: 'Hindi in Devanagari (address the learner as आप)',
};

interface Model {
  titles: Record<string, string>;
  audience: string;
  variables: string[];
  labels: Record<string, Record<string, string>>;
  links: { from: string; to: string; sign: number }[];
}
const MODELS = models as Record<string, Model>;

const isLang = (x: unknown): x is Lang => typeof x === 'string' && x in LANGUAGE;

function draftSchema(ids: [string, ...string[]]) {
  const id = z.enum(ids);
  return z.object({
    title: z.string().describe('4 to 80 characters'),
    brief: z.string().describe('60 to 700 characters: a short, concrete situation, told like a news item'),
    question: z.string().describe('10 to 200 characters'),
    hints: z.array(z.string()).describe('2 or 3 hints, from gentle to direct, each 5 to 240 characters'),
    change: z.object({ var: id, dir: z.enum(['more', 'less']) }),
    target: id.describe('a variable the change reaches along the links'),
    extras: z.array(id).describe('0 to 3 plausible variables that are not on the chain'),
  });
}

function system(lang: Lang, m: Model, packId: string) {
  const label = (v: string) => m.labels[lang]?.[v] ?? m.labels.en[v] ?? v;
  const vars = m.variables.map((v) => `- ${v}: ${label(v)}`).join('\n');
  const links = m.links.map((l) => `- ${l.from} -> ${l.to} (${l.sign > 0 ? 'more causes more' : 'more causes less'})`).join('\n');
  return `You help a teacher write one task for Root Cause, a game in which learners build a cause-and-effect model and run it to answer a question.

The task belongs to the section "${m.titles[lang] ?? m.titles.en}" (${packId}), for ${m.audience.toLowerCase()}. Its model has these variables:
${vars}

and these links:
${links}

A task names one change (a variable that goes up or down), one variable to predict, and a few extra variables that sit on the board as distractors. The learner draws the chain of links from the change to the prediction. Pick a prediction that the change reaches along the links above, and extras that are plausible but not on that chain.

Write the title, brief, question and hints in ${LANGUAGE[lang]}. The brief describes an everyday, concrete situation in which the change happens, without naming the mechanism or giving away the answer. The question asks what happens to the predicted variable and why. Hints lead towards the chain without stating it. Use no web addresses, e-mail addresses, phone numbers or names of real people. Keep facts to what the model says; do not add figures you are unsure of.

Build on the teacher's idea where it fits the model; where it does not, keep its spirit and use the model's variables.`;
}

/** Counts a draft against the teacher's daily allowance, or refuses when it is used up. */
async function spend(uid: string) {
  const db = getFirestore();
  const ref = db.collection('aiLimits').doc(uid);
  const day = new Date().toISOString().slice(0, 10);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const used = snap.exists && snap.get('day') === day ? (snap.get('count') as number) : 0;
    if (used >= DAILY) throw new HttpsError('resource-exhausted', 'daily-limit');
    tx.set(ref, { day, count: used + 1 });
  });
}

export const draftTask = onCall(
  {
    region: 'europe-west1',
    secrets: [ANTHROPIC_API_KEY],
    enforceAppCheck: ENFORCE_APP_CHECK,
    maxInstances: 3,
    timeoutSeconds: 120,
    memory: '256MiB',
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'sign-in');
    const { packId, lang, idea } = (request.data ?? {}) as { packId?: unknown; lang?: unknown; idea?: unknown };
    const model = typeof packId === 'string' ? MODELS[packId] : undefined;
    if (!model || !isLang(lang) || typeof idea !== 'string' || idea.trim().length < 3 || idea.length > IDEA_MAX) {
      throw new HttpsError('invalid-argument', 'input');
    }
    await spend(uid);

    const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY.value() });
    const response = await client.beta.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: {
        effort: 'medium',
        format: betaStandardSchemaOutputFormat(draftSchema(model.variables as [string, ...string[]])),
      },
      system: system(lang, model, packId as string),
      messages: [{ role: 'user', content: `The teacher's idea:\n${idea.trim()}` }],
    });

    if (response.stop_reason === 'refusal') throw new HttpsError('failed-precondition', 'refused');
    const d = response.parsed_output;
    if (!d) throw new HttpsError('internal', 'no-draft');
    // The editor checks the draft again (src/community/draft.ts): ids, reachability, lengths.
    return {
      draft: {
        title: d.title,
        brief: d.brief,
        question: d.question,
        hints: d.hints.slice(0, 4),
        change: { var: d.change.var, dir: d.change.dir === 'less' ? -1 : 1 },
        target: d.target,
        extras: d.extras.slice(0, 4),
      },
    };
  },
);
