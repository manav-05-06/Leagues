import { useEffect, useState } from 'react';
import './SlowServiceNote.css';

export const SLOW_AFTER_MS = 5000;

/**
 * Render this inside a loading state. If the loading state is still on screen
 * after `delayMs`, it explains the wait: the analytics service runs on a free
 * host that can take up to a minute to start after a quiet spell.
 * The status region is there from the start so screen readers announce the text.
 */
export default function SlowServiceNote({ delayMs = SLOW_AFTER_MS }) {
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs]);

  return (
    <p role="status" className="slow-service-note">
      {isSlow ? 'Waking up the analytics service. This can take up to a minute the first time.' : ''}
    </p>
  );
}
