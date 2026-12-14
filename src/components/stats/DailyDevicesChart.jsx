import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { linearScale, niceTicks } from '../../ui/lineChart.js';
import { formatCount, longDay, shortDay } from '../../ui/siteStats.js';

const PAD = { top: 12, right: 8, bottom: 28, left: 36 };
const GAP = 2; // surface gap between bars and between a bar's two parts
const RADIUS = 4;

/** A column part with rounded top corners (the free end); flat where it meets the baseline or the part below. */
function barPath(x, y, w, h, round) {
  if (h <= 0 || w <= 0) return '';
  const r = round ? Math.min(RADIUS, w / 2, h) : 0;
  return `M${x},${y + h}V${y + r}${r ? `Q${x},${y} ${x + r},${y}` : ''}H${x + w - r}${r ? `Q${x + w},${y} ${x + w},${y + r}` : ''}V${y + h}Z`;
}

/** Up to `count` evenly spaced indexes, always the first and the last. */
function labelIndexes(n, count) {
  if (n <= count) return [...Array(n).keys()];
  const step = (n - 1) / (count - 1);
  return [...new Set(Array.from({ length: count }, (_, i) => Math.round(i * step)))];
}

/**
 * Devices per day as columns: returning devices at the bottom, new devices
 * on top, so a column's height is everyone who opened the site that day.
 * rows: [{ day, active, new, returning }], oldest first (ui/siteStats.js).
 */
export default function DailyDevicesChart({ rows, height = 220 }) {
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState(-1);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const geo = useMemo(() => {
    if (!width || !rows.length) return null;
    const max = Math.max(...rows.map((r) => r.active));
    // Whole devices only: at least 0…4 so a quiet week doesn't show quarter-devices.
    // The top gridline is the next round number at or above the busiest day.
    const base = niceTicks(0, Math.max(4, max), 4).filter(Number.isInteger);
    const step = Math.max(1, (base[1] ?? 1) - (base[0] ?? 0));
    const top = Math.max(step, Math.ceil(max / step) * step);
    const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
    const y = linearScale([0, top], [height - PAD.bottom, PAD.top]);
    const band = (width - PAD.left - PAD.right) / rows.length;
    const barW = Math.max(1, band - GAP);
    const bars = rows.map((r, i) => {
      const x = PAD.left + i * band + (band - barW) / 2;
      const base = y(0);
      const hRet = base - y(r.returning);
      const hNew = base - y(r.new);
      const gap = hRet > 0 && hNew > 0 ? GAP : 0;
      return {
        x,
        returning: barPath(x, base - hRet, barW, hRet, hNew <= 0),
        fresh: barPath(x, base - hRet - gap - hNew, barW, hNew, true),
        tipY: base - hRet - gap - hNew,
      };
    });
    return { y, ticks, band, barW, bars, labels: labelIndexes(rows.length, width < 480 ? 4 : 7) };
  }, [width, height, rows]);

  const onPointer = (e) => {
    if (!geo) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - rect.left - PAD.left) / geo.band);
    setHover(i >= 0 && i < rows.length ? i : -1);
  };

  const total = rows.reduce((s, r) => s + r.active, 0);
  const label = `Devices per day, ${shortDay(rows[0]?.day)} to ${shortDay(rows[rows.length - 1]?.day)}: ${formatCount(total)} daily visits in all. The table below has each day.`;
  const row = rows[hover];
  const tipLeft = geo && row ? Math.min(Math.max(geo.bars[hover].x + geo.barW / 2, 90), width - 90) : 0;

  return (
    <div className="dd-chart" ref={wrapRef}>
      {geo && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={label}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setHover(-1)}
        >
          {geo.ticks.map((t) => (
            <g key={t} className="dd-grid">
              <line x1={PAD.left} x2={width - PAD.right} y1={geo.y(t)} y2={geo.y(t)} />
              <text x={PAD.left - 8} y={geo.y(t)} dy="0.32em" textAnchor="end">{formatCount(t)}</text>
            </g>
          ))}
          {geo.bars.map((b, i) => (
            <g key={rows[i].day} className={hover >= 0 && hover !== i ? 'dd-bar is-dim' : 'dd-bar'}>
              {b.returning && <path d={b.returning} className="dd-returning" />}
              {b.fresh && <path d={b.fresh} className="dd-new" />}
            </g>
          ))}
          {geo.labels.map((i) => {
            const last = i === rows.length - 1;
            const first = i === 0 && rows.length > 1;
            const x = first ? PAD.left : last ? width - PAD.right : geo.bars[i].x + geo.barW / 2;
            return (
              <text key={i} className="dd-axis" x={x} y={height - 8} textAnchor={first ? 'start' : last ? 'end' : 'middle'}>
                {shortDay(rows[i].day)}
              </text>
            );
          })}
        </svg>
      )}
      {row && (
        <div className="dd-tip" style={{ left: tipLeft, top: Math.max(0, geo.bars[hover].tipY - 8) }} role="status">
          <strong>{longDay(row.day)}</strong>
          <span><i className="dd-key dd-key-total" aria-hidden="true" />{formatCount(row.active)} active {row.active === 1 ? 'device' : 'devices'}</span>
          <span><i className="dd-key dd-key-new" aria-hidden="true" />{formatCount(row.new)} new</span>
          <span><i className="dd-key dd-key-returning" aria-hidden="true" />{formatCount(row.returning)} returning</span>
        </div>
      )}
    </div>
  );
}
