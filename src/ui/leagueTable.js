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

const statNum = (e, key) => {
  const n = parseInt(e?.stats?.[key], 10);
  return Number.isFinite(n) ? n : null;
};

/**
 * Headline facts for a single table, for the side panel on wide screens:
 * [{ key, label, team, value, detail }]. Ties go to the higher-placed team.
 */
export function seasonGlance(entries) {
  const list = (entries || []).filter((e) => e?.team?.name && statNum(e, 'played'));
  if (list.length < 2) return [];
  const byRank = [...list].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
  const best = (key, dir) => byRank.reduce((top, e) => {
    const v = statNum(e, key);
    if (v == null) return top;
    if (!top || (dir > 0 ? v > statNum(top, key) : v < statNum(top, key))) return e;
    return top;
  }, null);
  const out = [];
  const [first, second] = byRank;
  const gap = (statNum(first, 'points') ?? 0) - (statNum(second, 'points') ?? 0);
  out.push({
    key: 'leader', label: 'Top of the table', team: first.team, value: `${statNum(first, 'points')} pts`,
    detail: gap > 0 ? `${gap} pt${gap === 1 ? '' : 's'} clear of ${second.team.shortName || second.team.name}` : `Level with ${second.team.shortName || second.team.name}`,
  });
  const attack = best('goalsFor', 1);
  if (attack) out.push({ key: 'attack', label: 'Best attack', team: attack.team, value: `${statNum(attack, 'goalsFor')} scored`, detail: `in ${statNum(attack, 'played')} games` });
  const defence = best('goalsAgainst', -1);
  if (defence) out.push({ key: 'defence', label: 'Best defence', team: defence.team, value: `${statNum(defence, 'goalsAgainst')} conceded`, detail: `in ${statNum(defence, 'played')} games` });
  const wins = best('wins', 1);
  if (wins) out.push({ key: 'wins', label: 'Most wins', team: wins.team, value: `${statNum(wins, 'wins')} wins`, detail: `${statNum(wins, 'draws') ?? 0} drawn, ${statNum(wins, 'losses') ?? 0} lost` });
  const draws = best('draws', 1);
  if (draws && statNum(draws, 'draws') > 0) out.push({ key: 'draws', label: 'Most draws', team: draws.team, value: `${statNum(draws, 'draws')} draws`, detail: '' });
  return out;
}
