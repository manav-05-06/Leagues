import { useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueries, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import {
  fetchDayMatches,
  fetchLocalDayMatches,
  fetchLeagueSeason,
  fetchMatchSummary,
  fetchLeagueStandings,
  fetchLeagueLeaders,
  fetchLeagueExtraLeaders,
  fetchFullPlayerProfile,
  fetchPlayerSeasonLog,
  fetchPlayerRecords,
  fetchWikiCareer,
  fetchPlayerRecentMatches,
  fetchPlayerCareerPath,
  fetchTeamScheduleRaw,
  searchPlayers,
  mapSummaryHeader,
  normalizeDateKey,
  getTodayDateKey,
  isTodayKey,
  isPastDateKey,
  shiftDateKey,
} from '../api';
import { carriedOver, mergeMatches, withFreshDayCopies, leagueTableMoving } from '../ui/matchFormat.js';
import { usesHeadToHead } from '../ui/leagueTable.js';
import { dayReuseMs, liveScoresInterval, matchPageOpen, IDLE_SCORES_MS, LIVE_SCORES_MS } from '../espn/scoresPolling.js';

const hasLiveMatch = (data) => Boolean(data?.matches?.some((m) => m.status === 'live'));

/**
 * True when the scores on screen may be behind: the shared cache is serving
 * its last good copy (ESPN failing), one of ESPN's days didn't load, or the
 * last refresh here failed and the previous data is kept.
 */
export function scoresDelayed(query) {
  const d = query?.data;
  if (!d) return false;
  return Boolean(d.stale || d.incomplete || query.isError);
}

/** When the scores on screen were last fetched (ms), for "last updated" notes. */
export function scoresUpdatedAt(query) {
  const at = query?.data?.stale ? Date.parse(query.data.fetchedAt) : NaN;
  return Number.isFinite(at) ? at : query?.dataUpdatedAt || null;
}

export function useDayMatches(dateKey, options = {}) {
  const key = normalizeDateKey(dateKey);
  const isToday = isTodayKey(key);
  const isPast = isPastDateKey(key);
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: ['matches', 'day', key],
    // The visitor's own day, put together from the ESPN days that overlap it.
    // Neighbouring local days share those, and one with nothing on is reused for minutes.
    queryFn: () => fetchLocalDayMatches(key, (espnKey) => queryClient.fetchQuery({
      queryKey: ['matches', 'espnDay', espnKey],
      queryFn: () => fetchDayMatches(espnKey),
      staleTime: (query) => dayReuseMs(query.state.data),
    })),
    placeholderData: keepPreviousData,
    // One retry, but none while ESPN is refusing us: asking again extends the block.
    retry: (count, error) => !error?.blocked && count < 1,
    // A past day can still hold a live match (kicked off before local midnight),
    // so it is only frozen once nothing on it is in play.
    staleTime: (query) => (isPast && !hasLiveMatch(query.state.data) ? Infinity : 30 * 1000),
    refetchInterval: (query) => {
      if (hasLiveMatch(query.state.data)) {
        return liveScoresInterval(); // every minute, only while a match is live
      }
      if (isPast) return false;
      if (isToday) {
        return IDLE_SCORES_MS; // 5m for today otherwise
      }
      return false; // never for other/past days
    },
    ...options,
  });
}

export function useLeagueSeason(slug, season, options = {}) {
  const isEnabled = Boolean(slug && slug !== 'all' && season);

  return useQuery({
    queryKey: ['matches', 'season', slug, season],
    queryFn: () => fetchLeagueSeason(slug, season),
    enabled: isEnabled,
    staleTime: 10 * 60 * 1000, // 10 min
    refetchInterval: false, // never polled
    ...options,
  });
}

export function useTodayMatches(options = {}) {
  return useDayMatches(getTodayDateKey(), options);
}

/**
 * Today's matches plus yesterday's, merged. Just after local midnight the
 * matches still in play kicked off "yesterday" and are only in that day's
 * feed, so anything that asks "what is live now?" must look at both.
 */
