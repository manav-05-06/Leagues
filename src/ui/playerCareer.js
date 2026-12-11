/**
 * A player's numbers by season and all time, from ESPN's core API:
 *   athletes/{id}/statisticslog   every competition the player has numbers in, season by season
 *   leagues/{slug}/seasons/{year}/types/{t}/athletes/{id}/statistics   one competition, one season
 *   athletes/{id}/statistics      ESPN's all-time totals (no assists or shots in them)
 * Works for retired players too (Zidane's records start at the 1998 World Cup).
 */
import { isCalendarYear, seasonName } from './seasons.js';

const NAMES = {
  'eng.1': 'Premier League', 'eng.2': 'Championship', 'eng.fa': 'FA Cup', 'eng.league_cup': 'League Cup', 'eng.charity': 'Community Shield',
  'esp.1': 'LaLiga', 'esp.2': 'LaLiga 2', 'esp.copa_del_rey': 'Copa del Rey', 'esp.super_cup': 'Supercopa de España',
  'ita.1': 'Serie A', 'ita.2': 'Serie B', 'ita.coppa_italia': 'Coppa Italia', 'ita.super_cup': 'Supercoppa Italiana',
  'ger.1': 'Bundesliga', 'ger.2': '2. Bundesliga', 'ger.dfb_pokal': 'DFB-Pokal', 'ger.super_cup': 'German Super Cup',
  'fra.1': 'Ligue 1', 'fra.2': 'Ligue 2', 'fra.coupe_de_france': 'Coupe de France', 'fra.coupe_de_la_ligue': 'Coupe de la Ligue', 'fra.super_cup': 'Trophée des Champions',
  'ned.1': 'Eredivisie', 'por.1': 'Primeira Liga', 'sco.1': 'Scottish Premiership', 'usa.1': 'MLS', 'ksa.1': 'Saudi Pro League',
  'uefa.champions': 'Champions League', 'uefa.europa': 'Europa League', 'uefa.europa.conf': 'Conference League', 'uefa.super_cup': 'UEFA Super Cup',
  'fifa.world': 'World Cup', 'fifa.cwc': 'Club World Cup', 'fifa.confederations': 'Confederations Cup', 'fifa.friendly': 'International friendlies',
  'uefa.euro': 'Euro', 'uefa.euroq': 'Euro qualifying', 'uefa.nations': 'Nations League',
  'conmebol.america': 'Copa América', 'conmebol.libertadores': 'Copa Libertadores',
};

