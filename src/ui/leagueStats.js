/**
 * League player leaders (top scorers, assists and more) from ESPN.
 *
 * Two sources:
 * - site API `{league}/statistics`: top 50 scorers and top 50 assisters, with
 *   name, team and appearances inline. Each player carries goals AND assists,
 *   so goal contributions can be worked out from the two lists.
 * - core API `.../leaders`: more categories (shots on target, saves, cards),
 *   but players and teams are links that need fetching (see api.js).
 */
import { darkCrest } from './crest.js';

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const statOf = (athlete, name) => num(athlete?.statistics?.find((s) => s.name === name)?.value);

function teamOf(t) {
  if (!t?.id) return null;
  return {
    id: String(t.id),
    name: t.displayName || t.name || '',
    abbr: t.abbreviation || '',
    logo: darkCrest(t.logos?.[0]?.href || t.logo || null),
  };
}

function playerRow(leader) {
  const a = leader?.athlete;
  if (!a?.id) return null;
  return {
    id: String(a.id),
    name: a.displayName || a.fullName || '',
    short: a.shortName || a.displayName || '',
    jersey: a.jersey || '',
    team: teamOf(a.team),
    apps: statOf(a, 'appearances'),
    goals: statOf(a, 'totalGoals'),
    assists: statOf(a, 'goalAssists'),
  };
}

/**
 * Adds `rank` (players level on value share it: 1, 2, 2, 4) and `tied`.
 * Rows must already be sorted, best first.
 */
export function withRanks(rows, valueOf = (r) => r.value) {
  return rows.map((r, i) => {
    const v = valueOf(r);
    let first = i;
    while (first > 0 && valueOf(rows[first - 1]) === v) first -= 1;
    const tied = (i > 0 && valueOf(rows[i - 1]) === v) || (i < rows.length - 1 && valueOf(rows[i + 1]) === v);
    return { ...r, rank: first + 1, tied };
  });
}

/** Best first; level values go to the player with fewer appearances (better rate), then by name. */
const byValue = (a, b) => b.value - a.value || (a.apps || 0) - (b.apps || 0) || a.name.localeCompare(b.name);

/**
 * Parses the site API statistics response.
 * @returns {{ season: string, goals: Row[], assists: Row[], contributions: Row[] }}
 *   Row: { id, name, short, jersey, team, apps, goals, assists, value, rank, tied }
 */
export function parseSiteLeaders(json) {
  const cat = (name) => (json?.stats || []).find((c) => c.name === name)?.leaders || [];
  const list = (name, key) => cat(name)
    .map(playerRow)
    .filter(Boolean)
    .map((r) => ({ ...r, value: r[key] }))
    .filter((r) => r.value > 0)
    .sort(byValue);

  const goals = list('goalsLeaders', 'goals');
  const assists = list('assistsLeaders', 'assists');

  // Everyone in either list, counted once: goals + assists.
  const all = new Map();
  [...goals, ...assists].forEach((r) => { if (!all.has(r.id)) all.set(r.id, r); });
  const contributions = [...all.values()]
    .map((r) => ({ ...r, value: r.goals + r.assists }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value || b.goals - a.goals || (a.apps || 0) - (b.apps || 0) || a.name.localeCompare(b.name));

  return {
    season: json?.season?.displayName || '',
    goals: withRanks(goals),
    assists: withRanks(assists),
    contributions: withRanks(contributions),
  };
}

/** Extra categories from the core API, in display order. */
export const CORE_CATEGORIES = [
  { key: 'shotsOnTarget', label: 'Shots on target', unit: 'on target' },
  { key: 'saves', label: 'Saves', unit: 'saves' },
  { key: 'yellowCards', label: 'Yellow cards', unit: 'yellow' },
  { key: 'redCards', label: 'Red cards', unit: 'red' },
];

const idFrom = (ref, kind) => {
  const m = String(ref || '').match(new RegExp(`/${kind}/(\\d+)`));
  return m ? m[1] : null;
};

/**
 * Parses the core API leaders response into the categories above.
 * Players and teams come back as ids (the caller fetches names).
 * @returns {{ [key]: { athleteId, teamId, athleteRef, teamRef, value }[] }}
 */
export function parseCoreLeaders(json, top = 5) {
  const out = {};
  CORE_CATEGORIES.forEach(({ key }) => {
    const cat = (json?.categories || []).find((c) => c.name === key);
    out[key] = (cat?.leaders || [])
      .map((l) => ({
        athleteId: idFrom(l.athlete?.$ref, 'athletes'),
        teamId: idFrom(l.team?.$ref, 'teams'),
        athleteRef: l.athlete?.$ref || null,
        teamRef: l.team?.$ref || null,
        value: num(l.value),
      }))
      .filter((l) => l.athleteId && l.value > 0)
      .slice(0, top);
  });
  return out;
}

/** "0.86" goals a game, or '' when there are no appearances to divide by. */
export function perGame(value, apps) {
  if (!apps) return '';
  return (value / apps).toFixed(2);
}

/* ---------- Team stats ---------- */

const int = (v) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : 0;
};

