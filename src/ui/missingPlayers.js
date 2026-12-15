/**
 * Key players who aren't starting, once the line-ups are out (about an hour
 * before kick-off). ESPN's soccer feed has no injury news, so this only says
 * who isn't in the eleven, never why. The prediction itself doesn't change.
 */

/** Share of the team's matches a player must have started to count as a regular. */
const REGULAR_SHARE = 0.7;
/** Fewer matches than this and nobody can be called a regular yet. */
const MIN_MATCHES = 5;
/** The team's top scorers and assisters count too, from this many goals + assists. */
const TOP_CONTRIBUTORS = 3;
const MIN_CONTRIBUTIONS = 3;

const starts = (p) => Math.max(0, (p?.stats?.apps || 0) - (p?.stats?.subIns || 0));
const contributions = (p) => (p?.stats?.goals || 0) + (p?.stats?.assists || 0);

const count = (n, one, many) => (n > 0 ? `${n} ${n === 1 ? one : many}` : '');

/** "15 starts, 12 goals, 11 assists" */
function seasonText(p) {
  return [
    count(starts(p), 'start', 'starts'),
    count(p.stats.goals, 'goal', 'goals'),
    count(p.stats.assists, 'assist', 'assists'),
  ].filter(Boolean).join(', ');
}

/**
 * @param lineup one side of `lineups()` in matchInfo.js ({ groups, bench })
 * @param squad  `fetchTeamSquad()`: season stats in this match's competition
 * @returns {{ id, name, status: 'out'|'bench'|'unknown', text }[] | null}
 *   Players left out altogether first, then the bench; biggest contributors
 *   first. 'unknown' when ESPN hasn't listed the bench. Null when it can't be
 *   judged: no full eleven yet, or too early in the season.
 */
export function missingKeyPlayers(lineup, squad) {
  const starting = new Set((lineup?.groups || []).flatMap((g) => g.players.map((p) => p.id)));
  if (starting.size < 11) return null;
  const players = (squad || []).filter((p) => p?.stats);
  // ESPN doesn't give the team's matches here; its most-used player's starts are close.
  const matches = Math.max(0, ...players.map(starts));
  if (matches < MIN_MATCHES) return null;

  const top = new Set(
    players
      .filter((p) => contributions(p) >= MIN_CONTRIBUTIONS)
      .sort((a, b) => contributions(b) - contributions(a) || starts(b) - starts(a))
      .slice(0, TOP_CONTRIBUTORS)
      .map((p) => p.id),
  );
  const bench = new Set((lineup.bench || []).map((p) => p.id));
  const status = (p) => {
    if (!bench.size) return 'unknown';
    return bench.has(p.id) ? 'bench' : 'out';
  };

  return players
    .filter((p) => !starting.has(p.id) && (starts(p) >= matches * REGULAR_SHARE || top.has(p.id)))
    .map((p) => ({ p, status: status(p) }))
    .sort((a, b) => (a.status === 'bench') - (b.status === 'bench')
      || contributions(b.p) - contributions(a.p)
      || starts(b.p) - starts(a.p))
    .map(({ p, status: s }) => ({ id: p.id, name: p.name, status: s, text: seasonText(p) }));
}
