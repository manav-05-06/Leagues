/**
 * A player's numbers by season, by team and all time, from ESPN's core API:
 *   athletes/{id}/statisticslog   every competition and team they have numbers with, season by season
 *   leagues/{slug}/seasons/{year}/types/{t}/teams/{team}/athletes/{id}/statistics/1   one of those
 *   leagues/all/seasons/{year}/athletes/{id}/eventlog   that year's matches
 * All time is those records added up. ESPN's own all-time figure isn't used:
 * it mixes in youth football and doesn't match its own seasons.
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
  'eng.3': 'League One', 'eng.trophy': 'EFL Trophy', 'ksa.kings.cup': 'King\u2019s Cup', 'nor.1': 'Eliteserien',
  'aut.1': 'Austrian Bundesliga', 'sui.1': 'Swiss Super League', 'tur.1': 'Süper Lig', 'usa.open': 'US Open Cup',
  'campeones.cup': 'Campeones Cup', 'concacaf.champions': 'Concacaf Champions Cup', 'concacaf.leagues.cup': 'Leagues Cup',
  'afc.champions': 'AFC Champions League', 'afc.cup': 'AFC Champions League Two', 'uefa.europa_qual': 'Europa League qualifying',
  'caf.nations': 'Africa Cup of Nations', 'caf.nations_qual': 'Africa Cup of Nations qualifying',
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

// Pre-season matches and friendly tournaments don't count towards a season.
const FRIENDLY = /^(club\.friendly|friendly\.|global\.(champs_cup|world_football_challenge)|esp\.joan_gamper|eng\.asia_trophy|jpn\.world_challenge)/;
// Under-21s, under-19s and the Olympics aren't part of a senior record.
const YOUTH = /[._]u\d\d(?:[._]|$)|^fifa\.olympics/;
// Competitions for national teams (the Club World Cup and Intercontinental Cup are for clubs).
const NATIONAL_TEAM = /^(fifa\.(?!cwc|intercontinental)|uefa\.(euro|euroq|nations)$|conmebol\.america|concacaf\.(gold|nations)|caf\.nations|afc\.asian)/;

/** True for a national team's competition. */
export function isNationalTeam(slug) {
  return NATIONAL_TEAM.test(String(slug || ''));
}

// ".../types/1/teams/360/athletes/230945/statistics/1": one team's numbers (the total of all teams has no "teams/360").
const STATS_URL = /\/leagues\/([^/]+)\/seasons\/(\d{4})\/types\/\d+\/(?:teams\/(\d+)\/)?athletes\/\d+\/statistics/;
const cleanRef = (ref) => String(ref || '').split('?')[0].replace(/^http:/, 'https:');

/**
 * What ESPN's statisticslog lists: one entry per competition, season, stage
 * and team, friendlies and youth football left out. Each points at that team's
 * own numbers: ESPN's figure for all teams together is missing for some
 * seasons (its 2020–21 Premier League) and tripled for others.
 * @returns {{ slug, year, teamId, url }[]}
 */
export function parseSeasonLog(json) {
  const out = [];
  const seen = new Set();
  for (const e of json?.entries || []) {
    const stats = e?.statistics || [];
    const teams = stats.filter((x) => x?.type === 'team');
    for (const s of teams.length ? teams : stats.slice(0, 1)) {
      const url = cleanRef(s?.statistics?.$ref);
      const m = url.match(STATS_URL);
      if (!m) continue;
      const [, slug, year, inUrl] = m;
      if (FRIENDLY.test(slug) || YOUTH.test(slug) || seen.has(url)) continue;
      seen.add(url);
      const teamId = inUrl || String(s?.team?.$ref || '').match(/\/teams\/(\d+)/)?.[1] || null;
      out.push({ slug, year, teamId, url });
    }
  }
  return out;
}

/**
 * The season a club competition counts towards. ESPN files each under its own
 * season, which is right except for the summer Club World Cup (from 2025):
 * for a European club it closes the season before it.
 */
function seasonYear(e, entries) {
  if (e.slug !== 'fifa.cwc' || Number(e.year) < 2025) return e.year;
  const prev = String(Number(e.year) - 1);
  return entries.some((x) => x.teamId === e.teamId && x.year === prev && !isCalendarYear(x.slug)) ? prev : e.year;
}

