import { useEffect, useState } from 'react';
import { getSection } from '../community/cloud';
import { sectionPack, type CloudSection } from '../community/section';
import type { Pack } from '../engine/types';

export type SectionState =
  | { kind: 'builtin'; pack: Pack }
  | { kind: 'cloud'; pack: Pack; section: CloudSection }
  | { kind: 'loading' }
  | { kind: 'missing' };

/** A subject's colour: that of its first built-in section. */
export const accentOf = (packs: Pack[], discipline: string) => packs.find((p) => p.discipline === discipline)?.accent;

/** A built-in section, or a teacher's section loaded from the database, as a pack. */
export function useSection(packs: Pack[], id: string | undefined): SectionState {
  const builtin = id ? packs.find((p) => p.id === id) : undefined;
  const [cloud, setCloud] = useState<SectionState>({ kind: id && !builtin ? 'loading' : 'missing' });

  useEffect(() => {
    if (!id || builtin) return;
    let live = true;
    getSection(id)
      .then((s) => live && setCloud(s ? { kind: 'cloud', section: s, pack: sectionPack(s, accentOf(packs, s.discipline)) } : { kind: 'missing' }))
      .catch(() => live && setCloud({ kind: 'missing' }));
    return () => {
      live = false;
    };
  }, [id, builtin, packs]);

  return builtin ? { kind: 'builtin', pack: builtin } : cloud;
}
