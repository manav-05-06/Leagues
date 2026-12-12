// Matches: scoreboards (one day, one league season), match summary and lineups.
// ESPN's public soccer API; src/api.js re-exports everything here.

import { ALL_LEAGUES, SUPPORTED_LEAGUES } from '../constants/leagues.js';
import { darkCrest, sizedLogo, withSizedLogos } from '../ui/crest.js';
import { formatKickoff, getTodayDateKey, normalizeDateKey, espnKeysForLocalDay, kicksOffOnLocalDay } from './dates.js';
import { espnFetch, isCacheAnswer, noCacheHere, CACHE_DOWN_MESSAGE } from './http.js';

export function mapEvent(event, defaultLeagueInfo = {}) {
  if (!event) return null;

  const competition = event.competitions?.[0] || {};
  const competitors = competition.competitors || [];
  const homeCompetitor = competitors.find(c => c.homeAway === 'home') || competitors[0];
  const awayCompetitor = competitors.find(c => c.homeAway === 'away') || competitors[1];

  const leagueName = event.league?.name || defaultLeagueInfo.name || 'Unknown League';
  const leagueSlug = event.league?.slug || event.league?.id || defaultLeagueInfo.slug || defaultLeagueInfo.id || 'eng.1';
  const leagueLogo = event.league?.logos?.find(l => l.rel?.includes('dark'))?.href 
    || event.league?.logos?.[0]?.href 
    || event.league?.logo 
    || defaultLeagueInfo.logo 
    || null;

  const statusType = competition.status?.type || {};
  const statusState = statusType.state || 'pre';
  const isCompleted = Boolean(statusType.completed);
  const detail = statusType.detail || statusType.description || '';

  let status;
  let statusDetail;

  if (statusState === 'in') {
    status = 'live';
    statusDetail = detail || (competition.status?.displayClock ? `${competition.status.displayClock}'` : 'LIVE');
  } else if (statusState === 'post') {
    if (isCompleted) {
      status = 'finished';
      if (/aet|pen|pk|extra/i.test(detail)) {
        statusDetail = detail.replace(/Final[\s/-]*/i, '').trim() || detail;
      } else {
        statusDetail = 'FT';
      }
    } else {
      status = 'postponed';
      statusDetail = detail || 'Postponed';
    }
  } else {
    status = 'upcoming';
    statusDetail = detail || 'Scheduled';
  }

  const kickoff = event.date || competition.date || null;

  const homeLogoUrl = darkCrest(homeCompetitor?.team?.logo
    || homeCompetitor?.team?.logos?.[0]?.href
    || null);
  const awayLogoUrl = darkCrest(awayCompetitor?.team?.logo
    || awayCompetitor?.team?.logos?.[0]?.href
    || null);

  const homeColor = homeCompetitor?.team?.color ? `#${homeCompetitor.team.color.replace(/^#/, '')}` : null;
  const homeAltColor = homeCompetitor?.team?.alternateColor ? `#${homeCompetitor.team.alternateColor.replace(/^#/, '')}` : null;
  const awayColor = awayCompetitor?.team?.color ? `#${awayCompetitor.team.color.replace(/^#/, '')}` : null;
  const awayAltColor = awayCompetitor?.team?.alternateColor ? `#${awayCompetitor.team.alternateColor.replace(/^#/, '')}` : null;

  return {
    id: String(event.id || competition.id),
    league: leagueName,
    leagueLogo: sizedLogo(leagueLogo, 64),
    leagueSlug,
    kickoff,
    status,
    statusDetail,
    statusState,
    score: statusState !== 'pre' ? {
      home: homeCompetitor?.score ?? '0',
      away: awayCompetitor?.score ?? '0',
    } : null,
    time: statusState === 'pre' && kickoff ? formatKickoff(kickoff) : statusDetail,
    homeTeam: {
      id: homeCompetitor?.team?.id,
      name: homeCompetitor?.team?.displayName || homeCompetitor?.team?.name || 'Unknown',
      shortName: homeCompetitor?.team?.shortDisplayName || null,
      abbr: homeCompetitor?.team?.abbreviation || null,
      logoUrl: homeLogoUrl,
      logo: homeLogoUrl,
      color: homeColor,
      altColor: homeAltColor,
    },
    awayTeam: {
      id: awayCompetitor?.team?.id,
      name: awayCompetitor?.team?.displayName || awayCompetitor?.team?.name || 'Unknown',
      shortName: awayCompetitor?.team?.shortDisplayName || null,
      abbr: awayCompetitor?.team?.abbreviation || null,
      logoUrl: awayLogoUrl,
      logo: awayLogoUrl,
      color: awayColor,
      altColor: awayAltColor,
    },
    homeTeamId: homeCompetitor?.team?.id,
    awayTeamId: awayCompetitor?.team?.id,
    details: competition.details || [],
    seasonYear: event.season?.year != null ? Number(event.season.year) : null,
    // Competition stage, e.g. 'league-phase', 'round-of-16', 'semifinals', 'final'
    // (league seasons carry their own season slug instead).
    stage: event.season?.slug || null,
    stageName: competition.series?.title || null,
    leg: competition.leg?.value != null ? Number(competition.leg.value) : null,
  };
}

