// One line-icon set, drawn on a 24-unit grid with a 1.6 stroke. Icons take the colour of their text.
export type IconName = 'home' | 'best' | 'try' | 'subjects' | 'teach' | 'settings' | 'plus' | 'check' | 'next' | 'star' | 'back' | 'user' | 'book' | 'download' | 'link';

const PATHS: Record<IconName, string> = {
  home: 'M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z',
  // A cup on a short stand.
  best: 'M7.5 4h9v4.5a4.5 4.5 0 0 1-9 0zM7.5 6H4.5a3 3 0 0 0 3.2 3.6M16.5 6h3a3 3 0 0 1-3.2 3.6M12 13v3.5M8.5 20h7M9.5 16.5h5V20h-5z',
  // The game's own sign: a cause, an arrow, an effect.
  try: 'M7.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM21.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM8.5 12h6.5M12.5 9l3 3-3 3',
  subjects: 'M4.5 4h6v6h-6zM13.5 4h6v6h-6zM4.5 14h6v6h-6zM13.5 14h6v6h-6z',
  teach: 'M4 20l1.2-4.4L15.6 5.2a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.4 18.8zM14 7l3 3',
  settings: 'M4 7h8M16 7h4M4 17h3M11 17h9M14 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7',
  next: 'M9 6l6 6-6 6',
  back: 'M15 6l-6 6 6 6',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
  user: 'M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5',
  book: 'M4 5.5C6.5 4.5 9.5 4.5 12 6c2.5-1.5 5.5-1.5 8-.5V19c-2.5-1-5.5-1-8 .5-2.5-1.5-5.5-1.5-8-.5zM12 6v13.5',
  // A page with its corner folded and an arrow down into it.
  download: 'M14 3.5H7a1.5 1.5 0 0 0-1.5 1.5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8zM14 3.5V8h4.5M12 10.5v6M9.5 14l2.5 2.5 2.5-2.5',
  link: 'M10 14a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1M14 10a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1',
};

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The brand mark, the same drawing as the favicon. */
export function Mark() {
  return (
    <svg className="mark" width="28" height="28" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="var(--rail-tile)" />
      <circle className="mark-cause" cx="9" cy="16" r="3.5" fill="var(--rail-fg)" />
      <path className="mark-arrow" pathLength={1} d="M13.5 16h6.5M17.5 12.5 21 16l-3.5 3.5" fill="none" stroke="var(--rail-fg)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle className="mark-effect" cx="24.5" cy="16" r="3.5" fill="var(--rail-mark)" />
    </svg>
  );
}
