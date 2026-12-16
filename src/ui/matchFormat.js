import { ALL_LEAGUES } from '../constants/leagues.js';
import { DEFAULT_CHIP_IDS } from './leagueOrder.js';
import { dayLabel, toIsoDateKey, getTodayIsoKey } from './dateStrip.js';
import { baseImportance, matchImportance, TOP_MATCH_MIN } from './importance.js';

/**
 * Returns formatted status object for a match:
 * { text, isLive, title }
 */
export function statusCell(match) {
  if (!match) return { text: '', isLive: false };
  const status = match.status;
  const detail = match.statusDetail || '';

  if (status === 'live') {
    let text = detail;
    if (/half|ht/i.test(detail)) {
      text = 'HT';
    } else {
      const matchMin = detail.match(/\d+('?\+\d+)?'?/);
      if (matchMin) {
        text = matchMin[0].endsWith("'") ? matchMin[0] : `${matchMin[0]}'`;
      }
    }
    return { text: text || "LIVE", isLive: true };
  }

  if (status === 'finished') {
    if (/pen/i.test(detail)) return { text: 'Pens', isLive: false };
    if (/aet|extra/i.test(detail)) return { text: 'AET', isLive: false };
    return { text: 'FT', isLive: false };
  }

  if (status === 'postponed') {
    return { text: 'PPD', isLive: false, title: detail || 'Postponed' };
  }

  if (status === 'upcoming') {
    if (match.kickoff) {
      const d = new Date(match.kickoff);
      if (!isNaN(d.getTime())) {
        const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
        return { text: timeStr, isLive: false };
      }
    }
    return { text: 'VS', isLive: false };
  }

  return { text: detail || '–', isLive: false };
}

/**
 * Returns 'home', 'away', or null (for draw or unfinished matches).
 */
export function winnerSide(match) {
  if (!match || match.status !== 'finished') return null;
  const homeScore = Number(match.homeTeam?.score ?? match.score?.home);
  const awayScore = Number(match.awayTeam?.score ?? match.score?.away);
  if (isNaN(homeScore) || isNaN(awayScore)) return null;
  if (homeScore > awayScore) return 'home';
  if (awayScore > homeScore) return 'away';
  return null;
}

/**
 * Returns countdown string like "in 2h 15m" or "in 45m".
 * Returns null if already past or more than 24h away.
 */
export function countdown(kickoffIso, now = new Date()) {
  if (!kickoffIso) return null;
  const target = new Date(kickoffIso).getTime();
  const current = new Date(now).getTime();
  const diffMs = target - current;
  if (diffMs <= 0) return null;
  const diffHours = diffMs / (1000 * 60 * 60);
  if (diffHours > 24) return null;

  const totalMinutes = Math.floor(diffMs / (1000 * 60));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;

  if (hours === 0) {
    return `in ${mins}m`;
  }
  return `in ${hours}h ${mins}m`;
}

/**
 * Time to kick-off for the scoreboard countdown, biggest unit first, two at
 * most: [{ n: 2, unit: 'days' }, { n: 4, unit: 'hrs' }]. Empty once it's past.
 */
export function countdownParts(kickoffIso, now = new Date()) {
  const mins = Math.ceil((new Date(kickoffIso).getTime() - new Date(now).getTime()) / 60000);
  if (!(mins > 0)) return [];
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const part = (n, one, many) => ({ n, unit: n === 1 ? one : many });
  if (days) return [part(days, 'day', 'days'), part(hours, 'hr', 'hrs')];
  if (hours) return [part(hours, 'hr', 'hrs'), part(mins % 60, 'min', 'min')];
  return [part(mins, 'min', 'min')];
}

/**
 * Orders matches: live -> upcoming (soonest first) -> finished (newest first) -> postponed
 */
export function sortMatches(list = []) {
  return [...list].sort((a, b) => {
    const statusOrder = { live: 0, upcoming: 1, finished: 2, postponed: 3 };
    const orderA = statusOrder[a.status] ?? 4;
    const orderB = statusOrder[b.status] ?? 4;
    if (orderA !== orderB) return orderA - orderB;

    const timeA = a.kickoff ? new Date(a.kickoff).getTime() : 0;
    const timeB = b.kickoff ? new Date(b.kickoff).getTime() : 0;

    if (a.status === 'upcoming') {
      return timeA - timeB; // Soonest upcoming first
    }
    return timeB - timeA; // Newest finished first
  });
}

/**
 * League sorting rank:
 * 1. Default chip leagues (0..6)
 * 2. Remaining ALL_LEAGUES in order
 * 3. Unknown leagues alphabetically
 */
export function leagueOrder(slug) {
  if (!slug) return 99999;
  const chipIdx = DEFAULT_CHIP_IDS.indexOf(slug);
  if (chipIdx !== -1) return chipIdx;

  const allIdx = ALL_LEAGUES.findIndex((l) => l.id === slug);
  if (allIdx !== -1) return 100 + allIdx;

  return 10000;
}

/**
 * Groups matches by league. Groups are ranked by their biggest match
 * (baseImportance: competition + teams + followed), then by leagueOrder.
 * @param ctx.followedIds  followed team ids (boosts their league)
 */
export function groupByLeague(matches = [], ctx = {}) {
  const map = new Map();

  matches.forEach((m) => {
    const slug = m.leagueSlug || m.league || 'other';
    const name = m.league || m.leagueName || 'Other Competitions';
    const logo = m.leagueLogo || ALL_LEAGUES.find((l) => l.id === slug)?.logo || null;

    if (!map.has(slug)) {
      map.set(slug, {
        id: slug,
        name,
        logo,
        matches: [],
        importance: 0,
      });
    }
    const g = map.get(slug);
    g.matches.push(m);
    g.importance = Math.max(g.importance, baseImportance(m, ctx));
  });

  const groups = Array.from(map.values());
  groups.sort((a, b) => {
    if (a.importance !== b.importance) return b.importance - a.importance;
    const orderA = leagueOrder(a.id);
    const orderB = leagueOrder(b.id);
    if (orderA !== orderB) return orderA - orderB;
    return a.name.localeCompare(b.name);
  });

  groups.forEach((g) => {
    g.matches = sortMatches(g.matches);
  });

  return groups;
}

/**
 * Groups matches by date (for single league view): fixtures first, soonest at
 * the top (days with a live or upcoming match, today and later), then
 * results, newest first; "Date TBD" last. A team's page of matches opens on its
 * next game, not on August.
 */
export function groupByDate(matches = [], todayKey = getTodayIsoKey()) {
  const map = new Map();

  matches.forEach((m) => {
    const dateKey = m.kickoff ? toIsoDateKey(new Date(m.kickoff)) : 'unknown';
    if (!map.has(dateKey)) {
      const label = dateKey === 'unknown' ? 'Date TBD' : dayLabel(dateKey, todayKey, { includeMonth: true });
      map.set(dateKey, {
        id: dateKey,
        name: label,
        dateKey,
        matches: [],
      });
    }
    map.get(dateKey).matches.push(m);
  });

  const groups = Array.from(map.values());
  const toCome = [];
  const played = [];
  const undated = [];
  for (const g of groups) {
    g.matches = sortMatches(g.matches);
    if (g.id === 'unknown') undated.push(g);
    else if (g.id >= todayKey || g.matches.some((m) => m.status === 'live' || m.status === 'upcoming')) toCome.push(g);
    else played.push(g);
  }
  toCome.sort((a, b) => a.id.localeCompare(b.id));
  played.sort((a, b) => b.id.localeCompare(a.id));

  return [...toCome, ...played, ...undated];
}

/** Leagues with full analytics (xG, win chances); featured first. */
export const COVERED_LEAGUE_IDS = ['eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1', 'uefa.champions'];

const kickoffTime = (m) => {
  const t = m?.kickoff ? new Date(m.kickoff).getTime() : NaN;
  return Number.isNaN(t) ? Infinity : t;
};

const earliestFirst = (list) => [...list].sort((a, b) => kickoffTime(a) - kickoffTime(b));

/**
 * Picks the one match for the featured card (day view): the biggest match
 * that is live or about to start, so a marquee game isn't buried behind an
 * earlier, smaller one.
 *
 * Candidates: every live match, plus upcoming matches kicking off within
 * 24 hours in a covered league (or involving a followed team).
 * Score: matchImportance (competition + teams + followed + live state),
 * minus 1 point per hour until kick-off for upcoming games. Ties go to the
 * earliest kick-off.
 *
 * With no candidate (a finished day): the biggest finished covered/followed
 * match, then the most goals, then the latest kick-off. Then, so every day
 * leads with a match: the biggest covered/followed one further ahead, then the
 * biggest of any league (of two equals, the one to come). Null only when
 * nothing is left to show (no matches, or only ones postponed or past their
 * kick-off).
 * @param ctx.followedIds  followed team ids
 */
export function pickFeatured(matches = [], now = new Date(), ctx = {}) {
  if (!Array.isArray(matches) || matches.length === 0) return null;
  const followed = new Set([...(ctx.followedIds || [])].map(String));
  const isFollowed = (m) =>
    followed.has(String(m.homeTeamId ?? m.homeTeam?.id)) || followed.has(String(m.awayTeamId ?? m.awayTeam?.id));
  const eligible = (m) => COVERED_LEAGUE_IDS.includes(m.leagueSlug) || isFollowed(m);

  const nowMs = new Date(now).getTime();
  const hourMs = 60 * 60 * 1000;
  const score = (m) => {
    const base = matchImportance(m, ctx);
    if (m.status !== 'upcoming') return base;
    return base - Math.max(0, kickoffTime(m) - nowMs) / hourMs;
  };

  const candidates = matches.filter((m) => {
    if (m.status === 'live') return true;
    if (m.status !== 'upcoming' || !eligible(m)) return false;
    const t = kickoffTime(m);
    return t > nowMs && t - nowMs <= 24 * hourMs;
  });
  if (candidates.length) {
    return [...candidates].sort((a, b) => score(b) - score(a) || kickoffTime(a) - kickoffTime(b))[0];
  }

  const goals = (m) => (Number(m.score?.home) || 0) + (Number(m.score?.away) || 0);
  const finished = matches
    .filter((m) => m.status === 'finished')
    .sort((a, b) =>
      baseImportance(b, ctx) - baseImportance(a, ctx) || goals(b) - goals(a) || kickoffTime(b) - kickoffTime(a)
    );
  const ahead = matches
    .filter((m) => m.status === 'upcoming' && kickoffTime(m) > nowMs)
    .sort((a, b) => baseImportance(b, ctx) - baseImportance(a, ctx) || kickoffTime(a) - kickoffTime(b));
  const covered = finished.find(eligible) || ahead.find(eligible);
  if (covered) return covered;
  if (!ahead.length || !finished.length) return ahead[0] || finished[0] || null;
  return baseImportance(finished[0], ctx) > baseImportance(ahead[0], ctx) ? finished[0] : ahead[0];
}

/**
 * The day's other big games for the "Top matches" strip under the featured
 * card: highest matchImportance first, leaving out `exclude` (the featured
 * match). A match qualifies on its neutral score (>= TOP_MATCH_MIN) or
 * because the user follows one of its teams.
 */
export function topMatches(matches = [], ctx = {}, { exclude = null, limit = 3 } = {}) {
  if (!Array.isArray(matches)) return [];
  const followed = new Set([...(ctx.followedIds || [])].map(String));
  const isFollowed = (m) =>
    followed.has(String(m.homeTeamId ?? m.homeTeam?.id)) || followed.has(String(m.awayTeamId ?? m.awayTeam?.id));
  const neutralCtx = { ...ctx, followedIds: [] };
  return matches
    .filter((m) => m && m.id !== exclude?.id && m.status !== 'postponed')
    .filter((m) => isFollowed(m) || baseImportance(m, neutralCtx) >= TOP_MATCH_MIN)
    .sort((a, b) => matchImportance(b, ctx) - matchImportance(a, ctx) || kickoffTime(a) - kickoffTime(b))
    .slice(0, limit);
}

/** Matches for the /live page, split into its three sections. */
/** Joins match lists, keeping the first copy of each match id. */
export function mergeMatches(...lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    for (const m of Array.isArray(list) ? list : []) {
      const id = String(m?.id);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(m);
    }
  }
  return out;
}

