// Maths for the small SVG line charts (components/analytics/LineChart.jsx):
// scales, tick values and line paths. No DOM, so it is easy to test.

/** Maps a value from [d0, d1] to [r0, r1]. */
export function linearScale([d0, d1], [r0, r1]) {
  const span = d1 - d0 || 1;
  return (v) => r0 + ((v - d0) / span) * (r1 - r0);
}

/**
 * Round tick values covering [min, max], about `count` of them, on steps of
 * 1, 2, 2.5 or 5 × a power of ten (0, 0.5, 1.0 … or 0, 15, 30 … for minutes).
 */
export function niceTicks(min, max, count = 5, steps = [1, 2, 2.5, 5, 10]) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (max < min) [min, max] = [max, min];
  if (max === min) return [min];
  const raw = (max - min) / Math.max(1, count);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = (steps.find((s) => s * power >= raw) ?? 10) * power;
  const first = Math.ceil(min / step - 1e-9) * step;
  const ticks = [];
  for (let v = first; v <= max + step * 1e-9; v += step) ticks.push(Number(v.toFixed(10)));
  return ticks;
}

/** Ticks for match minutes: every 15' (or 30' for long matches, 5' for short spans). */
export function minuteTicks(min, max) {
  const span = max - min;
  const step = span > 100 ? 30 : span > 30 ? 15 : span > 10 ? 5 : 1;
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) ticks.push(v);
  return ticks;
}

const fmt = (n) => Number(n.toFixed(2));

/**
 * SVG path through points [{x, y}] in pixels.
 * curve: 'linear' | 'step' (holds each value until the next x) | 'monotone'
 * (smooth, never overshoots: Fritsch–Carlson, same shape as d3's curveMonotoneX).
 */
export function linePath(points, curve = 'linear') {
  const pts = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!pts.length) return '';
  const start = `M${fmt(pts[0].x)},${fmt(pts[0].y)}`;
  if (pts.length === 1) return start;

  if (curve === 'step') {
    let d = start;
    for (let i = 1; i < pts.length; i++) d += `H${fmt(pts[i].x)}V${fmt(pts[i].y)}`;
    return d;
  }
  if (curve !== 'monotone' || pts.length < 3) {
    return start + pts.slice(1).map((p) => `L${fmt(p.x)},${fmt(p.y)}`).join('');
  }

  const n = pts.length;
  const dx = [], slope = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x;
    slope[i] = dx[i] ? (pts[i + 1].y - pts[i].y) / dx[i] : 0;
  }
  const tangent = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    tangent[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  }
  tangent[n - 1] = slope[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) { tangent[i] = 0; tangent[i + 1] = 0; continue; }
    const a = tangent[i] / slope[i];
    const b = tangent[i + 1] / slope[i];
    const h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      tangent[i] = t * a * slope[i];
      tangent[i + 1] = t * b * slope[i];
    }
  }
  let d = start;
  for (let i = 0; i < n - 1; i++) {
    const p = pts[i], q = pts[i + 1], third = dx[i] / 3;
    d += `C${fmt(p.x + third)},${fmt(p.y + tangent[i] * third)},${fmt(q.x - third)},${fmt(q.y - tangent[i + 1] * third)},${fmt(q.x)},${fmt(q.y)}`;
  }
  return d;
}

/** Index of the data row whose x is closest to `x` (rows sorted by x). */
export function nearestIndex(rows, xKey, x) {
  if (!rows.length) return -1;
  let best = 0;
  for (let i = 1; i < rows.length; i++) {
    if (Math.abs(rows[i][xKey] - x) < Math.abs(rows[best][xKey] - x)) best = i;
  }
  return best;
}
