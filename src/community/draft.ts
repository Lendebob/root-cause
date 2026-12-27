import type { Pack, Sign } from '../engine/types';
import { chainsFor, LIMITS, targetsFor, type TaskFields } from './task';

// The AI helper's answer, checked before it touches the form. The helper only proposes words and a
// choice of variables; the chain of causes and the expected answer come from the section's model.

export type Draft = Pick<TaskFields, 'title' | 'brief' | 'question' | 'hints' | 'change' | 'target' | 'keyPath' | 'extras'>;

const clip = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().slice(0, max) : '');

export function parseDraft(raw: unknown, pack: Pack): Draft | null {
  const d = (raw as { draft?: unknown } | null)?.draft as Record<string, unknown> | undefined;
  if (!d || typeof d !== 'object') return null;
  const known = new Set(pack.variables.map((v) => v.id));
  const change = d.change as { var?: unknown; dir?: unknown } | undefined;
  const changeVar = typeof change?.var === 'string' && known.has(change.var) ? change.var : '';
  const dir: Sign = change?.dir === -1 ? -1 : 1;
  if (!changeVar) return null;
  // A prediction the model can't answer through a chain is dropped; the teacher picks another.
  const target = typeof d.target === 'string' && targetsFor(pack, changeVar).includes(d.target) ? d.target : '';
  const keyPath = target ? (chainsFor(pack, changeVar, target)[0] ?? []) : [];
  const extras = (Array.isArray(d.extras) ? d.extras : [])
    .filter((v): v is string => typeof v === 'string' && known.has(v) && !keyPath.includes(v))
    .slice(0, LIMITS.extras);
  const hints = (Array.isArray(d.hints) ? d.hints : []).map((h) => clip(h, LIMITS.hint[1])).filter(Boolean).slice(0, LIMITS.hints);
  return {
    title: clip(d.title, LIMITS.title[1]),
    brief: clip(d.brief, LIMITS.brief[1]),
    question: clip(d.question, LIMITS.question[1]),
    hints: hints.length > 0 ? hints : [''],
    change: { var: changeVar, dir },
    target,
    keyPath,
    extras: [...new Set(extras)],
  };
}
