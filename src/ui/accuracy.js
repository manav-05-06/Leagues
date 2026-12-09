// Turns the analytics API's backtest report (GET /models/accuracy?league=all)
// into the numbers the accuracy page shows.

import { getLeagueSeo } from '../seo/leagues.js';

/** Calibration bins with fewer matches than this are too noisy to show. */
export const MIN_BIN_MATCHES = 30;

/** The order leagues are listed in; anything else goes after these. */
const LEAGUE_ORDER = ['eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1', 'uefa.champions'];

const isReport = (r) => r && typeof r === 'object' && Number(r.test_matches) > 0;

/**
 * @param {Record<string, object>} report keyed by ESPN league slug
 * @returns {{
 *   leagues: Array<{ slug, name, matches, hitRate, homeRate, from, to }>,
 *   overall: { matches, hitRate, homeRate, from, to } | null,
 *   calibration: Array<{ bin, matches, predicted, observed }>,
 * }}
 */
export function summarizeAccuracy(report) {
  const entries = Object.entries(report || {}).filter(([, r]) => isReport(r));
  entries.sort(([a], [b]) => {
    const ia = LEAGUE_ORDER.indexOf(a);
    const ib = LEAGUE_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
  });

  const leagues = entries.map(([slug, r]) => ({
    slug,
    name: leagueName(slug),
    matches: r.test_matches,
    hitRate: r.hit_rate,
    homeRate: r.always_home_hit_rate,
    from: r.test_period?.from || null,
    to: r.test_period?.to || null,
  }));

  if (!leagues.length) return { leagues, overall: null, calibration: [] };

  const matches = leagues.reduce((n, l) => n + l.matches, 0);
  const weighted = (key) => leagues.reduce((sum, l) => sum + l[key] * l.matches, 0) / matches;
  const dates = (key) => leagues.map((l) => l[key]).filter(Boolean).sort();

  const overall = {
    matches,
    hitRate: weighted('hitRate'),
    homeRate: weighted('homeRate'),
    from: dates('from')[0] || null,
    to: dates('to').at(-1) || null,
  };

  // Pool each league's bins, weighting by how many matches fell in them.
  const bins = new Map();
  for (const [, r] of entries) {
    for (const b of r.calibration || []) {
      const acc = bins.get(b.bin) || { bin: b.bin, matches: 0, predicted: 0, observed: 0 };
      acc.matches += b.count;
      acc.predicted += b.predicted * b.count;
      acc.observed += b.observed * b.count;
      bins.set(b.bin, acc);
    }
  }
  const calibration = [...bins.values()]
    .filter((b) => b.matches >= MIN_BIN_MATCHES)
    .map((b) => ({ ...b, predicted: b.predicted / b.matches, observed: b.observed / b.matches }))
    .sort((a, b) => parseInt(a.bin, 10) - parseInt(b.bin, 10));

  return { leagues, overall, calibration };
}

/** 0.4968 → "50%" */
export const pct = (x) => `${Math.round(x * 100)}%`;

/** "20-40%" → "20–40%" */
export const binLabel = (bin) => bin.replace('-', '–');

/** "2026-11-22" → "22 Nov 2026" (UTC, so the day never shifts). */
export function formatDay(iso) {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** League display name, e.g. "eng.1" → "Premier League". */
export const leagueName = (slug) => getLeagueSeo(slug)?.name || slug;

/** "home" → "Arsenal win", "draw" → "Draw". */
export function resultLabel(side, homeName, awayName) {
  if (side === 'home') return `${homeName} win`;
  if (side === 'away') return `${awayName} win`;
  return 'Draw';
}

/**
 * The track record from GET /models/track-record, ready to show.
 * Null until the first prediction has been saved.
 */
export function summarizeTrackRecord(record, latest = 10) {
  if (!record?.since) return null;
  const scored = record.scored || 0;
  return {
    since: record.since,
    scored,
    correct: record.correct || 0,
    hitRate: scored ? record.correct / scored : null,
    homeRate: scored ? record.home_correct / scored : null,
    awaiting: record.awaiting_result || 0,
    recent: (record.recent || []).slice(0, latest).map((m) => ({
      id: m.event_id,
      league: leagueName(m.league),
      day: formatDay(m.kickoff?.slice(0, 10)),
      homeName: m.home_name,
      awayName: m.away_name,
      score: `${m.home_goals}–${m.away_goals}`,
      pickLabel: resultLabel(m.pick, m.home_name, m.away_name),
      pickChance: m.win_probability?.[m.pick] ?? null,
      correct: Boolean(m.correct),
    })),
  };
}