const POINTS = { W: 3, D: 1, L: 0 };

/**
 * Team leaders for a league season.
 * @param entries standings entries (all groups): { team: { id, name, shortName, logo }, stats: { played, goalsFor, goalsAgainst, form } }
 * @param matches the season's matches (mapEvent shape); finished ones give clean sheets and form
 * @param top     teams per list
 * @returns {{ attack, defence, cleanSheets, form }} each a ranked list of
 *   { id, name, logo, value, detail, results? } (results: newest last, 'W' | 'D' | 'L')
 */
export function teamLeaders(entries, matches, top = 5) {
  const teams = (entries || []).filter((e) => e?.team?.id && int(e.stats?.played) > 0);
  const base = (e) => ({ id: String(e.team.id), name: e.team.name, logo: e.team.logo || null });
  const perGameText = (n, played) => `${(n / played).toFixed(2)} a game`;

  const attack = teams
    .map((e) => ({ ...base(e), value: int(e.stats.goalsFor), played: int(e.stats.played) }))
    .sort((a, b) => b.value - a.value || a.played - b.played || a.name.localeCompare(b.name))
    .slice(0, top)
    .map((r) => ({ ...r, detail: perGameText(r.value, r.played) }));

  const defence = teams
    .map((e) => ({ ...base(e), value: int(e.stats.goalsAgainst), played: int(e.stats.played) }))
    .sort((a, b) => a.value - b.value || b.played - a.played || a.name.localeCompare(b.name))
    .slice(0, top)
    .map((r) => ({ ...r, detail: `conceded · ${perGameText(r.value, r.played)}` }));

  // Results per team from finished matches, oldest first.
  const ids = new Set(teams.map((e) => String(e.team.id)));
  const log = new Map();
  (matches || [])
    .filter((m) => m?.status === 'finished' && m.score && m.kickoff)
    .sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff))
    .forEach((m) => {
      const h = int(m.score.home);
      const a = int(m.score.away);
      [[m.homeTeamId, h, a], [m.awayTeamId, a, h]].forEach(([id, gf, ga]) => {
        const key = String(id ?? '');
        if (!ids.has(key)) return;
        if (!log.has(key)) log.set(key, []);
        log.get(key).push({ gf, ga, r: gf > ga ? 'W' : gf < ga ? 'L' : 'D' });
      });
    });

  const cleanSheets = log.size
    ? teams
      .map((e) => {
        const games = log.get(String(e.team.id)) || [];
        return { ...base(e), value: games.filter((g) => g.ga === 0).length, played: games.length };
      })
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value || a.played - b.played || a.name.localeCompare(b.name))
      .slice(0, top)
      .map((r) => ({ ...r, detail: `in ${r.played} ${r.played === 1 ? 'game' : 'games'}` }))
    : [];

  // Form: points from the last five. From the matches when we have them, else the table's form string.
  const lastFive = (e) => {
    const games = log.get(String(e.team.id));
    if (games?.length) return games.slice(-5).map((g) => g.r);
    // ESPN's standings form is newest first.
    return String(e.stats?.form || '').toUpperCase().replace(/[^WDL]/g, '').slice(0, 5).split('').reverse();
  };
  const form = teams
    .map((e) => {
      const results = lastFive(e);
      return { ...base(e), results, value: results.reduce((n, r) => n + POINTS[r], 0) };
    })
    .filter((r) => r.results.length)
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
    .slice(0, top)
    .map((r) => ({ ...r, detail: `pts from last ${r.results.length}` }));

  return {
    attack: withRanks(attack),
    defence: withRanks(defence),
    cleanSheets: withRanks(cleanSheets),
    form: withRanks(form),
  };
}
