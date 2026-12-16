import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { linearScale, niceTicks, minuteTicks, linePath, nearestIndex } from '../../ui/lineChart.js';

const PAD = { top: 12, right: 12, bottom: 24, left: 38 };
const AXIS_COLOUR = 'var(--text-muted, #94a3b8)';

/**
 * A small responsive SVG line chart over match minutes (replaces Recharts,
 * which was ~75% of the match popup's download).
 *
 * data:     rows, sorted by xKey
 * series:   [{ key, color, width = 2, dash, curve: 'linear' | 'step' | 'monotone' }]
 * markers:  [{ x, y, r = 5, fill, stroke, strokeWidth }] in data units
 * yDomain:  [min, max]; defaults to 0 … the largest value
 * renderTooltip(row): content shown while hovering / touching near that row
 */
export default function LineChart({
  data,
  xKey = 'minute',
  series,
  markers = [],
  yDomain,
  yTickFormat = (v) => v,
  xTickFormat = (v) => `${v}'`,
  height = 160,
  renderTooltip,
}) {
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
    if (!width || data.length < 2) return null;
    const xs = data.map((d) => d[xKey]);
    const xMin = Math.min(...xs), xMax = Math.max(...xs);
    const yMax = yDomain?.[1] ?? Math.max(0, ...data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0)));
    const yMin = yDomain?.[0] ?? 0;
    const x = linearScale([xMin, xMax], [PAD.left, width - PAD.right]);
    const y = linearScale([yMin, yMax || 1], [height - PAD.bottom, PAD.top]);
    return {
      x, y, xMin, xMax,
      xTicks: minuteTicks(xMin, xMax),
      yTicks: niceTicks(yMin, yMax || 1, 4),
      paths: series.map((s) => linePath(data.map((d) => ({ x: x(d[xKey]), y: y(Number(d[s.key])) })), s.curve)),
    };
  }, [width, height, data, xKey, series, yDomain]);

  const onPointer = (e) => {
    if (!geo) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const minute = geo.xMin + ((px - PAD.left) / (width - PAD.left - PAD.right)) * (geo.xMax - geo.xMin);
    setHover(nearestIndex(data, xKey, minute));
  };

  const row = hover >= 0 ? data[hover] : null;
  const hoverX = row && geo ? geo.x(row[xKey]) : 0;

  return (
    <div ref={wrapRef} className="mini-chart" style={{ position: 'relative', width: '100%', height }}>
      {geo && (
        <svg
          width={width}
          height={height}
          role="presentation"
          style={{ display: 'block', touchAction: 'pan-y' }}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setHover(-1)}
        >
          {/* Grid and axes */}
          {geo.yTicks.map((t) => (
            <g key={`y${t}`}>
              <line x1={PAD.left} x2={width - PAD.right} y1={geo.y(t)} y2={geo.y(t)} stroke="rgba(255,255,255,0.05)" strokeDasharray="3 3" />
              <text x={PAD.left - 6} y={geo.y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={AXIS_COLOUR}>{yTickFormat(t)}</text>
            </g>
          ))}
          {geo.xTicks.map((t) => (
            <g key={`x${t}`}>
              <line x1={geo.x(t)} x2={geo.x(t)} y1={PAD.top} y2={height - PAD.bottom} stroke="rgba(255,255,255,0.05)" strokeDasharray="3 3" />
              <text x={geo.x(t)} y={height - PAD.bottom + 15} textAnchor="middle" fontSize={11} fill={AXIS_COLOUR}>{xTickFormat(t)}</text>
            </g>
          ))}
          <line x1={PAD.left} x2={width - PAD.right} y1={height - PAD.bottom} y2={height - PAD.bottom} stroke={AXIS_COLOUR} strokeOpacity={0.5} />

          {/* Lines */}
          {series.map((s, i) => (
            <path key={s.key} d={geo.paths[i]} fill="none" stroke={s.color} strokeWidth={s.width ?? 2} strokeDasharray={s.dash} strokeLinejoin="round" />
          ))}

          {/* Markers (goals, red cards) */}
          {markers.map((m, i) => (
            <circle key={i} cx={geo.x(m.x)} cy={geo.y(m.y)} r={m.r ?? 5} fill={m.fill} stroke={m.stroke} strokeWidth={m.strokeWidth ?? 2} />
          ))}

          {/* Hover guide */}
          {row && (
            <line x1={hoverX} x2={hoverX} y1={PAD.top} y2={height - PAD.bottom} stroke="rgba(255,255,255,0.35)" />
          )}
        </svg>
      )}

      {row && renderTooltip && (
        <div
          className="mini-chart-tip"
          style={{
            position: 'absolute',
            top: 0,
            pointerEvents: 'none',
            zIndex: 2,
            ...(hoverX > width / 2 ? { right: width - hoverX + 10 } : { left: hoverX + 10 }),
          }}
        >
          {renderTooltip(row)}
        </div>
      )}
    </div>
  );
}

/** Tooltip box styled like the old Recharts tooltips. */
export function ChartTip({ title, children }) {
  return (
    <div
      style={{
        background: 'var(--surface-2)',
        border: '1px solid rgba(255, 255, 255, 0.15)',
        borderRadius: 'var(--radius-m)',
        padding: '8px 10px',
        fontSize: '12px',
        color: 'var(--text)',
        whiteSpace: 'nowrap',
      }}
    >
      <div
        style={{
          fontWeight: 700,
          borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
          paddingBottom: '4px',
          marginBottom: '4px',
          display: 'flex',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        {title}
      </div>
      {children}
    </div>
  );
}
