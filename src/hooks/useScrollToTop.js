import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/**
 * A new page opens at its top, and so does a link to the page you're on.
 * Going back or forward is left to the browser, which returns to where you
 * were. A match opens over the list, so the list behind it stays put; so do
 * changes of date, season or tab on the same page.
 */
export function useScrollToTop() {
  const { pathname, search, hash, key } = useLocation();
  const type = useNavigationType();
  const last = useRef({ pathname, search, hash, key });

  useLayoutEffect(() => {
    const from = last.current;
    last.current = { pathname, search, hash, key };
    if (key === from.key || type === 'POP' || pathname.startsWith('/match/')) return;
    const newPage = type === 'PUSH' && pathname !== from.pathname;
    const samePageLink = pathname === from.pathname && search === from.search && hash === from.hash;
    if (newPage || samePageLink) window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname, search, hash, key, type]);
}