export function mapSummaryHeader(header) {
  if (!header) return null;
  const competition = header.competitions?.[0] || {};
  const leagueObj = header.league || {};
  const leagueName = leagueObj.name || leagueObj.description || 'Unknown League';
  const leagueSlug = leagueObj.slug || leagueObj.id || 'eng.1';
  const leagueLogo = leagueObj.logos?.find(l => l.rel?.includes('dark'))?.href 
    || leagueObj.logos?.[0]?.href 
    || null;

  return mapEvent({
    id: header.id || competition.id,
    date: competition.date || header.date,
    season: header.season || leagueObj.season,
    competitions: header.competitions,
    league: {
      name: leagueName,
      slug: leagueSlug,
      logos: leagueObj.logos,
      logo: leagueLogo,
    },
  });
}

/**
 * One day's matches across every covered competition.
 * In the browser this asks the site's shared cache (/api/scores/day, on
 * Vercel), one request that every visitor shares, instead of 25 ESPN
 * scoreboards each: that volume gets a visitor's network blocked by ESPN.
 * Where there is no cache at all (a static preview) it asks ESPN directly.
 * When the cache is there but failing (a timeout, a 5xx, no connection) that
 * is an error to show and retry later, never 25 direct requests per visitor.
 * On the server it always asks ESPN.
 */
export async function fetchDayMatches(dateKey) {
  const key = normalizeDateKey(dateKey);
  if (typeof window === 'undefined') return fetchDayMatchesFromEspn(key);

  const cacheDown = () => new Error(CACHE_DOWN_MESSAGE);
  let res;
  try {
    res = await fetch(`/api/scores/day?date=${key}`);
  } catch {
    throw cacheDown();
  }
  if (!isCacheAnswer(res)) {
    if (noCacheHere(res)) return fetchDayMatchesFromEspn(key);
    throw cacheDown();
  }
  const body = await res.json().catch(() => null);
  if (res.ok && Array.isArray(body?.matches)) {
    // stale: ESPN is failing and this is the cache's last good copy, from fetchedAt.
    return {
      matches: body.matches.map(withSizedLogos),
      failedLeagues: body.failedLeagues || [],
      stale: Boolean(body.stale),
      fetchedAt: body.fetchedAt || null,
    };
  }
  if (res.status === 503 && body?.error) {
    // The cache reached ESPN and ESPN failed: don't go round it from here
    // (that is the traffic that gets networks blocked).
    const err = new Error(body.error);
    err.blocked = Boolean(body.blocked);
    throw err;
  }
  throw cacheDown();
}

/**
 * The matches kicking off on a local day (the visitor's own calendar day).
 * ESPN's days follow US Eastern time, so a local day is put together from the
 * ESPN days that overlap it (usually two), keeping only the matches that kick
 * off on it: in India a 06:00 Thursday kick-off is in ESPN's Wednesday feed.
 *
 * @param fetchEspnDay (espnKey) => { matches, failedLeagues, stale?, fetchedAt? }
 * @returns { matches, failedLeagues, stale, incomplete, fetchedAt }
 *   stale: some of it is the cache's last good copy while ESPN fails;
 *   incomplete: one of ESPN's days couldn't be loaded at all
 */
