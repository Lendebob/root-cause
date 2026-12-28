import { useEffect, useMemo, useState } from 'react';
import { caseTotals, cloudEnabled, listPublic, listSections, type Totals } from '../community/cloud';
import { sectionPack, type CloudSection } from '../community/section';
import type { CommunityTask } from '../community/task';
import type { Pack } from '../engine/types';
import { entriesOf, type Entry } from './picks';
import { playable } from './SectionPage';
import { accentOf } from './useSection';

interface Community {
  sections: CloudSection[];
  tasks: CommunityTask[];
}

/** Teachers' public sections and tasks; empty while loading or without Firebase. */
function useCommunity(): Community {
  const [data, setData] = useState<Community>({ sections: [], tasks: [] });
  useEffect(() => {
    if (!cloudEnabled) return;
    let live = true;
    Promise.all([listSections().catch(() => []), listPublic().catch(() => [])]).then(
      ([sections, tasks]) => live && setData({ sections, tasks }),
    );
    return () => {
      live = false;
    };
  }, []);
  return data;
}

function useCaseRatings(packs: Pack[]): Record<string, Totals> {
  const [ratings, setRatings] = useState<Record<string, Totals>>({});
  useEffect(() => {
    if (!cloudEnabled) return;
    let live = true;
    caseTotals(packs.flatMap((p) => p.levels.map((l) => l.id)))
      .then((x) => live && setRatings(x))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [packs]);
  return ratings;
}

export interface Catalog {
  /** Our sections, then the teachers' public ones as packs. */
  all: Pack[];
  sections: CloudSection[];
  /** The teachers' tasks that pass every check, by section id. */
  teacherTasks: Map<string, CommunityTask[]>;
  /** The ratings of our cases, by case id. */
  ratings: Record<string, Totals>;
  /** Every playable task, ours and the teachers', with its ratings. */
  entries: Entry[];
}

/** Everything there is to play, with its ratings, for BEST and Home. */
export function useCatalog(packs: Pack[]): Catalog {
  const { sections, tasks } = useCommunity();
  const ratings = useCaseRatings(packs);
  // Teachers' sections become packs, so their tasks are checked and listed like any other.
  const sectionPacks = useMemo(() => sections.map((s) => sectionPack(s, accentOf(packs, s.discipline))), [sections, packs]);
  const all = useMemo(() => [...packs, ...sectionPacks], [packs, sectionPacks]);
  const teacherTasks = useMemo(() => new Map(all.map((p) => [p.id, playable(p, tasks)])), [all, tasks]);
  const entries = useMemo(() => entriesOf(packs, ratings, teacherTasks, all), [packs, ratings, teacherTasks, all]);
  return { all, sections, teacherTasks, ratings, entries };
}

export interface Weighed {
  pack: Pack;
  /** The teacher's section behind the pack; none for ours. */
  cloud?: CloudSection;
  /** How many of the teachers' tasks it has. */
  tasks: number;
}

/** A subject's sections in the order to show them: ours, then the teachers' with the most tasks, newest first. */
export function weighSections(sections: Pack[], catalog: Pick<Catalog, 'sections' | 'teacherTasks'>): Weighed[] {
  const byId = new Map(catalog.sections.map((s) => [s.id, s]));
  const list = sections.map((pack) => ({ pack, cloud: byId.get(pack.id), tasks: catalog.teacherTasks.get(pack.id)?.length ?? 0 }));
  const ours = list.filter((x) => !x.cloud);
  const theirs = list
    .filter((x) => x.cloud)
    .sort((a, b) => b.tasks - a.tasks || (b.cloud?.updatedAt ?? 0) - (a.cloud?.updatedAt ?? 0));
  return [...ours, ...theirs];
}
