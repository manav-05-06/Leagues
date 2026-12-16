import { useEffect, useRef, useState } from 'react';
import { canAnimate } from '../ui/motion.js';

const watchable = () => typeof IntersectionObserver === 'function' && canAnimate();

/**
 * [ref, seen]: seen turns true once the element has come on screen, and stays
 * true. True from the start when nothing will be animated, so content never
 * waits for an animation that isn't coming.
 */
export function useInView({ threshold = 0.4 } = {}) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(() => !watchable());
  useEffect(() => {
    if (seen || !ref.current) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setSeen(true);
    }, { threshold });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [seen, threshold]);
  return [ref, seen];
}
