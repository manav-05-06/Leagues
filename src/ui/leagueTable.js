/**
 * League table helpers: table zones (Champions League places, relegation…)
 * in the site's colours, and small formatting bits.
 *
 * ESPN gives each row a `note` like { description: 'Champions League', rank: 4 }
 * with its own pastel colour (sometimes malformed, e.g. '##B5E7CE'), so we
 * map zones to our own tones instead:
 *   good-1  the top zone (yellow accent)
 *   good-2  the next zone (dimmer accent)
 *   mid     any further "good" zone (grey)
 *   bad     relegation / eliminated (red)
 */
import { seasonName } from './seasons.js';

const BAD = /relegat|eliminat|drop|demot/i;

/** Zones in table order: [{ key, label, tone }] for one group (or all groups). */
export function tableZones(groups) {
  const seen = new Map();
  (groups || []).forEach((g) => (g.entries || []).forEach((e) => {
    const label = e.note?.description;
    if (!label || seen.has(label)) return;
    seen.set(label, { label, first: e.rank ?? Infinity });
  }));
  let good = 0;
  return [...seen.values()]
    .sort((a, b) => a.first - b.first)
    .map(({ label }) => {
      const bad = BAD.test(label);
      const tone = bad ? 'bad' : (++good === 1 ? 'good-1' : good === 2 ? 'good-2' : 'mid');
      return { key: label, label: sentence(label), tone };
    });
}

/** Tone for one row, given the zones from tableZones. Null when mid-table. */
export function zoneTone(entry, zones) {
  const label = entry?.note?.description;
  if (!label) return null;
  return zones.find((z) => z.key === label)?.tone || null;
}

/** "+5" / "-3" / "0". */
export function signed(value) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return String(value ?? '');
  return n > 0 ? `+${n}` : String(n);
}

/** 2026 -> "2026–27". */
/** "2026–27"; for a calendar-year competition (slug given, e.g. MLS) "2026". */
export function seasonLabel(season, slug) {
  return seasonName(season, slug);
}

/** Most games played by any team: a stand-in for "matchday". */
export function gamesPlayed(groups) {
  let max = 0;
  (groups || []).forEach((g) => (g.entries || []).forEach((e) => {
    max = Math.max(max, parseInt(e.stats?.played, 10) || 0);
  }));
  return max;
}

function sentence(s) {
  const t = String(s).trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

const statNum = (e, key) => {
  const n = parseInt(e?.stats?.[key], 10);
  return Number.isFinite(n) ? n : null;
};

/**
 * Headline facts for a single table, for the side panel on wide screens:
 * [{ key, label, team, value, detail }]. Ties go to the higher-placed team.
 */
export function seasonGlance(entries) {
  const list = (entries || []).filter((e) => e?.team?.name && statNum(e, 'played'));
  if (list.length < 2) return [];
  const byRank = [...list].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
  const best = (key, dir) => byRank.reduce((top, e) => {
    const v = statNum(e, key);
    if (v == null) return top;
    if (!top || (dir > 0 ? v > statNum(top, key) : v < statNum(top, key))) return e;
    return top;
  }, null);
  const out = [];
  const [first, second] = byRank;
  const gap = (statNum(first, 'points') ?? 0) - (statNum(second, 'points') ?? 0);
  out.push({
    key: 'leader', label: 'Top of the table', team: first.team, value: `${statNum(first, 'points')} pts`,
    detail: gap > 0 ? `${gap} pt${gap === 1 ? '' : 's'} clear of ${second.team.shortName || second.team.name}` : `Level with ${second.team.shortName || second.team.name}`,
  });
  const attack = best('goalsFor', 1);
  if (attack) out.push({ key: 'attack', label: 'Best attack', team: attack.team, value: `${statNum(attack, 'goalsFor')} scored`, detail: `in ${statNum(attack, 'played')} games` });
  const defence = best('goalsAgainst', -1);
  if (defence) out.push({ key: 'defence', label: 'Best defence', team: defence.team, value: `${statNum(defence, 'goalsAgainst')} conceded`, detail: `in ${statNum(defence, 'played')} games` });
  const wins = best('wins', 1);
  if (wins) out.push({ key: 'wins', label: 'Most wins', team: wins.team, value: `${statNum(wins, 'wins')} wins`, detail: `${statNum(wins, 'draws') ?? 0} drawn, ${statNum(wins, 'losses') ?? 0} lost` });
  const draws = best('draws', 1);
  if (draws && statNum(draws, 'draws') > 0) out.push({ key: 'draws', label: 'Most draws', team: draws.team, value: `${statNum(draws, 'draws')} draws`, detail: '' });
  return out;
}

/* ---------- Live table ("as it stands") ---------- */

const HOUR_MS = 60 * 60 * 1000;
const int = (v) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : 0;
};
const sameId = (a, b) => a != null && b != null && String(a) === String(b);

