/**
 * The men's Ballon d'Or since 1956, from src/data/ballonDor.js (built from
 * Wikipedia by scripts/build-ballon-dor.mjs). The functions take the data, so
 * a page can load it only when needed.
 */
import { nameKey } from './playerCard.js';

/** A year's row as an object. ids: the player's ESPN id, when known. */
function entry(data, [rank, p, club, country, points]) {
  const [name, born, espnId] = data.players[p];
  return { rank, key: p, name, born, espnId, club, country, points };
}

/**
 * Votes as shown: a share of the vote (the FIFA years, 2010-2015) has a %.
 * Without a number there is nothing to show.
 */
export function pointsText(points, year) {
  if (points == null || points === '') return '';
  return year >= 2010 && year <= 2015 ? `${String(points).replace(/%$/, '')}%` : String(points);
}

/** Every year, newest first: { year, cancelled, count, top: the first three }. */
export function ballonDorYears(data) {
  return (data?.years || []).map((y) => ({
    year: y.year,
    cancelled: Boolean(y.cancelled),
    count: y.rows.length,
    top: y.rows.filter((r) => r[0] != null && r[0] <= 3).map((r) => entry(data, r)),
  }));
}

/** One year's whole ranking; nominees without a vote (rank null) come last. Null for an unknown year. */
export function ballonDorYear(data, year) {
  const y = (data?.years || []).find((x) => x.year === Number(year));
  return y ? { year: y.year, cancelled: Boolean(y.cancelled), rows: y.rows.map((r) => entry(data, r)) } : null;
}

/** Players with at least `min` wins, most first: { ...player, years: number[] }. */
export function mostWins(data, min = 2) {
  const wins = new Map();
  for (const y of data?.years || []) {
    for (const r of y.rows) {
      if (r[0] !== 1) continue;
      if (!wins.has(r[1])) wins.set(r[1], { ...entry(data, r), years: [] });
      wins.get(r[1]).years.push(y.year);
    }
  }
  return [...wins.values()]
    .filter((w) => w.years.length >= min)
    .sort((a, b) => b.years.length - a.years.length || b.years[0] - a.years[0]);
}

/**
 * Which of the data's players this is: by ESPN id, else the same full name
 * and birth year. A name alone never counts (there have been several
 * Ronaldos). -1 when they have never been in a ranking.
 */
function findPlayer(data, { id, name, born }) {
  const list = data?.players || [];
  const byId = id ? list.findIndex((p) => p[2] === String(id)) : -1;
  // Wikidata's ESPN ids have the odd mistake: a different birth year rules one out.
  if (byId >= 0 && !(born && list[byId][1] && Math.abs(list[byId][1] - born) > 1)) return byId;
  if (!name || !born) return -1;
  const want = nameKey(name);
  return list.findIndex((p) => p[1] === born && nameKey(p[0]) === want);
}

/**
 * A player's Ballon d'Or record, or null if they have never been in a ranking.
 * @param player { id, name, born }
 * @returns {{ wins: number[], podiums: number, best: number|null, entries: { year, rank, club, points }[] }}
 *   newest first; rank null = nominated without a vote
 */
export function ballonDorRecord(data, player) {
  const who = findPlayer(data, player || {});
  if (who < 0) return null;
  const entries = [];
  for (const y of data.years) {
    const r = y.rows.find((x) => x[1] === who);
    if (r) entries.push({ year: y.year, rank: r[0], club: r[2], points: pointsText(r[4], y.year) });
  }
  const ranks = entries.map((e) => e.rank).filter((r) => r != null);
  return {
    wins: entries.filter((e) => e.rank === 1).map((e) => e.year),
    podiums: ranks.filter((r) => r <= 3).length,
    best: ranks.length ? Math.min(...ranks) : null,
    entries,
  };
}