/**
 * Yesterday's matches that still belong on today's view just after midnight:
 * the ones in play, and the ones that finished a moment ago (kicked off in
 * the last four hours, as on the Live page) so a match doesn't vanish at full time.
 */
export function carriedOver(yesterday = [], now = new Date()) {
  const nowMs = new Date(now).getTime();
  const hour = 60 * 60 * 1000;
  return (Array.isArray(yesterday) ? yesterday : []).filter((m) => {
    if (m.status === 'live') return true;
    if (m.status !== 'finished') return false;
    const t = kickoffTime(m);
    return t <= nowMs && nowMs - t <= 4 * hour;
  });
}

/**
 * A league season's matches (cached for minutes) with the fresher copy from
 * the day scoreboards wherever both have the match, so live scores, minutes
 * and full time stay current. Same order and ids as `season`.
 */
export function withFreshDayCopies(season = [], day = []) {
  const byId = new Map((Array.isArray(day) ? day : []).map((m) => [String(m.id), m]));
  if (!byId.size || !Array.isArray(season)) return season;
  let changed = false;
  const out = season.map((m) => {
    const d = byId.get(String(m.id));
    if (!d || d === m) return m;
    changed = true;
    return d;
  });
  return changed ? out : season;
}

/**
 * Whether a league's table may be changing: one of its matches (this season)
 * is in play, or finished a short while ago (kicked off in the last three
 * hours) while the new points reach the standings.
 */
