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
    logo: t.logos?.[0]?.href || t.logo || null,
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