/**
 * Club competitions grouped by season, newest first: "2025–26", or "2026"
 * where the season is a calendar year. National-team football is left out
 * (ESPN files it by tournament, so it has no club season) unless it is all
 * there is.
 * @returns {{ year: string, label: string, entries: object[] }[]}
 */
export function seasonsFromLog(entries) {
  const clubs = (entries || []).filter((e) => !isNationalTeam(e.slug));
  const list = clubs.length ? clubs : entries || [];
  const byYear = new Map();
  for (const e of list) {
    const y = seasonYear(e, list);
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(e);
  }
  return [...byYear.entries()]
    .sort((a, b) => Number(b[0]) - Number(a[0]))
    .map(([year, group]) => ({
      year,
      label: group.some((e) => !isCalendarYear(e.slug)) ? seasonName(year) : String(year),
      entries: group,
    }));
}

export const NUMBER_KEYS = ['apps', 'starts', 'subIns', 'goals', 'assists', 'shots', 'onTarget', 'chances', 'yellow', 'red', 'saves', 'conceded', 'cleanSheets', 'penaltiesSaved'];

/** One ESPN statistics answer as its names and values. */
export function rawStats(json) {
  const raw = {};
  for (const c of json?.splits?.categories || []) {
    for (const s of c?.stats || []) {
      const v = Number(s?.value ?? s?.displayValue);
      if (s?.name && Number.isFinite(v)) raw[s.name] = v;
    }
  }
  return raw;
}

/** Several answers added together (the matches of a cup). */
export function sumRawStats(list) {
  const out = {};
  for (const raw of list) for (const [k, v] of Object.entries(raw)) out[k] = (out[k] || 0) + v;
  return out;
}

/**
 * ESPN's names and values (a season, or matches added up) as numbers.
 * A stat ESPN doesn't send is null, never 0. ESPN's older seasons only kept
 * appearances, goals and cards and send 0 for the rest: goals from no shots
 * gives that away, so shots and assists are unknown (null) there.
 */
export function numbersFromRaw(raw) {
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
  // ESPN lost most saves for some seasons (4 in 36 games). Goals let in with no
  // save at all, or under a save a game over ten or more, isn't believable.
  if (n.saves != null && n.conceded > 0 && (n.saves === 0 ? n.apps >= 3 : n.apps >= 10 && n.saves < n.apps)) n.saves = null;
  return n;
}

/** One ESPN statistics answer (a competition's season) as numbers. */
export function statNumbers(json) {
  return numbersFromRaw(rawStats(json));
}

/**
 * Numbers added up (a season's competitions, or a career's). Null where none of them has
 * it. Where only some have it (ESPN's older leagues have no assists, its
 * friendlies send 0s), a total of 0 says nothing, so it is null too, and any
 * other total is a floor: its key is listed in floor.
 * seen: how many games each stat is known from, for rates.
 * @returns {{ [key]: number|null, floor: string[], seen: object }}
 */
