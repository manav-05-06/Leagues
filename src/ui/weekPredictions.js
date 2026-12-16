/**
 * The weekly predictions page (src/pages/PredictionsPage.jsx): grouping the
 * week's matches by day, the league filter, and the numbers on each card.
 * Pure functions of GET /predict/week's answer.
 */
import { leagueName } from './accuracy.js';
import { baseImportance } from './importance.js';

export { percents } from './percents.js';

const LEAGUE_ORDER = ['eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1', 'uefa.champions'];

/** Local calendar day of an ISO time, as "YYYY-MM-DD" (en-CA formats it that way). */
export function localDayKey(iso, timeZone) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-CA', { timeZone });
}

/** "Today", "Tomorrow" or "Saturday 19 December" for a day key, relative to `todayKey`. */
export function dayLabel(key, todayKey) {
  const [y, m, d] = key.split('-').map(Number);
  const day = Date.UTC(y, m - 1, d);
  const [ty, tm, td] = todayKey.split('-').map(Number);
  const diff = Math.round((day - Date.UTC(ty, tm - 1, td)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return new Date(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

/** Kick-off time in the reader's time zone, e.g. "20:00". */
export function kickoffTime(iso, timeZone) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone });
}

/** The matches in order, grouped by local day: [{ key, label, matches }]. */
export function groupByDay(matches = [], { now = new Date(), timeZone } = {}) {
  const todayKey = localDayKey(now.toISOString(), timeZone);
  const days = new Map();
  for (const m of [...matches].sort((a, b) => a.kickoff.localeCompare(b.kickoff))) {
    const key = localDayKey(m.kickoff, timeZone);
    if (!key) continue;
    if (!days.has(key)) days.set(key, { key, label: dayLabel(key, todayKey), matches: [] });
    days.get(key).matches.push(m);
  }
  return [...days.values()];
}

/** Leagues present this week, in the site's usual order, with how many matches each. */
export function leagueOptions(matches = []) {
  const counts = new Map();
  for (const m of matches) counts.set(m.league, (counts.get(m.league) || 0) + 1);
  return [...counts.entries()]
    .sort(([a], [b]) => {
      const ia = LEAGUE_ORDER.indexOf(a);
      const ib = LEAGUE_ORDER.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
    })
    .map(([slug, count]) => ({ slug, name: leagueName(slug), count }));
}

/** "Real Madrid win" / "Draw": what the model picks. */
export function pickLabel(match) {
  if (match.pick === 'home') return `${match.home.name} win`;
  if (match.pick === 'away') return `${match.away.name} win`;
  return 'Draw';
}

/** The next matches still to kick off, soonest first: of one league, or of all of them. */
export function nextPredictions(matches = [], { league = 'all', now = Date.now(), limit = 5 } = {}) {
  return matches
    .filter((m) => (league === 'all' || m.league === league) && Date.parse(m.kickoff) > now)
    .sort((a, b) => a.kickoff.localeCompare(b.kickoff))
    .slice(0, limit);
}

/** The week's biggest match still to come (competition, clubs, derby): the page leads with it. Null when none are left. */
export function biggestMatch(matches = [], now = Date.now()) {
  const size = (m) => baseImportance({ leagueSlug: m.league, homeTeam: m.home, awayTeam: m.away });
  return matches
    .filter((m) => Date.parse(m.kickoff) > now)
    .sort((a, b) => size(b) - size(a) || a.kickoff.localeCompare(b.kickoff))[0] || null;
}

/** How sure the model is, for the week's headline numbers: "clear" (60%+), "lean" or "close" (under 40%). */
export function confidence(match) {
  const wp = match.win_probability || {};
  const top = Math.max(wp.home || 0, wp.draw || 0, wp.away || 0);
  if (top >= 0.6) return 'clear';
  if (top < 0.4) return 'close';
  return 'lean';
}

/** The week in numbers: matches, clear favourites, too close to call. */
export function weekSummary(matches = []) {
  const byLevel = { clear: 0, lean: 0, close: 0 };
  for (const m of matches) byLevel[confidence(m)] += 1;
  const strongest = [...matches]
    .filter((m) => m.pick !== 'draw')
    .sort((a, b) => b.win_probability[b.pick] - a.win_probability[a.pick])[0] || null;
  return { total: matches.length, ...byLevel, strongest };
}
