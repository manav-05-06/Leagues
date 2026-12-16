import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

/**
 * The yellow line on a bar's current item, which slides when the item changes.
 * Goes last inside the bar (which must be positioned). It measures after each
 * render of the bar, and when the bar's items change size.
 */
export default function SlidingMark() {
  const ref = useRef(null);

  const place = useCallback(() => {
    const mark = ref.current;
    const bar = mark?.parentElement;
    if (!bar) return;
    const item = bar.querySelector(':scope > .active') || bar.querySelector(':scope > [aria-current="page"]');
    if (!item?.offsetWidth) {
      mark.classList.remove('is-placed');
      return;
    }
    mark.style.width = `${item.offsetWidth}px`;
    mark.style.transform = `translateX(${item.offsetLeft}px)`;
    if (!mark.classList.contains('is-placed')) {
      void mark.offsetWidth; // the first place is taken at once: only later moves slide
      mark.classList.add('is-placed');
    }
  }, []);

  useLayoutEffect(place);
  useEffect(() => {
    if (typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver(place);
    for (const el of ref.current.parentElement.children) if (el !== ref.current) observer.observe(el);
    return () => observer.disconnect();
  }, [place]);

  return <span ref={ref} className="sliding-mark" aria-hidden="true" />;
}
