import { useLayoutEffect, useRef } from 'react';

/**
 * Slides list rows to their new places when the order changes (a goal moves
 * a team up the table, a kick-off moves a match up the list): FLIP, measured
 * before paint, so nothing jumps. Positions are taken within the list
 * (offsetTop), so scrolling the page between updates moves nothing. Skipped
 * when reduced motion is asked for.
 *
 * @param keys the rows' keys in display order
 * @returns rowRef(key) to put on each row element
 */
export function useRowShift(keys) {
  const rows = useRef(new Map());
  const tops = useRef(new Map());
  const lastOrder = useRef(null);
  const order = keys.join(',');
  // Every render: remember where rows are; animate only when the order changed.
  useLayoutEffect(() => {
    const changed = lastOrder.current != null && lastOrder.current !== order;
    lastOrder.current = order;
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const next = new Map();
    rows.current.forEach((el, key) => {
      if (!el) return;
      const top = el.offsetTop;
      next.set(key, top);
      const before = tops.current.get(key);
      if (!changed || reduce || before == null || before === top || typeof el.animate !== 'function') return;
      el.animate(
        [{ transform: `translateY(${before - top}px)` }, { transform: 'translateY(0)' }],
        { duration: 600, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
      );
    });
    tops.current = next;
  });
  return (key) => (el) => {
    if (el) rows.current.set(key, el);
    else rows.current.delete(key);
  };
}
