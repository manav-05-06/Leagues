/**
 * Whole percentages that add up to 100 (largest remainder), from 0-1 chances.
 * Every place that shows win chances uses this, and the API's sentences round
 * the same way (whole_percents in analytics-api/app/reasoning.py), so a match
 * never shows 83% in one spot and 82% in another.
 */
export function percents(wp) {
  const raw = [wp?.home, wp?.draw, wp?.away].map((p) => (Number.isFinite(p) && p > 0 ? p : 0));
  const total = raw[0] + raw[1] + raw[2];
  if (total <= 0) return { home: 0, draw: 0, away: 0 };
  const exact = raw.map((p) => (p / total) * 100);
  const out = exact.map(Math.floor);
  const order = exact.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]);
  const leftover = 100 - (out[0] + out[1] + out[2]);
  for (let k = 0; k < leftover; k += 1) out[order[k][1]] += 1;
  return { home: out[0], draw: out[1], away: out[2] };
}
