import type { Source } from '../engine/types';

/**
 * Books, articles and pages a task draws on. Our cases list their section's sources; a teacher's
 * task lists the teacher's own first. A teacher's address is marked as user content (rel="ugc").
 */
export function MaterialList({ items, ugc = false }: { items: Source[]; ugc?: boolean }) {
  return (
    <ul className="materials">
      {items.map((m) => (
        <li key={`${m.title}|${m.url ?? ''}`}>
          {m.url ? (
            <a href={m.url} target="_blank" rel={ugc ? 'noreferrer nofollow ugc' : 'noreferrer'}>
              {m.title}
            </a>
          ) : (
            <span>{m.title}</span>
          )}
          {m.license && <span className="muted"> · {m.license}</span>}
        </li>
      ))}
    </ul>
  );
}

/** A task's materials, then its section's sources, each once. */
export function materialsOf(own: Source[] | undefined, section: Source[]): Source[] {
  const seen = new Set<string>();
  const out: Source[] = [];
  for (const m of [...(own ?? []), ...section]) {
    const key = (m.url || m.title).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(m);
  }
  return out;
}
