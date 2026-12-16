/**
 * "My teams" on the home page: what each followed team is doing now.
 * Today's matches (polled every minute while live) win over the team's schedule
 * (fetched less often), so live scores stay fresh.
 */

const sameId = (a, b) => a != null && b != null && String(a) === String(b);

const side = (t) => ({
  id: t?.id != null ? String(t.id) : '',
  name: t?.name || 'TBC',
  short: t?.abbr || t?.short || t?.shortName || t?.name || '',
  logo: t?.logo || t?.logoUrl || '',
});

/** A today's-list match (mapEvent shape) as a card game. */
function fromDay(m) {
  return {
    id: String(m.id),
    state: m.status,
    kickoff: m.kickoff,
    detail: m.statusDetail || '',
    home: side(m.homeTeam),
    away: side(m.awayTeam),
    score: m.score ? { home: m.score.home, away: m.score.away } : null,
  };
}

/** A schedule match (teamMatch shape) as a card game. */
function fromSchedule(m) {
  const live = m.state === 'in';
  return {
    id: m.id,
    state: live ? 'live' : m.state === 'post' ? 'finished' : 'upcoming',
    kickoff: m.date,
    detail: m.detail || '',
    home: side(m.homeTeam),
    away: side(m.awayTeam),
    score: m.gf != null && m.ga != null ? { home: String(m.home ? m.gf : m.ga), away: String(m.home ? m.ga : m.gf) } : null,
  };
}

/**
 * @param teamId   followed team's id
 * @param schedule teamSchedule() result: { live, upcoming, results } (teamMatch objects)
 * @param today    today's matches (mapEvent shape)
 * @returns {{ now: Game | null, next: teamMatch | null, last: teamMatch | null }}
 *   now: the team's game today (or its live game), as
 *   { id, state: 'live'|'upcoming'|'finished', kickoff, detail, home, away, score };
 *   next and last leave out the game shown as now.
 */
export function myTeamStatus(teamId, schedule, today) {
  const todays = (today || []).filter((m) => sameId(m.homeTeamId, teamId) || sameId(m.awayTeamId, teamId));
  const t = (m) => new Date(m.kickoff).getTime();
  // Live first, then the next one still to come, then the latest finished.
  const pick = todays.find((m) => m.status === 'live')
    || todays.filter((m) => m.status === 'upcoming').sort((a, b) => t(a) - t(b))[0]
    || todays.filter((m) => m.status === 'finished').sort((a, b) => t(b) - t(a))[0]
    || null;
  let now = pick ? fromDay(pick) : null;
  // The schedule's live game when today's list doesn't have it (a competition we don't list).
  if (!now && schedule?.live) now = fromSchedule(schedule.live);

  const notNow = (m) => !now || m.id !== now.id;
  const next = (schedule?.upcoming || []).find((m) => !m.postponed && notNow(m)) || null;
  const last = (schedule?.results || []).find(notNow) || null;
  return { now, next, last };
}

/** "W 2–1 v Spurs" / "L 0–1 at Chelsea" for a finished teamMatch. */
export function resultText(m) {
  if (!m || m.gf == null || m.ga == null) return '';
  const opp = m.opponent?.name || '';
  return `${m.outcome || ''} ${m.gf}–${m.ga} ${m.home ? 'v' : 'at'} ${opp}`.trim();
}
