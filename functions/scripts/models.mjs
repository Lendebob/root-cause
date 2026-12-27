// Writes src/packs/models.json: for each section, its variables (ids, and labels in every language)
// and the signs of its expert links. That is all the AI helper sends to the model: no case texts,
// no link explanations and no sources.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packs = join(here, '..', '..', 'src', 'packs');
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const langs = readdirSync(join(packs, 'i18n'));

const models = {};
for (const file of readdirSync(packs).filter((f) => f.endsWith('.json'))) {
  const pack = read(join(packs, file));
  const titles = { en: pack.title };
  const labels = { en: Object.fromEntries(pack.variables.map((v) => [v.id, v.label])) };
  for (const lang of langs) {
    const text = read(join(packs, 'i18n', lang, file));
    titles[lang] = text.title;
    labels[lang] = Object.fromEntries(Object.entries(text.variables).map(([id, v]) => [id, v.label]));
  }
  models[pack.id] = {
    titles,
    audience: pack.audience,
    variables: pack.variables.map((v) => v.id),
    labels,
    links: pack.links.map((l) => ({ from: l.from, to: l.to, sign: l.sign })),
  };
}

mkdirSync(join(here, '..', 'src', 'packs'), { recursive: true });
writeFileSync(join(here, '..', 'src', 'packs', 'models.json'), JSON.stringify(models));
console.log(`models.json: ${Object.keys(models).length} sections, ${langs.length + 1} languages`);