/** This league's (and season's) matches that can move the table: in play, or finished in the last 3 hours. */
function tableMatches(matches, slug, season, nowMs) {
  return (Array.isArray(matches) ? matches : []).filter((m) => {
    if (!m || (slug != null && m.leagueSlug !== slug)) return false;
    if (season != null && m.seasonYear != null && String(m.seasonYear) !== String(season)) return false;
    if (m.status === 'live') return true;
    if (m.status !== 'finished') return false;
    const t = new Date(m.kickoff).getTime();
    return Number.isFinite(t) && t <= nowMs && nowMs - t <= 3 * HOUR_MS;
  });
}

function officialPlayed(groups, teamId) {
  for (const g of groups || []) {
    const e = (g.entries || []).find((x) => sameId(x.team?.id ?? x.id, teamId));
    if (e) return int(e.stats?.played);
  }
  return null;
}

/**
 * Games-played counts from the official table at the moment each match was
 * first seen in play: { [matchId]: { [teamId]: played } }. Returns a new
 * object only when a match was added (to keep, e.g., in sessionStorage).
 * Later, a finished match whose teams still show those counts has not reached
 * the official table yet, so the live table keeps counting it.
 */
export function recordLiveBaseline(baseline, groups, matches, { slug, season, now = new Date() } = {}) {
  const base = baseline || {};
  let next = base;
  for (const m of tableMatches(matches, slug, season, new Date(now).getTime())) {
    if (m.status !== 'live' || next[m.id]) continue;
    const h = officialPlayed(groups, m.homeTeamId);
    const a = officialPlayed(groups, m.awayTeamId);
    if (h == null && a == null) continue;
    if (next === base) next = { ...base };
    next[m.id] = { [m.homeTeamId]: h, [m.awayTeamId]: a };
  }
  return next;
}

/**
 * Drops baseline entries for matches no longer live or just finished, in any
 * league (one baseline is shared by every table).
 */
export function pruneLiveBaseline(baseline, matches, { now = new Date() } = {}) {
  if (!baseline) return {};
  const keep = new Set(tableMatches(matches, null, null, new Date(now).getTime()).map((m) => String(m.id)));
  const ids = Object.keys(baseline);
  if (ids.every((id) => keep.has(id))) return baseline;
  return Object.fromEntries(ids.filter((id) => keep.has(id)).map((id) => [id, baseline[id]]));
}

/**
 * Leagues that separate teams level on points by the games between them
 * (head-to-head points, then head-to-head goal difference) before overall goal
 * difference, once those teams have played each other home and away. Until
 * then they go by goal difference like everyone else.
 */
export const HEAD_TO_HEAD_LEAGUES = new Set(['esp.1', 'ita.1', 'por.1']);
export const usesHeadToHead = (slug) => HEAD_TO_HEAD_LEAGUES.has(slug);

const rowTeam = (e) => String(e.team?.id ?? e.id);

/**
 * Games between teams of this league and season, as { home, away, hs, as }:
 * the season's finished results plus the matches being counted live (their
 * current score wins over an older copy of the same match).
 */
function meetingsOf(results, playing, slug, season) {
  const byId = new Map();
  for (const m of Array.isArray(results) ? results : []) {
    if (!m || m.status !== 'finished' || !m.score) continue;
    if (slug != null && m.leagueSlug != null && m.leagueSlug !== slug) continue;
    if (season != null && m.seasonYear != null && String(m.seasonYear) !== String(season)) continue;
    byId.set(String(m.id), m);
  }
  for (const m of playing) byId.set(String(m.id), m);
  return [...byId.values()].map((m) => ({
    home: String(m.homeTeamId), away: String(m.awayTeamId), hs: int(m.score?.home), as: int(m.score?.away),
  }));
}

/**
 * Re-orders each run of rows level on points by head-to-head, where every
 * pair in the run has met at least twice. `rows` is already sorted by points
 * and then by `fallback`, which still settles anything head-to-head leaves level.
 */