export function useLiveWindowMatches(options = {}) {
  const todayKey = getTodayDateKey();
  const today = useDayMatches(todayKey, options);
  const yesterday = useDayMatches(shiftDateKey(todayKey, -1), options);

  const todayData = today.data;
  const yesterdayData = yesterday.data;
  const data = useMemo(() => {
    if (!todayData && !yesterdayData) return undefined;
    return { ...todayData, matches: mergeMatches(todayData?.matches, yesterdayData?.matches) };
  }, [todayData, yesterdayData]);

  const delayed = scoresDelayed(today) || scoresDelayed(yesterday);
  const updatedAt = delayed
    ? Math.min(...[today, yesterday].filter(scoresDelayed).map(scoresUpdatedAt).filter(Boolean)) || null
    : null;
  return { data, isLoading: today.isLoading || yesterday.isLoading, delayed, updatedAt };
}

/** Scores are asked for less often under a match page: catch up when it closes. */
export function useScoresCatchUp(pathname) {
  const queryClient = useQueryClient();
  const open = matchPageOpen(pathname);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) {
      queryClient.refetchQueries({
        queryKey: ['matches', 'day'],
        type: 'active',
        predicate: (q) => hasLiveMatch(q.state.data) && Date.now() - q.state.dataUpdatedAt > LIVE_SCORES_MS,
      });
    }
    wasOpen.current = open;
  }, [open, queryClient]);
}

export function useMatches({ league = 'all', season, dateKey = null, options = {} } = {}) {
  const isAll = league === 'all';
  const effectiveDate = dateKey || getTodayDateKey();
  const showingToday = isAll && isTodayKey(effectiveDate);

  const dayQuery = useDayMatches(effectiveDate, {
    enabled: isAll && (options.enabled !== undefined ? options.enabled : true),
    ...options,
  });

  // Today's view also shows yesterday's matches still in play (or just
  // finished): after local midnight they are only in yesterday's feed.
  const yesterdayQuery = useDayMatches(shiftDateKey(effectiveDate, -1), {
    ...options,
    enabled: showingToday && (options.enabled !== undefined ? options.enabled : true),
  });
  const dayData = dayQuery.data;
  const yesterdayMatches = showingToday ? yesterdayQuery.data?.matches : undefined;
  const carried = useMemo(() => carriedOver(yesterdayMatches), [yesterdayMatches]);
  const mergedDayData = useMemo(() => {
    if (!dayData || !carried.length) return dayData;
    return { ...dayData, matches: mergeMatches(carried, dayData.matches) };
  }, [dayData, carried]);

  const seasonQuery = useLeagueSeason(league, season, {
    enabled: !isAll && (options.enabled !== undefined ? options.enabled : true),
    ...options,
  });

  // A league's season list is cached for minutes and never polled: take live
  // scores from the day scoreboards (today's and yesterday's, so a match still
  // on after midnight keeps moving), which poll every minute while a match is on.
  const windowData = useLiveWindowMatches({ enabled: !isAll });
  const seasonData = seasonQuery.data;
  const windowMatches = windowData.data?.matches;
  const freshSeasonData = useMemo(() => {
    if (isAll || !seasonData?.matches) return seasonData;
    const matches = withFreshDayCopies(seasonData.matches, windowMatches);
    return matches === seasonData.matches ? seasonData : { ...seasonData, matches };
  }, [isAll, seasonData, windowMatches]);

  if (!isAll) return freshSeasonData === seasonData ? seasonQuery : { ...seasonQuery, data: freshSeasonData };
  return mergedDayData === dayData ? dayQuery : { ...dayQuery, data: mergedDayData };
}

