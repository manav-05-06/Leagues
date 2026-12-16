import { useEffect, useState } from 'react';
import { canAnimate } from '../../ui/motion.js';

const PIECES = 70;
const LASTS_MS = 2200;

/** One burst of paper in the club's colours, then gone. Nothing with reduced motion. */
export default function Confetti({ colors }) {
  const [pieces, setPieces] = useState(() => (canAnimate() ? Array.from({ length: PIECES }, (_, i) => ({
    id: i,
    style: {
      '--x': `${(Math.random() - 0.5) * 90}vw`,
      '--up': `${-20 - Math.random() * 45}vh`,
      '--turn': `${(Math.random() - 0.5) * 1400}deg`,
      animationDelay: `${Math.random() * 0.12}s`,
      background: colors[i % colors.length],
    },
  })) : []));
  useEffect(() => {
    const t = setTimeout(() => setPieces([]), LASTS_MS);
    return () => clearTimeout(t);
  }, []);
  if (!pieces.length) return null;
  return <div className="gs-confetti" aria-hidden="true">{pieces.map((p) => <span key={p.id} style={p.style} />)}</div>;
}
