import { useRef, type KeyboardEvent, type ReactNode } from 'react';

// The parts of an editor as tabs. Every panel stays rendered and only the chosen one shows, so
// switching keeps what was typed, the board and the AI helper where they were.

export interface Tab<Id extends string> {
  id: Id;
  label: string;
  /** Problems the check found on this tab, shown beside its name. */
  problems: number;
}

export function EditorTabs<Id extends string>({
  base,
  label,
  tabs,
  active,
  onSelect,
  problemsLabel,
}: {
  base: string;
  label: string;
  tabs: Tab<Id>[];
  active: Id;
  onSelect: (id: Id) => void;
  problemsLabel: (n: number) => string;
}) {
  const list = useRef<HTMLDivElement>(null);
  // Arrow keys move between tabs and choose them; Tab goes on into the panel.
  const onKey = (e: KeyboardEvent) => {
    const i = tabs.findIndex((x) => x.id === active);
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length];
    onSelect(next.id);
    list.current?.querySelector<HTMLButtonElement>(`#${base}-tab-${next.id}`)?.focus();
  };
  return (
    <div ref={list} className="editor-tabs" role="tablist" aria-label={label} onKeyDown={onKey}>
      {tabs.map((x) => (
        <button
          key={x.id}
          type="button"
          role="tab"
          id={`${base}-tab-${x.id}`}
          aria-controls={`${base}-panel-${x.id}`}
          aria-selected={x.id === active}
          tabIndex={x.id === active ? 0 : -1}
          className={x.id === active ? 'on' : undefined}
          onClick={() => onSelect(x.id)}
        >
          {x.label}
          {x.problems > 0 && (
            <span className="tab-count" aria-label={problemsLabel(x.problems)}>
              {x.problems}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export function TabPanel({ base, id, active, children }: { base: string; id: string; active: string; children: ReactNode }) {
  return (
    <div role="tabpanel" id={`${base}-panel-${id}`} aria-labelledby={`${base}-tab-${id}`} hidden={id !== active} className="editor-panel">
      {children}
    </div>
  );
}

/** Which tab a problem from the check belongs on. */
export function tabOfProblem(key: string): 'materials' | 'publish' | 'main' {
  if (key === 'check.material' || key === 'check.url') return 'materials';
  if (key === 'check.name') return 'publish';
  return 'main';
}
