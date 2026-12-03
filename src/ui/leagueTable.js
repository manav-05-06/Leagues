/**
 * League table helpers: table zones (Champions League places, relegation…)
 * in the site's colours, and small formatting bits.
 *
 * ESPN gives each row a `note` like { description: 'Champions League', rank: 4 }
 * with its own pastel colour (sometimes malformed, e.g. '##B5E7CE'), so we
 * map zones to our own tones instead:
 *   good-1  the top zone (yellow accent)
 *   good-2  the next zone (dimmer accent)
 *   mid     any further "good" zone (grey)
 *   bad     relegation / eliminated (red)
 */

const BAD = /relegat|eliminat|drop|demot/i;

/** Zones in table order: [{ key, label, tone }] for one group (or all groups). */
export function tableZones(groups) {
  const seen = new Map();
  (groups || []).forEach((g) => (g.entries || []).forEach((e) => {
    const label = e.note?.description;
    if (!label || seen.has(label)) return;
    seen.set(label, { label, first: e.rank ?? Infinity });
  }));
  let good = 0;
  return [...seen.values()]
    .sort((a, b) => a.first - b.first)
    .map(({ label }) => {
      const bad = BAD.test(label);
      const tone = bad ? 'bad' : (++good === 1 ? 'good-1' : good === 2 ? 'good-2' : 'mid');
      return { key: label, label: sentence(label), tone };
    });
}

/** Tone for one row, given the zones from tableZones. Null when mid-table. */
export function zoneTone(entry, zones) {
  const label = entry?.note?.description;
  if (!label) return null;
  return zones.find((z) => z.key === label)?.tone || null;
}

/** "+5" / "-3" / "0". */
export function signed(value) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return String(value ?? '');
  return n > 0 ? `+${n}` : String(n);
}

/** 2026 -> "2026–27". */
export function seasonLabel(season) {
  const y = parseInt(season, 10);
  return Number.isFinite(y) ? `${y}–${String(y + 1).slice(-2)}` : String(season ?? '');
}

/** Most games played by any team: a stand-in for "matchday". */
export function gamesPlayed(groups) {
  let max = 0;
  (groups || []).forEach((g) => (g.entries || []).forEach((e) => {
    max = Math.max(max, parseInt(e.stats?.played, 10) || 0);
  }));
  return max;
}

function sentence(s) {
  const t = String(s).trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}