export function leagueTableMoving(matches = [], slug, season, now = new Date()) {
  if (!slug) return false;
  const nowMs = new Date(now).getTime();
  const hour = 60 * 60 * 1000;
  return (Array.isArray(matches) ? matches : []).some((m) => {
    if (m.leagueSlug !== slug) return false;
    if (season != null && m.seasonYear != null && String(m.seasonYear) !== String(season)) return false;
    if (m.status === 'live') return true;
    if (m.status !== 'finished') return false;
    const t = kickoffTime(m);
    return t <= nowMs && nowMs - t <= 3 * hour;
  });
}

export function liveSections(matches = [], now = new Date()) {
  const nowMs = new Date(now).getTime();
  const hour = 60 * 60 * 1000;
  const list = Array.isArray(matches) ? matches : [];
  return {
    live: list.filter((m) => m.status === 'live'),
    soon: earliestFirst(
      list.filter((m) => {
        if (m.status !== 'upcoming') return false;
        const t = kickoffTime(m);
        return t > nowMs && t - nowMs <= 2 * hour;
      })
    ),
    later: earliestFirst(list.filter((m) => m.status === 'upcoming' && kickoffTime(m) - nowMs > 2 * hour)),
    finished: earliestFirst(
      list.filter((m) => {
        if (m.status !== 'finished') return false;
        const t = kickoffTime(m);
        return t <= nowMs && nowMs - t <= 4 * hour;
      })
    ).reverse(),
    next: earliestFirst(list.filter((m) => m.status === 'upcoming' && kickoffTime(m) > nowMs))[0] || null,
  };
}

/**
 * Saved matches split for the saved page: live first, then upcoming
 * (soonest first), then finished (newest first).
 */
export function savedSections(matches = []) {
  const list = Array.isArray(matches) ? matches : [];
  const t = (m) => new Date(m.kickoff).getTime() || 0;
  return {
    live: list.filter((m) => m.status === 'live'),
    upcoming: list.filter((m) => m.status === 'upcoming' || m.status === 'postponed').sort((a, b) => t(a) - t(b)),
    finished: list.filter((m) => m.status === 'finished').sort((a, b) => t(b) - t(a)),
  };
}