export function sumNumbers(list) {
  const out = { floor: [], seen: {} };
  for (const k of NUMBER_KEYS) {
    const all = (list || []).map((n) => n?.[k]);
    const known = all.filter((v) => v != null);
    const sum = known.length ? known.reduce((a, b) => a + b, 0) : null;
    // Short if some of them don't have it, or were short themselves.
    const some = known.length > 0 && (known.length < all.length || list.some((n) => n?.floor?.includes(k)));
    out[k] = some && sum === 0 ? null : sum;
    if (some && sum > 0) out.floor.push(k);
    if (out[k] != null) out.seen[k] = list.reduce((a, n) => a + (n?.[k] == null ? 0 : n.seen?.[k] ?? n.apps ?? 0), 0);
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

const keyOf = (r) => `${r.slug}|${r.year}|${r.teamId}`;

/** A cup's stages added together: one record per competition, season and team. */
export function mergeRecords(records) {
  const by = new Map();
  for (const r of records || []) {
    if (!by.has(keyOf(r))) by.set(keyOf(r), []);
    by.get(keyOf(r)).push(r);
  }
  return [...by.values()].map((list) => (list.length === 1 ? list[0] : { ...list[0], numbers: sumNumbers(list.map((r) => r.numbers)) }));
}

/** A league ("eng.1"), as opposed to a cup or tournament. */
export const isLeague = (slug) => /\.\d+$/.test(String(slug || ''));

/**
 * Cup records with two or more games beyond what ESPN lists matches for: it
 * has counted rounds twice (Messi's 2019 Copa América says 11 games, he
 * played 6). Leagues are left alone, as their match lists can have gaps.
 * @param records one season year's records, stages merged
 * @param items   that year's match list (ESPN's eventlog items)
 * @returns {{ record: object, urls: string[] }[]} what to count again, with each match's numbers
 */
export function overCounted(records, items) {
  const listed = new Map(); // "slug|teamId" -> event id -> that match's numbers
  for (const i of items || []) {
    const m = String(i?.event?.$ref || '').match(/\/leagues\/([^/]+)\/events\/(\d+)/);
    if (!i?.played || !m) continue;
    const key = `${m[1]}|${i.teamId}`;
    if (!listed.has(key)) listed.set(key, new Map());
    listed.get(key).set(m[2], cleanRef(i.statistics?.$ref));
  }
  return (records || []).flatMap((record) => {
    const urls = [...(listed.get(`${record.slug}|${record.teamId}`)?.values() || [])];
    const over = !isLeague(record.slug) && urls.length > 0 && urls.every(Boolean) && (record.numbers.apps ?? 0) >= urls.length + 2;
    return over ? [{ record, urls }] : [];
  });
}

/** Records split by team, each with its total. */
function byTeam(records) {
  const teams = new Map();
  for (const r of records) {
    if (!teams.has(r.teamId)) teams.set(r.teamId, []);
    teams.get(r.teamId).push(r);
  }
  return [...teams.entries()].map(([teamId, list]) => ({
    teamId,
    // A competition the team played in, to look its name up by.
    sample: { slug: list[0].slug, year: list[0].year, teamId },
    records: list,
    numbers: sumNumbers(list.map((r) => r.numbers)),
  }));
}

const appsOf = (x) => x.numbers.apps ?? 0;

/**
 * Season by season: a row for each team in each season, newest season first.
 * @returns {{ year, label, teamId, sample, numbers }[]}
 */
export function seasonRows(seasons, records) {
  const by = new Map((records || []).map((r) => [keyOf(r), r]));
  return (seasons || []).flatMap((s) => {
    const mine = [...new Set(s.entries.map(keyOf))].map((k) => by.get(k)).filter(Boolean);
    return byTeam(mine).sort((a, b) => appsOf(b) - appsOf(a)).map((t) => ({ ...t, year: s.year, label: s.label }));
  });
}

/** Each season added up over its teams, oldest first (the season chart). */
export function seasonTotals(seasons, records) {
  const rows = seasonRows(seasons, records);
  return [...(seasons || [])].reverse().flatMap((s) => {
    const mine = rows.filter((r) => r.year === s.year);
    return mine.length ? [{ year: s.year, label: s.label, numbers: sumNumbers(mine.map((r) => r.numbers)) }] : [];
  });
}

/**
 * All time, team by team: each club (latest first), then the national team.
 * @returns {{ teamId, sample, numbers, national: boolean, from: number, to: number }[]}
 */
export function teamTotals(records) {
  return byTeam(records || []).map(({ teamId, sample, numbers, records: list }) => {
    const national = list.every((r) => isNationalTeam(r.slug));
    // A European club season ends the year after it starts.
    const ends = list.map((r) => Number(r.year) + (national || isCalendarYear(r.slug) ? 0 : 1));
    return { teamId, sample, numbers, national, from: Math.min(...list.map((r) => Number(r.year))), to: Math.max(...ends) };
  }).sort((a, b) => a.national - b.national || b.to - a.to || b.from - a.from);
}

/** National-team football, tournament by tournament, newest first. */
export function nationalRows(records) {
  return (records || []).filter((r) => isNationalTeam(r.slug))
    .sort((a, b) => Number(b.year) - Number(a.year) || appsOf(b) - appsOf(a));
}

/** First and last years in the log, for "ESPN's records, 1998–2006". */
export function careerSpan(seasons) {
  const years = (seasons || []).flatMap((s) => (s.entries || [{ year: s.year }]).map((e) => Number(e.year))).filter(Number.isFinite);
  if (!years.length) return null;
  return { from: Math.min(...years), to: Math.max(...years) };
}
