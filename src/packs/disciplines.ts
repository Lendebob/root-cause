import type { Pack } from '../engine/types';

// School subjects, each holding one or more sections. A section is a pack: one theme with its own
// model of causes and its own tasks. A new section joins its subject by naming it in "discipline".
export const DISCIPLINES = ['biology', 'earth', 'economics', 'physics', 'health', 'history', 'chemistry'] as const;
export type DisciplineId = (typeof DISCIPLINES)[number];

export interface Discipline {
  id: DisciplineId;
  sections: Pack[];
  /** The colour of the subject: its first section's. */
  accent: string;
}

export const isDiscipline = (x: string): x is DisciplineId => (DISCIPLINES as readonly string[]).includes(x);

/** The subjects that have sections, in the fixed order above. */
export function disciplinesOf(packs: Pack[]): Discipline[] {
  return DISCIPLINES.map((id) => {
    const sections = packs.filter((p) => p.discipline === id);
    return { id, sections, accent: sections[0]?.accent ?? '#19699c' };
  }).filter((d) => d.sections.length > 0);
}
