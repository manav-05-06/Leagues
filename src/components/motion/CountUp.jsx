import { useEffect, useState } from 'react';
import { canAnimate } from '../../ui/motion.js';

const MS = 450;

/** A number that counts up from 0, once, when `run` turns true. */
export default function CountUp({ value, run }) {
  const [progress, setProgress] = useState(() => (canAnimate() ? 0 : 1));
  useEffect(() => {
    if (!run || !canAnimate()) return undefined;
    let frame;
    let start;
    const step = (t) => {
      start ??= t;
      const left = 1 - Math.min(1, (t - start) / MS);
      setProgress(1 - left ** 3);
      if (left > 0) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [run]);
  // The final width from the start, so nothing around it shifts.
  return <span className="count-up" style={{ minWidth: `${String(value).length}ch` }}>{Math.round(value * progress)}</span>;
}
