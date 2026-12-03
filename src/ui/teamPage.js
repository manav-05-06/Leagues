/**
 * Team page helpers: fixtures and results from ESPN's team schedule, and the
 * squad grouped by position.
 */

function competitorsOf(event) {
  return event?.competitions?.[0]?.competitors || [];
}

function scoreOf(c) {
  const v = c?.score?.displayValue ?? c?.score?.value ?? c?.score;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function teamOf(c) {
  const t = c?.team || {};
  return {
    id: t.id != null ? String(t.id) : '',
    name: t.displayName || t.name || 'TBC',
    short: t.abbreviation || t.shortDisplayName || '',
    logo: t.logos?.[0]?.href || t.logo || '',
  };
}

/** One schedule event from the team's side. Null if the team isn't in it. */
export function teamMatch(event, teamId) {
  const id = String(teamId);
  const comps = competitorsOf(event);
  const us = comps.find((c) => String(c.id) === id || String(c.team?.id) === id);
  const them = comps.find((c) => c !== us);
  if (!us || !them) return null;
  const status = event.competitions?.[0]?.status?.type || {};
  const state = status.state || 'pre';
  const finished = Boolean(status.completed) || state === 'post';
  const gf = scoreOf(us);
  const ga = scoreOf(them);
  let outcome = null;
  if (finished && gf != null && ga != null) {
    // Shoot-outs: ESPN marks the winner even when the score is level.
    if (us.winner === true || (gf > ga && them.winner !== true)) outcome = 'W';
    else if (them.winner === true || ga > gf) outcome = 'L';
    else outcome = 'D';
  }
  const home = us.homeAway === 'home';
  const usTeam = teamOf(us);
  const themTeam = teamOf(them);
  return {
    id: String(event.id),
    date: event.date || event.competitions?.[0]?.date || null,
    competition: event.league?.abbreviation || event.league?.shortName || event.league?.name || '',
    state: finished ? 'post' : state,
    postponed: !finished && state === 'post',
    detail: status.shortDetail || '',
    home,
    opponent: themTeam,
    gf,
    ga,
    outcome,
    homeTeam: home ? usTeam : themTeam,
    awayTeam: home ? themTeam : usTeam,
  };
}

/**
 * Fixtures and results, de-duplicated (ESPN's two schedule calls overlap).
 * @returns {{ live: object|null, upcoming: object[], results: object[] }}
 */
export function teamSchedule(events, teamId, { upcoming = 4, results = 5 } = {}) {
  const seen = new Set();
  const all = [];
  (events || []).forEach((e) => {
    if (!e?.id || seen.has(String(e.id))) return;
    seen.add(String(e.id));
    const m = teamMatch(e, teamId);
    if (m && m.date) all.push(m);
  });
  const t = (m) => new Date(m.date).getTime();
  const live = all.find((m) => m.state === 'in') || null;
  const next = all.filter((m) => m.state === 'pre').sort((a, b) => t(a) - t(b)).slice(0, upcoming);
  const done = all.filter((m) => m.state === 'post' && m.outcome).sort((a, b) => t(b) - t(a)).slice(0, results);
  return { live, upcoming: next, results: done };
}

export const POSITIONS = [
  { key: 'G', label: 'Goalkeepers' },
  { key: 'D', label: 'Defenders' },
  { key: 'M', label: 'Midfielders' },
  { key: 'F', label: 'Forwards' },
];

/** Squad by position, each group sorted by shirt number (no number last). */
export function squadByPosition(squad) {
  const groups = Object.fromEntries(POSITIONS.map((p) => [p.key, []]));
  (squad || []).forEach((p) => (groups[p.pos] || groups.M).push(p));
  const num = (p) => (p.jersey === '' || p.jersey == null ? Infinity : Number(p.jersey));
  return POSITIONS
    .map((p) => ({ ...p, players: groups[p.key].sort((a, b) => num(a) - num(b) || a.name.localeCompare(b.name)) }))
    .filter((g) => g.players.length);
}
