import { useSyncExternalStore } from 'react';

// Same breakpoints as the league-group columns in styles/terrace.css.
const QUERIES = [['(min-width: 1440px)', 3], ['(min-width: 1024px)', 2]];

function subscribe(cb) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const lists = QUERIES.map(([q]) => window.matchMedia(q));
  lists.forEach((l) => l.addEventListener('change', cb));
  return () => lists.forEach((l) => l.removeEventListener('change', cb));
}

function snapshot() {
  if (typeof window === 'undefined' || !window.matchMedia) return 1;
  return QUERIES.find(([q]) => window.matchMedia(q).matches)?.[1] ?? 1;
}

/** Number of league-group columns for the current viewport: 1, 2 or 3. */
export function useColumnCount() {
  return useSyncExternalStore(subscribe, snapshot, () => 1);
}
