/**
 * Team page helpers: fixtures and results from ESPN's team schedule, and the
 * squad grouped by position.
 */
import { darkCrest } from './crest.js';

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
    // Shown large (80 px) at the top of the team page.
    logo: darkCrest(t.logos?.[0]?.href || t.logo || '', 192),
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
    league: event.league?.name || event.league?.shortName || event.league?.abbreviation || '',
    venue: event.competitions?.[0]?.venue?.fullName || '',
    // ESPN sets this false while a kick-off time is still to be confirmed.
    timeValid: (event.timeValid ?? event.competitions?.[0]?.timeValid) !== false,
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

const LEADER_CATS = [
  { key: 'goals', label: 'Goals', value: (s) => s.goals, unit: (n) => (n === 1 ? 'goal' : 'goals') },
  { key: 'assists', label: 'Assists', value: (s) => s.assists, unit: (n) => (n === 1 ? 'assist' : 'assists') },
  { key: 'apps', label: 'Appearances', value: (s) => s.apps, unit: (n) => (n === 1 ? 'game' : 'games') },
  { key: 'cards', label: 'Cards', value: (s) => s.yellow + s.red * 3, unit: () => '', text: (s) => [s.yellow && `${s.yellow} yellow`, s.red && `${s.red} red`].filter(Boolean).join(', ') },
];

/**
 * Season leaders from the squad's stats: [{ key, label, players: [{ id, name, jersey, value, text }] }].
 * Ties go to fewer appearances (more per game), then shirt number. Empty categories are dropped.
 */
export function seasonLeaders(squad, top = 3) {
  const list = (squad || []).filter((p) => p?.stats);
  return LEADER_CATS.map((c) => ({
    key: c.key,
    label: c.label,
    players: list
      .map((p) => ({ p, v: c.value(p.stats) }))
      .filter((x) => x.v > 0)
      .sort((a, b) => b.v - a.v || (a.p.stats.apps - b.p.stats.apps) || (Number(a.p.jersey) || 99) - (Number(b.p.jersey) || 99))
      .slice(0, top)
      .map(({ p, v }) => ({ id: p.id, name: p.name, jersey: p.jersey, born: p.born ?? null, photo: p.photo || '', value: v, text: c.text ? c.text(p.stats) : `${v} ${c.unit(v)}` })),
  })).filter((c) => c.players.length);
}

/**
 * The squad at a glance: size, average age, nationalities, injuries.
 * @returns {{ count, avgAge: string|null, nations: number, injured: number }}
 */
export function squadSummary(squad) {
  const list = squad || [];
  const ages = list.map((p) => Number(p.age)).filter((a) => a > 0);
  return {
    count: list.length,
    avgAge: ages.length ? (ages.reduce((a, b) => a + b, 0) / ages.length).toFixed(1) : null,
    nations: new Set(list.map((p) => p.nationality).filter(Boolean)).size,
    injured: list.filter((p) => p.injured).length,
  };
}

export const SQUAD_SORTS = [
  { key: 'position', label: 'Position' },
  { key: 'goals', label: 'Goals' },
  { key: 'assists', label: 'Assists' },
  { key: 'apps', label: 'Apps' },
];

/**
 * The squad in one list, most of a season number first (ties: more games,
 * then shirt number). Players on none come last, in shirt-number order.
 */
export function sortSquad(squad, by) {
  const v = (p) => Number(p?.stats?.[by]) || 0;
  const num = (p) => Number(p.jersey) || 999;
  return (squad || []).slice().sort((a, b) => v(b) - v(a) || (Number(b.stats?.apps) || 0) - (Number(a.stats?.apps) || 0) || num(a) - num(b));
}

/**
 * The team's row in its league table and the rows around it.
 * @returns {{ entry, rows: [{ ...entry, isTeam }], total } | null}
 */