export async function fetchLocalDayMatches(dateKey, fetchEspnDay = fetchDayMatches) {
  const key = normalizeDateKey(dateKey);
  const espnKeys = espnKeysForLocalDay(key);
  const results = await Promise.allSettled(espnKeys.map((k) => fetchEspnDay(k)));
  const loaded = results.filter((r) => r.status === 'fulfilled').map((r) => r.value).filter(Boolean);
  if (!loaded.length) {
    const failed = results.map((r) => r.reason);
    throw failed.find((e) => e?.blocked) || failed[0] || new Error('Couldn\u2019t load matches');
  }

  const matches = [];
  const seen = new Set();
  results.forEach((r, i) => {
    if (r.status !== 'fulfilled') return;
    for (const m of r.value?.matches || []) {
      if (!m || seen.has(String(m.id))) continue;
      const onDay = kicksOffOnLocalDay(m.kickoff, key);
      // No kick-off time: trust ESPN's own day.
      if (onDay === false || (onDay === null && espnKeys[i] !== key)) continue;
      seen.add(String(m.id));
      matches.push(m);
    }
  });
  matches.sort((a, b) => (Date.parse(a.kickoff) || 0) - (Date.parse(b.kickoff) || 0));

  const failedLeagues = [];
  const failedIds = new Set();
  for (const day of loaded) {
    for (const f of day.failedLeagues || []) {
      if (!failedIds.has(f.id)) { failedIds.add(f.id); failedLeagues.push(f); }
    }
  }
  const stamps = loaded.map((d) => d.fetchedAt).filter(Boolean).sort();
  return {
    matches,
    failedLeagues,
    stale: loaded.some((d) => d.stale),
    incomplete: loaded.length < results.length,
    fetchedAt: stamps[0] || null,
  };
}

/**
 * On the server (push checks): one ESPN day from the site's shared cache at
 * `origin` (e.g. https://leagues-fb.vercel.app), so every caller shares the
 * same few ESPN requests; straight from ESPN when the cache can't answer.
 */
export async function fetchDayMatchesViaCache(origin, dateKey) {
  const key = normalizeDateKey(dateKey);
  if (origin) {
    try {
      const res = await fetch(`${String(origin).replace(/\/$/, '')}/api/scores/day?date=${key}`, {
        headers: { accept: 'application/json' },
      });
      if (res.ok && isCacheAnswer(res)) {
        const body = await res.json();
        if (Array.isArray(body?.matches)) {
          return { matches: body.matches, failedLeagues: body.failedLeagues || [], stale: Boolean(body.stale) };
        }
      }
    } catch {
      // fall through to ESPN
    }
  }
  return fetchDayMatchesFromEspn(key);
}

