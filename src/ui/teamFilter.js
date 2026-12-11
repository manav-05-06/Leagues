// The matches page's team filter: which teams are in a list of matches, and
// which matches a chosen team or a typed search keeps. Pure, for tests.

/** Lower case without accents, so "atletico" finds "Atlético". */
export function foldText(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

const teamKey = (team) => String(team?.id ?? team?.name ?? '');

/**
 * Every team playing in `matches`, once each, sorted by name.
 * @returns {{ id: string, name: string, logo: string|null }[]}
 */
export function teamsInMatches(matches = []) {
  const byKey = new Map();
  for (const m of matches || []) {
    for (const team of [m?.homeTeam, m?.awayTeam]) {
      const key = teamKey(team);
      if (!key || !team?.name || byKey.has(key)) continue;
      byKey.set(key, { id: key, name: team.name, logo: team.logo || team.logoUrl || null });
    }
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function teamMatchesQuery(team, query) {
  if (!team) return false;
  return [team.name, team.shortName, team.abbr].some((t) => t && foldText(t).includes(query));
}

/**
 * The matches a team filter keeps.
 * @param teamId a team picked from the list (either side of the match), or null
 * @param query typed text, matched against either team's name, short name or code
 */
export function filterByTeam(matches = [], { teamId = null, query = '' } = {}) {
  const id = teamId == null || teamId === '' ? null : String(teamId);
  const q = foldText(query);
  if (!id && !q) return matches;
  return (matches || []).filter((m) => {
    if (id && teamKey(m?.homeTeam) !== id && teamKey(m?.awayTeam) !== id) return false;
    if (q && !teamMatchesQuery(m?.homeTeam, q) && !teamMatchesQuery(m?.awayTeam, q)) return false;
    return true;
  });
}
