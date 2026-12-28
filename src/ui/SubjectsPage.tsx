import { useEffect, useState, type CSSProperties } from 'react';
import { cloudEnabled, listSections } from '../community/cloud';
import type { CloudSection } from '../community/section';
import type { Pack } from '../engine/types';
import { htmlLang } from '../i18n';
import { disciplinesOf } from '../packs/disciplines';
import { Icon } from './Icon';
import { ModelMark } from './ModelMark';
import { loadProgress, type Progress } from './progress';
import { useStoreVersion } from './store';
import { sectionHref } from './route';
import { useSettings } from './settings';
import { PageHead } from './Shell';

export const starsIn = (progress: Progress, pack: Pack) => pack.levels.reduce((n, l) => n + (progress[l.id] ?? 0), 0);

/** Stars earned out of the stars there are, as a figure and a bar. */
export function Meter({ value, max }: { value: number; max: number }) {
  const { t } = useSettings();
  return (
    <span className="meter">
      <span className="meter-figure">{t('stars.label', { n: value, total: max })}</span>
      <span className="meter-bar" aria-hidden="true">
        <span style={{ width: `${max > 0 ? Math.round((value / max) * 100) : 0}%` }} />
      </span>
    </span>
  );
}

/** Every subject, each with its sections. */
export function SubjectsPage({ packs }: { packs: Pack[] }) {
  const { t } = useSettings();
  useStoreVersion();
  const progress = loadProgress();
  const [teachers, setTeachers] = useState<CloudSection[]>([]);
  useEffect(() => {
    if (!cloudEnabled) return;
    let live = true;
    listSections()
      .then((xs) => live && setTeachers(xs.sort((a, b) => b.updatedAt - a.updatedAt)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return (
    <main className="page">
      <PageHead title={t('subjects.title')} lead={t('subjects.lead')} />
      <div className="tiles">
        {disciplinesOf(packs).map((d) => (
          <section key={d.id} id={d.id} className="tile accented" style={{ '--accent': d.accent } as CSSProperties}>
            <h2>{t(`discipline.${d.id}`)}</h2>
            <ul className="tile-sections">
              {d.sections.map((p) => (
                <li key={p.id}>
                  <a className="tile-section" href={sectionHref(p.id)}>
                    <ModelMark model={p} size={44} />
                    <span className="tile-section-text">
                      <span className="tile-section-title">{p.title}</span>
                      <span className="tile-section-meta">
                        {t('section.cases', { n: p.levels.length })} · {p.audience}
                      </span>
                    </span>
                    <Meter value={starsIn(progress, p)} max={p.levels.length * 3} />
                    <Icon name="next" />
                  </a>
                </li>
              ))}
              {teachers
                .filter((s) => s.discipline === d.id)
                .map((s) => (
                  <li key={s.id}>
                    <a className="tile-section" href={sectionHref(s.id)}>
                      <ModelMark model={s} size={44} />
                      <span className="tile-section-text" lang={htmlLang(s.lang)}>
                        <span className="tile-section-title">{s.title}</span>
                        <span className="tile-section-meta">{t('model.by', { name: s.ownerName || t('section.teacher') })}</span>
                      </span>
                      <span className="tile-section-badge">
                        <Icon name="teach" size={16} />
                      </span>
                      <Icon name="next" />
                    </a>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