/** "eng.1" -> "Premier League"; an unknown one from its slug ("esp.joan_gamper" -> "Joan Gamper"). */
export function competitionName(slug) {
  const s = String(slug || '');
  if (NAMES[s]) return NAMES[s];
  if (/^fifa\.worldq/.test(s)) return 'World Cup qualifying';
  const parts = s.split('.');
  const last = parts[parts.length - 1] || s;
  if (/^\d+$/.test(last)) return s.toUpperCase();
  return last.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

// Pre-season and club friendlies don't count towards a season.
const CLUB_FRIENDLY = /^(club\.friendly|friendly\.)/;

const STATS_URL = /\/leagues\/([^/]+)\/seasons\/(\d{4})\/types\/(\d+)\/athletes\/(\d+)\/statistics/;

/**
 * The competitions in ESPN's statisticslog, friendlies left out.
 * Each points at the season's total (the log links ESPN's "home" split).
 * @returns {{ slug, year, teamId, url }[]}
 */
export function parseSeasonLog(json) {
  const out = [];
  const seen = new Set();
  for (const e of json?.entries || []) {
    const stats = e?.statistics || [];
    const s = stats.find((x) => x?.type === 'total') || stats[0];
    const ref = String(s?.statistics?.$ref || '');
    const m = ref.match(STATS_URL);
    if (!m) continue;
    const [, slug, year, type, athlete] = m;
    if (CLUB_FRIENDLY.test(slug)) continue;
    const url = `https://sports.core.api.espn.com/v2/sports/soccer/leagues/${slug}/seasons/${year}/types/${type}/athletes/${athlete}/statistics`;
    if (seen.has(url)) continue;
    seen.add(url);
    const team = String(s?.team?.$ref || '').match(/\/teams\/(\d+)/);
    out.push({ slug, year, teamId: team ? team[1] : null, url });
  }
  return out;
}

// Summer tournaments close the season before them: the 2006 World Cup is part of 2005–06.
const SUMMER_TOURNAMENT = /^(fifa\.(world|confederations|cwc)|uefa\.euro|conmebol\.america)$/;
const INTERNATIONAL = /^(fifa|uefa|conmebol|concacaf|caf|afc)\./;
// Competitions for national teams (the Club World Cup is for clubs).
const NATIONAL_TEAM = /^(fifa\.(?!cwc)|uefa\.(euro|euroq|nations)$|conmebol\.america|concacaf\.(gold|nations)|caf\.nations|afc\.asian)/;

/**
 * The season an entry counts towards. ESPN files tournaments and
 * internationals by calendar year; for a player in a European-style league
 * the year before, a summer tournament belongs to that season, and so do a
 * year's internationals when no club season follows (he retired, like Zidane
 * in 2006). Calendar-year leagues (MLS, Brazil) keep their own year.
 */
function seasonYear(e, clubYears) {
  if (!isCalendarYear(e.slug)) return e.year;
  const prev = String(Number(e.year) - 1);
  if (!clubYears.has(prev)) return e.year;
  if (SUMMER_TOURNAMENT.test(e.slug)) return prev;
  if (INTERNATIONAL.test(e.slug) && !clubYears.has(e.year)) return prev;
  return e.year;
}

/**
 * Competitions grouped by season, newest first. A season with a league like
 * the Premier League is "2025–26" (and takes in the summer's World Cup or
 * Euro); one with only tournaments or friendlies is just "1998".
 * @returns {{ year: string, label: string, entries: object[] }[]}
 */
export function seasonsFromLog(entries) {
  const clubYears = new Set((entries || []).filter((e) => !isCalendarYear(e.slug)).map((e) => e.year));
  const byYear = new Map();
  for (const e of entries || []) {
    const y = seasonYear(e, clubYears);
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(e);
  }
  return [...byYear.entries()]
    .sort((a, b) => Number(b[0]) - Number(a[0]))
    .map(([year, list]) => ({
      year,
      label: list.some((e) => !isCalendarYear(e.slug)) ? seasonName(year) : String(year),
      entries: list,
    }));
}

export const NUMBER_KEYS = ['apps', 'starts', 'subIns', 'goals', 'assists', 'shots', 'onTarget', 'chances', 'yellow', 'red', 'saves', 'conceded', 'cleanSheets', 'penaltiesSaved'];

/**
 * One ESPN statistics answer (a competition's season, or all time) as numbers.
 * A stat ESPN doesn't send is null, never 0. ESPN's older seasons only kept
 * appearances, goals and cards and send 0 for the rest: goals from no shots
 * gives that away, so shots and assists are unknown (null) there.
 */
export function statNumbers(json) {
  const raw = {};
  for (const c of json?.splits?.categories || []) {
    for (const s of c?.stats || []) {
      const v = Number(s?.value ?? s?.displayValue);
      if (s?.name && Number.isFinite(v)) raw[s.name] = v;
    }
  }
  const get = (name) => (name in raw ? raw[name] : null);
  const n = {
    apps: get('appearances'),
    starts: get('starts'),
    subIns: get('subIns'),
    goals: get('totalGoals'),
    assists: get('goalAssists'),
    shots: get('totalShots'),
    onTarget: get('shotsOnTarget'),
    chances: get('shotAssists'),
    yellow: get('yellowCards'),
    red: get('redCards'),
    saves: get('saves'),
    conceded: get('goalsConceded'),
    cleanSheets: get('cleanSheet'),
    penaltiesSaved: get('penaltyKicksSaved'),
  };
  if (n.starts == null && n.apps != null && n.subIns != null) n.starts = Math.max(0, n.apps - n.subIns);
  if (n.goals > 0 && n.shots === 0) {
    n.shots = null;
    n.onTarget = null;
    n.assists = null;
    n.chances = null;
  }
  // Assists from no chances created, or a run of games with no shots and no
  // chances (ESPN's all-time numbers have no shots): chances weren't recorded.
  if (n.chances === 0 && (n.assists > 0 || (!n.shots && n.apps >= 3))) n.chances = null;
  // A run of games with no saves, goals or clean sheets: keeping wasn't recorded.
  if (n.apps >= 3 && !n.saves && !n.conceded && !n.cleanSheets) {
    n.saves = null;
    n.conceded = null;
    n.cleanSheets = null;
  }
  return n;
}

/**
 * Numbers added up (a season's competitions). Null where none of them has
 * it. Where only some have it (ESPN's older leagues have no assists, its
 * friendlies send 0s), a total of 0 says nothing, so it is null too, and any
 * other total is a floor: its key is listed in floor.
 * @returns {{ [key]: number|null, floor: string[] }}
 */
export function sumNumbers(list) {
  const out = { floor: [] };
  for (const k of NUMBER_KEYS) {
    const all = (list || []).map((n) => n?.[k]);
    const known = all.filter((v) => v != null);
    const sum = known.length ? known.reduce((a, b) => a + b, 0) : null;
    const some = known.length > 0 && known.length < all.length;
    out[k] = some && sum === 0 ? null : sum;
    if (some && sum > 0) out.floor.push(k);
  }
  return out;
}

/** A competition the player actually played in (ESPN also lists squads they sat out). */
export function playedIn(n) {
  return (n?.apps ?? 0) > 0 || (n?.goals ?? 0) > 0;
}

const perGame = (v, apps) => (v != null && apps ? (v / apps).toFixed(2) : null);

/**
 * The card's stat tiles for a season or all time.
 * @param view 'season' | 'career'
 * @returns {{ label, value }[]} only the ones ESPN has
 */
export function statTiles(n, { isKeeper = false, view = 'season' } = {}) {
  if (!n) return [];
  const career = view === 'career';
  const tiles = [
    { label: 'Apps', value: n.apps, key: 'apps' },
    ...(career ? [{ label: 'Starts', value: n.starts, key: 'starts' }] : []),
    ...(isKeeper
      ? [
          { label: 'Clean sheets', value: n.cleanSheets, key: 'cleanSheets' },
          { label: 'Saves', value: n.saves, key: 'saves' },
          { label: 'Conceded', value: n.conceded, key: 'conceded' },
          ...(career ? [{ label: 'Penalties saved', value: n.penaltiesSaved, key: 'penaltiesSaved' }] : []),
        ]
      : [
          { label: 'Goals', value: n.goals, key: 'goals' },
          ...(career ? [{ label: 'Goals a game', value: perGame(n.goals, n.apps) }] : []),
          { label: 'Assists', value: n.assists, key: 'assists' },
          ...(career ? [{ label: 'Chances created', value: n.chances, key: 'chances' }] : [
            { label: 'Shots', value: n.shots, key: 'shots' },
            { label: 'On target', value: n.onTarget, key: 'onTarget' },
          ]),
        ]),
    { label: 'Yellow cards', value: n.yellow, key: 'yellow' },
    { label: 'Red cards', value: n.red, key: 'red' },
  ];
  return tiles
    .filter((t) => t.value != null)
    // A red card count of 0 is noise; show it only when there is one.
    .filter((t) => t.label !== 'Red cards' || Number(t.value) > 0)
    .map((t) => ({ label: t.label, value: `${t.value}${t.key && n.floor?.includes(t.key) ? '+' : ''}` }));
}

/**
 * Who a player played for in a season: the clubs (league entries), or the
 * national team when that season is only internationals. One entry per team.
 * @returns {{ slug, year, teamId }[]}
 */
export function seasonTeams(season) {
  const list = season?.entries || [];
  const club = list.filter((e) => !NATIONAL_TEAM.test(e.slug));
  const seen = new Set();
  return (club.length ? club : list).filter((e) => e.teamId && !seen.has(e.teamId) && seen.add(e.teamId))
    .map(({ slug, year, teamId }) => ({ slug, year, teamId }));
}

/**
 * Totals of the seasons' numbers. "plus" marks a total that is a floor:
 * some seasons have no record of it (ESPN's older seasons have no assists).
 * @returns {{ [key]: { value: number|null, plus: boolean } }}
 */
export function historyTotals(list) {
  const out = {};
  for (const k of NUMBER_KEYS) {
    const vals = (list || []).map((n) => n?.[k]);
    const known = vals.filter((v) => v != null);
    const floor = (list || []).some((n) => n?.floor?.includes(k));
    out[k] = { value: known.length ? known.reduce((a, b) => a + b, 0) : null, plus: known.length > 0 && (known.length < vals.length || floor) };
  }
  return out;
}

/** First and last years in the log, for "ESPN's records, 1998–2006". */
export function careerSpan(seasons) {
  const years = (seasons || []).flatMap((s) => (s.entries || [{ year: s.year }]).map((e) => Number(e.year))).filter(Number.isFinite);
  if (!years.length) return null;
  return { from: Math.min(...years), to: Math.max(...years) };
}