function applyHeadToHead(rows, meetings, fallback) {
  for (let i = 0; i < rows.length;) {
    let j = i + 1;
    while (j < rows.length && int(rows[j].stats.points) === int(rows[i].stats.points)) j += 1;
    if (j - i > 1) {
      const run = rows.slice(i, j);
      const ids = new Set(run.map(rowTeam));
      const between = meetings.filter((m) => ids.has(m.home) && ids.has(m.away) && m.home !== m.away);
      const met = new Map();
      for (const m of between) {
        const pair = [m.home, m.away].sort().join('|');
        met.set(pair, (met.get(pair) || 0) + 1);
      }
      const list = [...ids];
      const allMetTwice = list.every((a, x) => list.slice(x + 1).every((b) => (met.get([a, b].sort().join('|')) || 0) >= 2));
      if (allMetTwice) {
        const mini = new Map(list.map((id) => [id, { pts: 0, gd: 0 }]));
        for (const m of between) {
          const h = mini.get(m.home);
          const a = mini.get(m.away);
          h.gd += m.hs - m.as;
          a.gd += m.as - m.hs;
          if (m.hs > m.as) h.pts += 3;
          else if (m.hs < m.as) a.pts += 3;
          else { h.pts += 1; a.pts += 1; }
        }
        run.sort((x, y) => {
          const mx = mini.get(rowTeam(x));
          const my = mini.get(rowTeam(y));
          return my.pts - mx.pts || my.gd - mx.gd || fallback(x, y);
        });
        rows.splice(i, run.length, ...run);
      }
    }
    i = j;
  }
  return rows;
}

/**
 * The table as it stands: the official standings plus the score of every
 * match of this league in play (and of any that has just finished but is not
 * in the official table yet), re-sorted by points, goal difference, goals
 * scored, then the official order (head-to-head first in the leagues that
 * use it, given the season's `results`). Zone notes stay with the positions.
 *
 * Changed rows get `prevRank` (the official position) and
 * `live: { matchId, status, minute, gf, ga, home, opponent }`.
 * @returns {{ groups, live: boolean }} the same groups when nothing changes
 */
export function liveStandings(groups, matches, { slug, season, baseline = {}, results = null, now = new Date() } = {}) {
  const list = groups || [];
  const nowMs = new Date(now).getTime();
  const counted = (m) => {
    if (m.status === 'live') return true;
    // Finished: only while the official table hasn't counted it yet.
    const b = baseline[m.id];
    if (!b) return false;
    return [m.homeTeamId, m.awayTeamId].every((id) => {
      const before = b[id];
      const official = officialPlayed(list, id);
      return before == null || official == null || official <= before;
    });
  };
  const playing = tableMatches(matches, slug, season, nowMs).filter(counted);
  if (!playing.length) return { groups: list, live: false };

  // teamId -> what the match adds for that team.
  const add = new Map();
  for (const m of playing) {
    const hs = int(m.score?.home);
    const as = int(m.score?.away);
    const base = { matchId: String(m.id), status: m.status, minute: m.statusDetail || '' };
    add.set(String(m.homeTeamId), { ...base, gf: hs, ga: as, home: true, opponent: m.awayTeam || {} });
    add.set(String(m.awayTeamId), { ...base, gf: as, ga: hs, home: false, opponent: m.homeTeam || {} });
  }

  let any = false;
  const out = list.map((g) => {
    const entries = g.entries || [];
    if (!entries.some((e) => add.has(String(e.team?.id ?? e.id)))) return g;
    any = true;
    // Zone notes belong to the position, not the team.
    const noteAt = new Map(entries.map((e) => [e.rank, e.note]));
    const rows = entries.map((e) => {
      const a = add.get(String(e.team?.id ?? e.id));
      if (!a) return { ...e, prevRank: e.rank };
      const win = a.gf > a.ga;
      const draw = a.gf === a.ga;
      const gf = int(e.stats.goalsFor) + a.gf;
      const ga = int(e.stats.goalsAgainst) + a.ga;
      return {
        ...e,
        prevRank: e.rank,
        live: a,
        stats: {
          ...e.stats,
          played: String(int(e.stats.played) + 1),
          wins: String(int(e.stats.wins) + (win ? 1 : 0)),
          draws: String(int(e.stats.draws) + (draw ? 1 : 0)),
          losses: String(int(e.stats.losses) + (!win && !draw ? 1 : 0)),
          goalsFor: String(gf),
          goalsAgainst: String(ga),
          goalDiff: String(gf - ga),
          points: String(int(e.stats.points) + (win ? 3 : draw ? 1 : 0)),
        },
      };
    });
    const overall = (x, y) =>
      int(y.stats.goalDiff) - int(x.stats.goalDiff)
      || int(y.stats.goalsFor) - int(x.stats.goalsFor)
      || x.prevRank - y.prevRank;
    rows.sort((x, y) => int(y.stats.points) - int(x.stats.points) || overall(x, y));
    if (results && usesHeadToHead(slug)) applyHeadToHead(rows, meetingsOf(results, playing, slug, season), overall);
    const ranks = [...entries.map((e) => e.rank)].sort((x, y) => x - y);
    rows.forEach((r, i) => {
      r.rank = ranks[i];
      r.note = noteAt.get(r.rank) ?? null;
    });
    return { ...g, entries: rows };
  });
  return any ? { groups: out, live: true } : { groups: list, live: false };
}

/**
 * For a match list: how the live scores move each playing team in its
 * league table, against the official positions.
 * @returns Map teamId -> { rank, prevRank } for teams in matches being played
 *   (and only those that moved)
 */