export function useFavoriteMatches(favoriteIds = []) {
  const ids = Array.isArray(favoriteIds) ? favoriteIds : [];
  const queryResults = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['matchSummary', id],
      queryFn: () => fetchMatchSummary(id),
      enabled: Boolean(id),
      staleTime: 60 * 1000,
      // Keep a saved match's score moving while it is in play.
      refetchInterval: (query) =>
        query.state.data?.header?.competitions?.[0]?.status?.type?.state === 'in' ? LIVE_SCORES_MS : false,
    })),
  });

  const isLoading = ids.length > 0 && queryResults.some((q) => q.isLoading);
  const matches = queryResults
    .map((q) => {
      if (q.data?.header) {
        return mapSummaryHeader(q.data.header);
      }
      return null;
    })
    .filter(Boolean);

  return { matches, isLoading };
}

export function useMatchSummary(id, options = {}) {
  return useQuery({
    queryKey: ['matchSummary', id],
    queryFn: () => fetchMatchSummary(id),
    enabled: Boolean(id),
    staleTime: 60 * 1000,
    ...options,
  });
}

const TABLE_LIVE_MS = 60 * 1000;

export function useStandings(slug, season, options = {}) {
  const effectiveSlug = !slug || slug === 'all' ? 'eng.1' : slug;
  // The day scoreboards (today's and yesterday's, already polled while a match
  // is on) say whether this league has a game in play or just finished.
  const { data: windowData } = useLiveWindowMatches();
  const moving = leagueTableMoving(windowData?.matches, effectiveSlug, season);

  return useQuery({
    queryKey: ['standings', effectiveSlug, season],
    queryFn: () => fetchLeagueStandings(effectiveSlug, season),
    enabled: Boolean(effectiveSlug && season),
    staleTime: moving ? TABLE_LIVE_MS : 5 * 60 * 1000,
    // Refresh by itself while the table can change; otherwise only on return.
    refetchInterval: moving ? TABLE_LIVE_MS : false,
    ...options,
  });
}

/**
 * A league season's results, for the live table's head-to-head tiebreak:
 * only loaded for the leagues that use one (La Liga, Serie A, Primeira Liga)
 * and only when `enabled` (a match of theirs is on). Today's scores replace
 * the season list's older copies.
 * @returns the season's matches, or null when not needed or not loaded yet
 */
export function useHeadToHeadResults(slug, season, { enabled = true } = {}) {
  const wanted = Boolean(enabled && season && usesHeadToHead(slug));
  const { data } = useLeagueSeason(slug, season != null ? String(season) : season, { enabled: wanted });
  const { data: windowData } = useLiveWindowMatches({ enabled: wanted });
  const seasonMatches = data?.matches;
  const windowMatches = windowData?.matches;
  return useMemo(() => {
    if (!wanted || !seasonMatches) return null;
    return withFreshDayCopies(seasonMatches, windowMatches);
  }, [wanted, seasonMatches, windowMatches]);
}

/** Top scorers, assists and goal contributions for a league season. */
export function useLeagueLeaders(slug, season, options = {}) {
  return useQuery({
    queryKey: ['league-leaders', slug, season],
    queryFn: () => fetchLeagueLeaders(slug, season),
    enabled: Boolean(slug && season),
    staleTime: 30 * 60 * 1000,
    ...options,
  });
}

/** Shots on target, saves and cards leaders (several small requests, so cached longer). */
export function useLeagueExtraLeaders(slug, season, options = {}) {
  return useQuery({
    queryKey: ['league-extra-leaders', slug, season],
    queryFn: () => fetchLeagueExtraLeaders(slug, season),
    enabled: Boolean(slug && season),
    staleTime: 60 * 60 * 1000,
    ...options,
  });
}

export function usePlayerSearch(query, options = {}) {
  const trimmed = query ? query.trim() : '';

  return useQuery({
    queryKey: ['playerSearch', trimmed],
    queryFn: () => searchPlayers(trimmed),
    enabled: trimmed.length >= 2,
    staleTime: 10 * 60 * 1000,
    ...options,
  });
}

export function usePlayerProfile(id, teamId, slug, season, options = {}) {
  return useQuery({
    queryKey: ['playerProfile', id, teamId, slug, season],
    queryFn: () => fetchFullPlayerProfile(id, teamId, slug, season),
    enabled: Boolean(id),
    staleTime: 5 * 60 * 1000,
    ...options,
  });
}

