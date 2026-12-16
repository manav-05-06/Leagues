import { useCallback, useSyncExternalStore } from 'react';

/** Wide enough for the competition list beside the matches (styles/wide.css uses the same widths). */
export const WIDE = '(min-width: 1200px)';
/** Wide enough for the side panels on the right too. */
export const EXTRA_WIDE = '(min-width: 1500px)';

/** Does the screen match this media query? False where media queries don't exist (tests, server). */
export function useMediaQuery(query) {
  const subscribe = useCallback((cb) => {
    const list = window.matchMedia?.(query);
    list?.addEventListener('change', cb);
    return () => list?.removeEventListener('change', cb);
  }, [query]);
  return useSyncExternalStore(subscribe, () => Boolean(window.matchMedia?.(query).matches), () => false);
}
