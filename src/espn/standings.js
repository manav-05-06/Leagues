// League tables, stat leaders and the teams in a league.
// ESPN's public soccer API; src/api.js re-exports everything here.

import { darkCrest } from '../ui/crest.js';
import { parseCoreLeaders, parseSiteLeaders, withRanks } from '../ui/leagueStats.js';
import { httpsUrl, mapLimit, espnFetch } from './http.js';

export async function fetchLeagueStandings(leagueSlug = 'eng.1', season) {
  const slug = (leagueSlug && leagueSlug !== 'all') ? leagueSlug : 'eng.1';
  const url = `https://site.api.espn.com/apis/v2/sports/soccer/${slug}/standings?season=${season}`;
  const res = await espnFetch(url);
  if (!res.ok) {
    throw new Error(`ESPN Standings returned ${res.status}`);
  }
  const data = await res.json();

  const groups = (data.children || []).map(child => {
    const groupName = child.name || child.abbreviation || 'League Standings';
    const rawEntries = child.standings?.entries || [];

    const entries = rawEntries.map(entry => {
      const getStat = (name) => entry.stats?.find(s => s.name === name)?.displayValue || '0';

      return {
        id: entry.team?.id,
        rank: parseInt(getStat('rank') || entry.team?.rank || '0', 10) || 1,
        team: {
          id: entry.team?.id,
          name: entry.team?.displayName || entry.team?.name || 'Unknown',
          shortName: entry.team?.shortDisplayName || entry.team?.abbreviation || '',
          logo: darkCrest(entry.team?.logos?.[0]?.href || null),
        },
        stats: {
          played: getStat('gamesPlayed'),
          wins: getStat('wins'),
          draws: getStat('ties'),
          losses: getStat('losses'),
          goalsFor: getStat('pointsFor'),
          goalsAgainst: getStat('pointsAgainst'),
          goalDiff: getStat('pointDifferential'),
          points: getStat('points'),
          deductions: getStat('deductions'),
          form: entry.stats?.find(s => s.name === 'form')?.displayValue || '',
        },
        note: entry.note || null,
      };
    });

    entries.sort((a, b) => a.rank - b.rank);

    return {
      groupName,
      entries,
    };
  });

  return {
    leagueName: data.name || 'Standings',
    season: data.season || season,
    groups,
  };
}

/**
 * League player leaders: top scorers, assists and goal contributions.
 * One request; ESPN's season year (2026 = 2026-27).
 */
export async function fetchLeagueLeaders(leagueSlug, season) {
  const slug = (leagueSlug && leagueSlug !== 'all') ? leagueSlug : 'eng.1';
  const res = await espnFetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/statistics?season=${season}`);
  if (!res.ok) throw new Error(`ESPN statistics returned ${res.status}`);
  return parseSiteLeaders(await res.json());
}

// Core API links (players, teams) don't change within a season: fetch each once.
const coreRefCache = new Map();
function fetchCoreRef(ref) {
  const url = String(ref).replace(/^http:/, 'https:');
  if (!coreRefCache.has(url)) {
    const p = espnFetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    coreRefCache.set(url, p);
    p.then((v) => { if (!v) coreRefCache.delete(url); }); // let a failed one be retried
  }
  return coreRefCache.get(url);
}

/**
 * More leader categories (shots on target, saves, cards): the top `top` in each,
 * with player and team names filled in (ESPN only links to them here).
 * Players in several lists are fetched once.
 * @returns {{ [key]: { id, name, short, jersey, team, value, rank, tied }[] }}
 */
export async function fetchLeagueExtraLeaders(leagueSlug, season, top = 5) {
  const slug = (leagueSlug && leagueSlug !== 'all') ? leagueSlug : 'eng.1';
  const res = await espnFetch(`https://sports.core.api.espn.com/v2/sports/soccer/leagues/${slug}/seasons/${season}/types/1/leaders?lang=en&region=us`);
  if (!res.ok) throw new Error(`ESPN leaders returned ${res.status}`);
  const cats = parseCoreLeaders(await res.json(), top);

  const out = {};
  await Promise.all(Object.entries(cats).map(async ([key, list]) => {
    const rows = await Promise.all(list.map(async (l) => {
      const [a, t] = await Promise.all([fetchCoreRef(l.athleteRef), l.teamRef ? fetchCoreRef(l.teamRef) : null]);
      if (!a) return null;
      return {
        id: l.athleteId,
        name: a.displayName || a.fullName || '',
        short: a.shortName || a.displayName || '',
        jersey: a.jersey || '',
        team: t ? { id: String(t.id), name: t.displayName || t.name || '', abbr: t.abbreviation || '', logo: darkCrest(t.logos?.[0]?.href || null) } : null,
        value: l.value,
      };
    }));
    out[key] = withRanks(rows.filter(Boolean));
  }));
  return out;
}