/** The seasons and competitions a player has numbers in (retired players too). */
export function usePlayerSeasonLog(id, options = {}) {
  return useQuery({
    queryKey: ['playerSeasonLog', id],
    queryFn: () => fetchPlayerSeasonLog(id),
    enabled: Boolean(id),
    staleTime: 6 * 60 * 60 * 1000,
    retry: 1,
    ...options,
  });
}

/**
 * A player's numbers in these competitions, record by record.
 * @param key names the set: a season's year, or 'all'
 */
export function usePlayerRecords(id, key, entries, options = {}) {
  return useQuery({
    queryKey: ['playerRecords', id, key],
    queryFn: () => fetchPlayerRecords(id, entries),
    enabled: Boolean(id && key && entries?.length),
    staleTime: 30 * 60 * 1000,
    retry: 1,
    ...options,
  });
}

/**
 * A player's whole career from Wikipedia: apps and goals by club season and
 * national-team year. null when there is no table for them.
 * @param person { name, born }, null while the profile is loading
 */
export function usePlayerWikiCareer(id, person, options = {}) {
  return useQuery({
    queryKey: ['playerWikiCareer', id, person?.name, person?.born ?? null],
    queryFn: () => fetchWikiCareer({ id, name: person.name, born: person.born }),
    enabled: Boolean(id && person?.name),
    staleTime: 6 * 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    // Wikipedia asks a busy network to slow down now and then.
    retry: 2,
    retryDelay: (n) => 1500 * (n + 1),
    ...options,
  });
}

/** The last matches a player appeared in, with their numbers in each. */
export function usePlayerRecentMatches(id, options = {}) {
  return useQuery({
    queryKey: ['playerRecentMatches', id],
    queryFn: () => fetchPlayerRecentMatches(id),
    enabled: Boolean(id),
    staleTime: 10 * 60 * 1000,
    retry: 1,
    ...options,
  });
}

/** The clubs and national teams a player has been at. */
export function usePlayerCareerPath(id, options = {}) {
  return useQuery({
    queryKey: ['playerCareerPath', id],
    queryFn: () => fetchPlayerCareerPath(id),
    enabled: Boolean(id),
    staleTime: 6 * 60 * 60 * 1000,
    retry: 1,
    ...options,
  });
}

/** Results and fixtures of several teams (the followed ones on the home page). */
export function useTeamSchedules(teamIds = []) {
  return useQueries({
    queries: teamIds.map((id) => ({
      queryKey: ['team-schedule', String(id)],
      queryFn: () => fetchTeamScheduleRaw(id),
      enabled: Boolean(id),
      staleTime: 5 * 60 * 1000,
      refetchInterval: 10 * 60 * 1000,
    })),
  });
}

/**
 * Standings for the ranked leagues playing in `matches`, for the importance
 * "top-of-table clash" bonus. One request per league, shared with the Tables
 * page cache and kept for 6 hours (table positions barely move within a day).
 * @returns { [leagueSlug]: standings } for the leagues that have loaded
 */
export function useDayStandings(matches = [], rankedLeagueIds = []) {
  const leagues = new Map();
  for (const m of matches || []) {
    if (rankedLeagueIds.includes(m.leagueSlug) && m.seasonYear && !leagues.has(m.leagueSlug)) {
      leagues.set(m.leagueSlug, m.seasonYear);
    }
  }
  const entries = [...leagues.entries()];
  const results = useQueries({
    queries: entries.map(([slug, season]) => ({
      queryKey: ['standings', slug, season],
      queryFn: () => fetchLeagueStandings(slug, season),
      staleTime: 6 * 60 * 60 * 1000,
      retry: 1,
    })),
  });
  const out = {};
  entries.forEach(([slug], i) => {
    if (results[i]?.data) out[slug] = results[i].data;
  });
  return out;
}