export function liveMovements(groups, matches, { slug, season, results = null, now = new Date() } = {}) {
  const out = new Map();
  if (!groups?.length) return out;
  const { groups: live, live: any } = liveStandings(groups, matches, { slug, season, results, now });
  if (!any) return out;
  for (const g of live) {
    for (const e of g.entries || []) {
      if (e.live?.status === 'live' && e.prevRank != null && e.prevRank !== e.rank) {
        out.set(String(e.team?.id ?? e.id), { rank: e.rank, prevRank: e.prevRank });
      }
    }
  }
  return out;
}

const teamSide = (m, id) => (String(m.homeTeam?.id) === id ? 'home' : String(m.awayTeam?.id) === id ? 'away' : null);
const shortOf = (t) => t?.abbr || t?.shortName || t?.name || '';

/**
 * Each team's last results and next game, from a season's matches:
 * Map teamId → { form: [{ outcome, gf, ga, home, opponent, matchId, kickoff }] (last `last`, oldest first),
 *                next: { opponent, home, matchId, kickoff } | null }.
 */
export function teamRuns(matches, { last = 5, now = Date.now() } = {}) {
  const runs = new Map();
  const get = (id) => {
    if (!runs.has(id)) runs.set(id, { form: [], next: null });
    return runs.get(id);
  };
  const sorted = (matches || []).filter((m) => m?.kickoff).slice()
    .sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff));
  for (const m of sorted) {
    for (const side of ['home', 'away']) {
      const team = m[`${side}Team`];
      if (team?.id == null) continue;
      const opp = m[side === 'home' ? 'awayTeam' : 'homeTeam'];
      const opponent = { id: opp?.id, name: opp?.name || '', short: shortOf(opp), logo: opp?.logo || null };
      const run = get(String(team.id));
      if (m.status === 'finished' && m.score) {
        const gf = Number(m.score[side]);
        const ga = Number(m.score[side === 'home' ? 'away' : 'home']);
        if (!Number.isFinite(gf) || !Number.isFinite(ga)) continue;
        run.form.push({ outcome: gf > ga ? 'W' : gf < ga ? 'L' : 'D', gf, ga, home: side === 'home', opponent, matchId: m.id, kickoff: m.kickoff });
      } else if (m.status === 'upcoming' && !run.next && new Date(m.kickoff).getTime() >= now - 3 * 3600 * 1000) {
        run.next = { opponent, home: side === 'home', matchId: m.id, kickoff: m.kickoff };
      }
    }
  }
  for (const run of runs.values()) run.form = run.form.slice(-last);
  return runs;
}

/**
 * The table from home games only, or away games only, built from the
 * season's finished matches for the teams in `entries`. Ranked by points,
 * goal difference, goals scored, then name.
 * @returns {{ entries, complete }} complete: every team's home + away games
 *   add up to the games the official table counts (false: ESPN's match list is short).
 */
export function venueTable(entries, matches, venue) {
  const ids = new Set((entries || []).map((e) => String(e.team?.id)));
  const rows = new Map((entries || []).map((e) => [String(e.team?.id), { e, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 }]));
  const total = new Map([...ids].map((id) => [id, 0]));
  for (const m of matches || []) {
    if (m?.status !== 'finished' || !m.score) continue;
    const h = Number(m.score.home);
    const a = Number(m.score.away);
    if (!Number.isFinite(h) || !Number.isFinite(a)) continue;
    for (const id of [String(m.homeTeam?.id), String(m.awayTeam?.id)]) {
      if (!ids.has(id)) continue;
      total.set(id, total.get(id) + 1);
      const side = teamSide(m, id);
      if (side !== venue) continue;
      const r = rows.get(id);
      const gf = side === 'home' ? h : a;
      const ga = side === 'home' ? a : h;
      r.p += 1; r.gf += gf; r.ga += ga;
      if (gf > ga) r.w += 1; else if (gf < ga) r.l += 1; else r.d += 1;
    }
  }
  const list = [...rows.values()].map((r) => ({ ...r, pts: r.w * 3 + r.d, gd: r.gf - r.ga }));
  list.sort((x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf || String(x.e.team?.name).localeCompare(String(y.e.team?.name)));
  const complete = (entries || []).every((e) => Number(e.stats?.played) === total.get(String(e.team?.id)));
  return {
    complete,
    entries: list.map((r, i) => ({
      ...r.e,
      rank: i + 1,
      prevRank: undefined,
      live: undefined,
      note: null,
      stats: {
        ...r.e.stats,
        played: String(r.p), wins: String(r.w), draws: String(r.d), losses: String(r.l),
        goalsFor: String(r.gf), goalsAgainst: String(r.ga), goalDiff: String(r.gd), points: String(r.pts),
      },
    })),
  };
}
