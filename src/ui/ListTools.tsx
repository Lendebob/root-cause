import { useState } from 'react';
import { useSettings } from './settings';

// Lists that grow as teachers add sections and tasks: a search once there are many, and a page
// at a time with a button for the next one, so a subject with a hundred tasks stays readable.

/** Text folded for matching: any case, no accents (ё matches е, é matches e). */
export const fold = (s: string) => s.toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/** Whether every word of the query is somewhere in the text. */
export const matches = (query: string, text: string) => {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const hay = fold(text);
  return words.every((w) => hay.includes(w));
};

export interface ListView<T> {
  query: string;
  setQuery: (q: string) => void;
  /** The items to draw now. */
  shown: T[];
  /** How many match the query. */
  found: number;
  total: number;
  /** How many matching items are not drawn yet. */
  rest: number;
  page: number;
  more: () => void;
}

/** The part of a long list to draw: the items matching the search, a page at a time. */
export function useListView<T>(items: T[], text: (x: T) => string, page = 10): ListView<T> {
  const [query, setQueryRaw] = useState('');
  const [limit, setLimit] = useState(page);
  const matched = query.trim() ? items.filter((x) => matches(query, text(x))) : items;
  return {
    query,
    setQuery: (q) => {
      setQueryRaw(q);
      setLimit(page);
    },
    shown: matched.slice(0, limit),
    found: matched.length,
    total: items.length,
    rest: Math.max(0, matched.length - limit),
    page,
    more: () => setLimit((n) => n + page),
  };
}

/** A search field, drawn only once the list is longer than `min`. */
export function ListSearch<T>({ view, label, min = 8 }: { view: ListView<T>; label: string; min?: number }) {
  const { t } = useSettings();
  if (view.total <= min && !view.query) return null;
  return (
    <div className="list-search">
      <input type="search" value={view.query} placeholder={label} aria-label={label} onChange={(e) => view.setQuery(e.target.value)} />
      {view.query.trim() && (
        <span className="muted small" role="status">
          {t('list.found', { n: view.found, total: view.total })}
        </span>
      )}
    </div>
  );
}

/** The button for the next page, and the empty line when the search finds nothing. */
export function ListMore<T>({ view }: { view: ListView<T> }) {
  const { t } = useSettings();
  if (view.found === 0 && view.query.trim()) return <p className="empty">{t('list.none')}</p>;
  if (view.rest === 0) return null;
  return (
    <button type="button" className="secondary list-more" onClick={view.more}>
      {t('list.more', { n: Math.min(view.rest, view.page) })}
      <span className="muted"> · {t('list.left', { n: view.rest })}</span>
    </button>
  );
}
