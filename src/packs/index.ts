import type { Pack } from '../engine/types';
import type { Lang } from '../i18n';
import climate from './climate.json';
import dust from './dust.json';
import flu from './flu.json';
import heat from './heat.json';
import lake from './lake.json';
import { localizePack, type PackText } from './localize';
import market from './market.json';
import ocean from './ocean.json';

// A new subject is a new JSON file added here; the engine and UI need no changes.
export const packs: Pack[] = [lake, climate, market, heat, flu, dust, ocean] as unknown as Pack[];

export const findPack = (id: string) => packs.find((p) => p.id === id);

// Translations live in i18n/<lang>/<pack id>.json and hold only words, keyed by ids. Each language's
// files are fetched when it is chosen (loadPackTexts), so a visitor downloads only their own.
const loaders = import.meta.glob<PackText>('./i18n/*/*.json', { import: 'default' });
const files = new Map<string, PackText>();
const fileOf = (lang: Lang, packId: string) => `./i18n/${lang}/${packId}.json`;

/** Fetches every section's words in a language, once. */
export async function loadPackTexts(lang: Lang): Promise<void> {
  if (lang === 'en') return;
  await Promise.all(
    packs.map(async (p) => {
      const file = fileOf(lang, p.id);
      const load = loaders[file];
      if (load && !files.has(file)) files.set(file, await load());
    }),
  );
}

/** A section's words in a language, once loadPackTexts has fetched them. */
export function packTranslation(lang: Lang, packId: string): PackText | undefined {
  return files.get(fileOf(lang, packId));
}

const cache = new Map<Lang, Pack[]>();

/**
 * The packs in a language, once loadPackTexts has fetched it. The same objects are returned every
 * time, so React state keyed on them is stable.
 */
export function packsFor(lang: Lang): Pack[] {
  let list = cache.get(lang);
  if (!list) {
    if (lang !== 'en' && !packTranslation(lang, packs[0].id)) return packs;
    list = lang === 'en' ? packs : packs.map((p) => localizePack(p, packTranslation(lang, p.id)));
    cache.set(lang, list);
  }
  return list;
}
