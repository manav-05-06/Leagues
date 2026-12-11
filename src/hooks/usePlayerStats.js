import { useMemo } from 'react';
import { useQuery, useQueries, useQueryClient } from '@tanstack/react-query';
import { usePlayerSeasonLog, usePlayerSeasonNumbers, usePlayerCareer } from './useMatches.js';
import { fetchPlayerSeasonNumbers, fetchTeamInfo } from '../api';
import { mapLimit } from '../espn/http.js';
import { seasonsFromLog, careerSpan, seasonTeams } from '../ui/playerCareer.js';

/**
 * A player's numbers for one season (every competition added up) or all
 * time, and the seasons they have numbers in. Used by the player card and
 * the compare page. Works for retired players.
 * @param view          'season' | 'career'
 * @param season        the season picked (ESPN year, e.g. '2005'), or null
 * @param preferSeason  used when nothing is picked and the player has it (the
 *                      season being browsed); otherwise their latest season
 */
export function usePlayerStats(id, { view = 'season', season = null, preferSeason = null } = {}) {
  const log = usePlayerSeasonLog(id);
  const seasons = useMemo(() => seasonsFromLog(log.data), [log.data]);
  const has = (y) => y != null && seasons.some((s) => s.year === String(y));
  const year = has(season) ? String(season) : has(preferSeason) ? String(preferSeason) : seasons[0]?.year ?? null;
  const picked = seasons.find((s) => s.year === year) || null;

  const seasonQ = usePlayerSeasonNumbers(id, year, picked?.entries, {
    enabled: Boolean(view === 'season' && id && picked?.entries?.length),
  });
  const careerQ = usePlayerCareer(id, { enabled: Boolean(view === 'career' && id) });
  const q = view === 'career' ? careerQ : seasonQ;

  return {
    seasons,
    season: year,
    seasonLabel: picked?.label || null,
    span: careerSpan(seasons),
    numbers: view === 'career' ? careerQ.data ?? null : seasonQ.data?.total ?? null,
    competitions: view === 'season' ? seasonQ.data?.competitions || [] : [],
    partial: view === 'season' && (seasonQ.data?.failed || 0) > 0,
    // ESPN has no season log for them (or it failed): the card falls back to the profile's numbers.
    noLog: (log.isSuccess && seasons.length === 0) || log.isError,
    isLoading: (view === 'season' && log.isLoading) || q.isLoading,
    isError: q.isError,
    refetch: () => (view === 'season' && log.isError ? log.refetch() : q.refetch()),
  };
}

/**
 * Every season's numbers and teams, for the career table. Loaded only when
 * asked for (it is one ESPN request per competition per season), two
 * seasons at a time; each season is shared with the season view's cache.
 * @returns {{ rows: { year, label, teams, numbers, failed }[] | null, isLoading, isError, refetch }}
 */
export function usePlayerHistory(id, seasons, enabled) {
  const client = useQueryClient();
  const q = useQuery({
    queryKey: ['playerHistory', id, seasons.map((s) => s.year).join(',')],
    queryFn: () => mapLimit(seasons, 2, (s) => client.fetchQuery({
      queryKey: ['playerSeasonNumbers', id, s.year],
      queryFn: () => fetchPlayerSeasonNumbers(s.entries),
      staleTime: 30 * 60 * 1000,
    })),
    enabled: Boolean(enabled && id && seasons.length),
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });

  const refs = useMemo(() => {
    const seen = new Map();
    seasons.forEach((s) => seasonTeams(s).forEach((t) => { if (!seen.has(t.teamId)) seen.set(t.teamId, t); }));
    return [...seen.values()];
  }, [seasons]);
  const teamQs = useQueries({
    queries: refs.map((t) => ({
      queryKey: ['espnTeam', t.teamId],
      queryFn: () => fetchTeamInfo(t),
      enabled: Boolean(enabled),
      staleTime: Infinity,
      retry: 1,
    })),
  });
  const teams = new Map(refs.map((t, i) => [t.teamId, teamQs[i]?.data || null]));

  const rows = q.data
    ? seasons.map((s, i) => ({
        year: s.year,
        label: s.label,
        teams: seasonTeams(s).map((t) => teams.get(t.teamId) || { id: t.teamId, name: '', logo: '' }),
        numbers: q.data[i]?.total || null,
        failed: !q.data[i],
      }))
    : null;
  return { rows, isLoading: q.isLoading, isError: q.isError, refetch: q.refetch };
}
