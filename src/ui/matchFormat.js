import { ALL_LEAGUES } from '../constants/leagues.js';
import { DEFAULT_CHIP_IDS } from './leagueOrder.js';
import { dayLabel, toIsoDateKey, getTodayIsoKey } from './dateStrip.js';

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
 * Groups matches by league, sorted by leagueOrder.
 */
export function groupByLeague(matches = []) {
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
      });
    }
    map.get(slug).matches.push(m);
  });

  const groups = Array.from(map.values());
  groups.sort((a, b) => {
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
 * Groups matches by date (for single league view).
 */
export function groupByDate(matches = []) {
  const map = new Map();
  const todayKey = getTodayIsoKey();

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
  groups.sort((a, b) => a.id.localeCompare(b.id));

  groups.forEach((g) => {
    g.matches = sortMatches(g.matches);
  });

  return groups;
}

/** Leagues with full analytics (xG, win chances); featured first. */
export const COVERED_LEAGUE_IDS = ['eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1', 'uefa.champions'];

const kickoffTime = (m) => {
  const t = m?.kickoff ? new Date(m.kickoff).getTime() : NaN;
  return Number.isNaN(t) ? Infinity : t;
};

const earliestFirst = (list) => [...list].sort((a, b) => kickoffTime(a) - kickoffTime(b));

/**
 * Picks the one match for the featured card (day view):
 * 1. a live match in a covered league (earliest kick-off first)
 * 2. otherwise any live match
 * 3. otherwise the soonest upcoming covered-league match kicking off within 24 hours
 * 4. otherwise (a finished day) the "big result": the covered-league finished match
 *    with the most goals, then the latest kick-off
 * 5. otherwise null
 */
export function pickFeatured(matches = [], now = new Date()) {
  if (!Array.isArray(matches) || matches.length === 0) return null;
  const isCovered = (m) => COVERED_LEAGUE_IDS.includes(m.leagueSlug);
  const live = matches.filter((m) => m.status === 'live');

  const liveCovered = earliestFirst(live.filter(isCovered));
  if (liveCovered.length) return liveCovered[0];

  const liveAny = earliestFirst(live);
  if (liveAny.length) return liveAny[0];

  const nowMs = new Date(now).getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  const soon = earliestFirst(
    matches.filter((m) => {
      if (m.status !== 'upcoming' || !isCovered(m)) return false;
      const t = kickoffTime(m);
      return t > nowMs && t - nowMs <= dayMs;
    })
  );
  if (soon[0]) return soon[0];

  const goals = (m) => (Number(m.score?.home) || 0) + (Number(m.score?.away) || 0);
  const finished = matches
    .filter((m) => m.status === 'finished' && isCovered(m))
    .sort((a, b) => goals(b) - goals(a) || kickoffTime(b) - kickoffTime(a));
  return finished[0] || null;
}

/** Matches for the /live page, split into its three sections. */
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
