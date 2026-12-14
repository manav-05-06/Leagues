import { formatCount, sharePct } from '../../ui/siteStats.js';

/**
 * Horizontal bars for a few named counts, biggest first. One colour (a single
 * measure), the number and share always written out, so nothing depends on
 * reading the bar's length or colour.
 * items: [{ key, label, value }]. showShare: add "· 42%" of the list's total.
 */
export default function BarList({ items, showShare = false, empty = 'Nothing counted yet.' }) {
  const total = items.reduce((s, i) => s + i.value, 0);
  const max = Math.max(0, ...items.map((i) => i.value));
  if (!total) return <p className="st-empty">{empty}</p>;
  return (
    <ul className="bl">
      {items.map((i) => (
        <li key={i.key} className="bl-row">
          <span className="bl-label">{i.label}</span>
          <span className="bl-track" aria-hidden="true">
            {i.value > 0 && <span className="bl-bar" style={{ width: `${Math.max(2, (i.value / max) * 100)}%` }} />}
          </span>
          <span className="bl-value">
            {formatCount(i.value)}
            {showShare && <span className="bl-share"> · {sharePct(i.value, total)}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