/**
 * Tactics Board Fetchers
 */

/**
 * Teams in a league's current season, for the tactics board picker.
 * ESPN's `{league}/teams` sends no CORS header (browsers block it), so this
 * reads the core API: a list of team links, then each team (colours, logo).
 */
const leagueTeamsCache = new Map();

export function fetchLeagueTeams(slug) {
  if (!slug) return Promise.resolve([]);
  if (!leagueTeamsCache.has(slug)) {
    const p = loadLeagueTeams(slug);
    leagueTeamsCache.set(slug, p);
    p.catch(() => leagueTeamsCache.delete(slug)); // let a failed load be retried
  }
  return leagueTeamsCache.get(slug);
}

async function loadLeagueTeams(slug) {
  // 1. Exact current-season team ids.
  // 2. Names, colours and logos from this year's and last year's scoreboards.
  // All three requests run at once.
  const listUrl = `https://sports.core.api.espn.com/v2/sports/soccer/leagues/${slug}/teams?limit=300`;
  const year = new Date().getFullYear();
  const [res, ...boards] = await Promise.all([
    espnFetch(listUrl),
    ...[year, year - 1].map((y) =>
      espnFetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${y}&limit=1000`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)),
  ]);
  if (!res.ok) {
    throw new Error(`ESPN API returned ${res.status}`);
  }
  const data = await res.json();
  const refs = (data.items || []).map((i) => httpsUrl(i.$ref)).filter(Boolean);
  const idOf = (ref) => ref.match(/\/teams\/(\d+)/)?.[1];

  const known = new Map();
  boards.forEach((b) => (b?.events || []).forEach((e) =>
    (e.competitions?.[0]?.competitors || []).forEach((c) => {
      if (c.team?.id && !known.has(String(c.team.id))) known.set(String(c.team.id), c.team);
    })));

  // 3. Any team the scoreboards missed: fetch it on its own.
  const missing = refs.filter((r) => !known.has(idOf(r)));
  const extra = await mapLimit(missing, 12, async (url) => {
    const r = await espnFetch(url);
    return r.ok ? r.json() : null;
  });
  extra.forEach((t) => { if (t?.id) known.set(String(t.id), t); });

  const ids = refs.length ? refs.map(idOf) : [...known.keys()];
  const teams = ids.map((id) => known.get(id)).filter((t) => t?.id).map((team) => {
    const color = team.color ? (team.color.startsWith('#') ? team.color : `#${team.color}`) : '#00ff87';
    const altColor = team.alternateColor ? (team.alternateColor.startsWith('#') ? team.alternateColor : `#${team.alternateColor}`) : null;
    return {
      id: String(team.id),
      name: team.displayName || team.name || '',
      short: team.abbreviation || team.shortDisplayName || '',
      color,
      altColor,
      logo: darkCrest(team.logo || team.logos?.[0]?.href || ''),
    };
  });

  teams.sort((a, b) => a.name.localeCompare(b.name));
  return teams;
}