/** One day's matches straight from ESPN: one scoreboard request per competition. */
export async function fetchDayMatchesFromEspn(dateKey) {
  const key = normalizeDateKey(dateKey);
  const leagues = SUPPORTED_LEAGUES;

  const results = await Promise.allSettled(
    leagues.map(async (league) => {
      const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${league.id}/scoreboard?dates=${key}`;
      const res = await fetch(url);
      if (!res.ok) {
        const err = new Error(`ESPN API returned ${res.status} for ${league.id}`);
        err.status = res.status;
        throw err;
      }
      const data = await res.json();
      return { league, data };
    })
  );

  const matches = [];
  const failedLeagues = [];
  const seenMatchIds = new Set();

  results.forEach((result, idx) => {
    const league = leagues[idx];
    if (result.status === 'fulfilled') {
      const { data } = result.value;
      const leagueName = data.leagues?.[0]?.name || league.name;
      const leagueSlug = data.leagues?.[0]?.slug || data.leagues?.[0]?.abbreviation?.toLowerCase() || league.id;
      const leagueLogo = data.leagues?.[0]?.logos?.find(l => l.rel?.includes('dark'))?.href 
        || data.leagues?.[0]?.logos?.[0]?.href 
        || league.logo 
        || null;
      const fallbackInfo = { name: leagueName, slug: leagueSlug, logo: leagueLogo };

      const events = data.events || [];
      events.forEach(event => {
        if (!seenMatchIds.has(event.id)) {
          seenMatchIds.add(event.id);
          const mapped = mapEvent(event, fallbackInfo);
          if (mapped) matches.push(mapped);
        }
      });
    } else {
      failedLeagues.push({
        id: league.id,
        name: league.name,
        error: result.reason?.message || 'Failed to load',
        status: result.reason?.status,
      });
    }
  });

  if (failedLeagues.length === leagues.length) {
    // ESPN refusing us (403/429: too many requests from this network) is not
    // fixed by asking again at once: say so, and don't retry straight away.
    const blocked = failedLeagues.some((f) => f.status === 403 || f.status === 429);
    const err = new Error(blocked
      ? 'The scores provider (ESPN) is refusing requests from your network for now. This usually clears in a few minutes.'
      : 'Couldn\u2019t reach the scores provider. Check your connection and try again.');
    err.blocked = blocked;
    throw err;
  }

  return { matches, failedLeagues };
}

export async function fetchLeagueSeason(slug, season) {
  if (!slug || slug === 'all') return { matches: [], failedLeagues: [] };

  const year1 = String(season);
  const year2 = String(parseInt(season, 10) + 1);

  const league = ALL_LEAGUES.find(l => l.id === slug) || { id: slug, name: slug };
  // A calendar year of the Championship or MLS is over 500 matches.
  const endpoints = [
    `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${year1}&limit=1000`,
    `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${year2}&limit=1000`,
  ];

  const results = await Promise.allSettled(
    endpoints.map(async (url) => {
      const res = await espnFetch(url);
      if (!res.ok) throw new Error(`ESPN API returned ${res.status}`);
      return res.json();
    })
  );

  const fulfilled = results.filter(r => r.status === 'fulfilled');
  if (fulfilled.length === 0) {
    throw new Error(`Failed to load matches for ${league.name}`);
  }

  const failedLeagues = results.some(r => r.status === 'rejected')
    ? [{ id: slug, name: league.name, error: 'One or more season requests failed' }]
    : [];

  const matches = [];
  const seenMatchIds = new Set();
  const seasonNum = Number(season);
  const startDateStr = `${seasonNum}-07-01T00:00:00Z`;
  const endDateStr = `${seasonNum + 1}-06-30T23:59:59Z`;

  for (const r of fulfilled) {
    const data = r.value;
    if (!data || !data.events) continue;

    const leagueName = data.leagues?.[0]?.name || league.name;
    const leagueSlug = data.leagues?.[0]?.slug || data.leagues?.[0]?.abbreviation?.toLowerCase() || slug;
    const leagueLogo = data.leagues?.[0]?.logos?.find(l => l.rel?.includes('dark'))?.href 
      || data.leagues?.[0]?.logos?.[0]?.href 
      || league.logo 
      || null;
    const fallbackInfo = { name: leagueName, slug: leagueSlug, logo: leagueLogo };

    // Filter events by season year only (Jul 1 - Jun 30 fallback)
    const seasonEvents = data.events.filter(e => {
      if (e.season?.year != null) {
        return Number(e.season.year) === seasonNum;
      }
      if (e.date) {
        return e.date >= startDateStr && e.date <= endDateStr;
      }
      return true;
    });

    for (const event of seasonEvents) {
      if (!seenMatchIds.has(event.id)) {
        seenMatchIds.add(event.id);
        const mapped = mapEvent(event, fallbackInfo);
        if (mapped) matches.push(mapped);
      }
    }
  }

  return { matches, failedLeagues };
}

export async function fetchEspnMatches(leagueCode = 'all', season) {
  if (leagueCode === 'all') {
    const result = await fetchDayMatches(getTodayDateKey());
    return result.matches;
  }
  const result = await fetchLeagueSeason(leagueCode, season);
  return result.matches;
}

export async function fetchMatchSummary(matchId) {
  if (!matchId) return null;
  // soccer/all/summary works without knowing the league slug
  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${matchId}`;
  const res = await espnFetch(url);
  if (!res.ok) {
    throw new Error(`ESPN API returned ${res.status}`);
  }
  return res.json();
}

export async function fetchMatchLineups(eventId) {
  if (!eventId) return { home: null, away: null };
  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${eventId}`;
  const res = await espnFetch(url);
  if (!res.ok) return { home: null, away: null };
  const data = await res.json();

  const comp = data.header?.competitions?.[0] || data.competitions?.[0] || {};
  const competitors = comp.competitors || [];
  const homeComp = competitors.find((c) => c.homeAway === 'home') || competitors[0];
  const awayComp = competitors.find((c) => c.homeAway === 'away') || competitors[1];

  const rosters = data.rosters || [];

  const parseSide = (competitor) => {
    if (!competitor) return null;
    const teamId = String(competitor.id || competitor.team?.id);
    const teamRoster = rosters.find((r) => String(r.team?.id) === teamId);
    if (!teamRoster || !Array.isArray(teamRoster.roster)) return null;

    const starters = [];
    teamRoster.roster.forEach((p) => {
      const slot = Number(p.formationPlace);
      if (p.starter || (!isNaN(slot) && slot >= 1 && slot <= 11)) {
        starters.push({
          id: String(p.athlete?.id || p.id),
          name: p.athlete?.displayName || p.athlete?.fullName || p.athlete?.name || '',
          jersey: String(p.jersey || ''),
          slot: isNaN(slot) ? starters.length + 1 : slot,
        });
      }
    });

    if (starters.length < 11) return null;
    starters.sort((a, b) => a.slot - b.slot);

    return {
      teamId,
      teamName: competitor.team?.displayName || competitor.team?.name || '',
      formation: teamRoster.formation || '4-3-3',
      starters,
    };
  };

  return {
    home: parseSide(homeComp),
    away: parseSide(awayComp),
  };
}
