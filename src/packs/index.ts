import type { Pack } from '../engine/types';
import climate from './climate.json';
import lake from './lake.json';

// A new subject is a new JSON file added here; the engine and UI need no changes.
export const packs: Pack[] = [lake as unknown as Pack, climate as unknown as Pack];

export const findPack = (id: string) => packs.find((p) => p.id === id);