export function standingSlice(entries, teamId, around = 2) {
  const list = (entries || []).slice().sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
  const i = list.findIndex((e) => String(e.team?.id) === String(teamId));
  if (i < 0) return null;
  let from = Math.max(0, i - around);
  const to = Math.min(list.length, from + around * 2 + 1);
  from = Math.max(0, to - (around * 2 + 1));
  return {
    entry: list[i],
    total: list.length,
    rows: list.slice(from, to).map((e) => ({ ...e, isTeam: String(e.team?.id) === String(teamId) })),
  };
}

/** The suffix for a table position: 1 → "st", 2 → "nd", 11 → "th", 23 → "rd". */
export function ordinal(n) {
  const v = Number(n) % 100;
  if (v >= 11 && v <= 13) return 'th';
  return { 1: 'st', 2: 'nd', 3: 'rd' }[Number(n) % 10] || 'th';
}

/** Last results summed up: { w, d, l, gf, ga }. */
export function formSummary(results) {
  return (results || []).reduce((s, m) => {
    if (m.outcome === 'W') s.w += 1;
    if (m.outcome === 'D') s.d += 1;
    if (m.outcome === 'L') s.l += 1;
    s.gf += m.gf || 0;
    s.ga += m.ga || 0;
    return s;
  }, { w: 0, d: 0, l: 0, gf: 0, ga: 0 });
}

/** "Today 20:00", "Tomorrow 15:00", "Sat 13 Dec", plus "in 2h 10m" when under a day away. */
export function kickoffText(date, now = Date.now()) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return { when: '', countdown: '' };
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(d) - startOf(new Date(now))) / 86400000);
  const when = days === 0 ? `Today ${time}` : days === 1 ? `Tomorrow ${time}`
    : `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${time}`;
  const mins = Math.round((d.getTime() - now) / 60000);
  let countdown = '';
  if (mins > 0 && mins < 60) countdown = `in ${mins} min`;
  else if (mins >= 60 && mins < 24 * 60) countdown = `in ${Math.floor(mins / 60)}h ${mins % 60}m`;
  else if (mins >= 24 * 60) {
    const n = Math.round(mins / 1440);
    countdown = `in ${n} ${n === 1 ? 'day' : 'days'}`;
  }
  return { when, countdown };
}

/**
 * Brings a team's schedule (cached for an hour) up to date with the day
 * scoreboards (polled every minute while a match is on: today's and
 * yesterday's, so a game still running after midnight counts too). The
 * team's live or next games take the fresher state, score and minute;
 * one that has ended moves to the front of the results.
 * @param schedule  teamSchedule() result
 * @param dayMatches day-list matches (mapEvent shape)
 * @param results   how many results to keep (as asked of teamSchedule)
 */
export function withDayScores(schedule, dayMatches, { results = Infinity } = {}) {
  if (!schedule) return schedule;
  const byId = new Map((dayMatches || []).map((d) => [String(d.id), d]));
  if (!byId.size) return schedule;
  const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  let changed = false;
  const fresh = [schedule.live, ...schedule.upcoming].filter(Boolean).map((m) => {
    const d = byId.get(String(m.id));
    if (!d || (d.status !== 'live' && d.status !== 'finished')) return m;
    const home = num(d.score?.home);
    const away = num(d.score?.away);
    const gf = m.home ? home : away;
    const ga = m.home ? away : home;
    changed = true;
    if (d.status === 'live') return { ...m, state: 'in', detail: d.statusDetail || m.detail, gf, ga };
    const outcome = gf == null || ga == null ? null : gf > ga ? 'W' : gf < ga ? 'L' : 'D';
    return { ...m, state: 'post', detail: d.statusDetail || 'FT', gf, ga, outcome };
  });
  if (!changed) return schedule;
  const t = (m) => new Date(m.date).getTime();
  const ended = fresh.filter((m) => m.state === 'post' && m.outcome).sort((a, b) => t(b) - t(a));
  const endedIds = new Set(ended.map((m) => m.id));
  return {
    live: fresh.find((m) => m.state === 'in') || null,
    upcoming: fresh.filter((m) => m.state === 'pre'),
    results: [...ended, ...schedule.results.filter((m) => !endedIds.has(m.id))].slice(0, results),
  };
}
