import { useState } from 'react';

/** A scoreboard number: when it changes on screen the old one folds away and the new one drops in. Still on first sight. */
export default function FlipDigit({ value }) {
  const [shown, setShown] = useState(value);
  const [old, setOld] = useState(null);
  if (value !== shown) {
    setShown(value);
    setOld(shown);
  }
  return (
    <span className="flip">
      {old !== null && <span key={`old-${old}-${value}`} className="flip-old" aria-hidden="true">{old}</span>}
      <span key={value} className={old !== null ? 'flip-new' : undefined}>{value}</span>
    </span>
  );
}
