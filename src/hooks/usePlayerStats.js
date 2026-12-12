import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import { usePlayerSeasonLog, usePlayerRecords, usePlayerWikiCareer, usePlayerCareerPath } from './useMatches.js';
import { fetchTeamInfo } from '../api';
import { sumNumbers, isNationalTeam } from '../ui/playerCareer.js';
import { clubRows, careerTeams, linkClubs, nationalYears, sameCareer } from '../ui/careerRecord.js';

const teamQuery = (t) => ({ queryKey: ['espnTeam', t.teamId], queryFn: () => fetchTeamInfo(t), staleTime: Infinity, retry: 1 });
const combineTeams = (qs) => ({ teams: qs.map((q) => q.data).filter(Boolean), isLoading: qs.some((q) => q.isLoading) });

/**
 * A player's whole record: Wikipedia's apps and goals with ESPN's other
 * numbers (see ui/careerRecord.js). Wikipedia's part is three quick requests;
 * ESPN's is one per competition per season, so it comes in after.
 * @param person  { name, born } from the profile; null while that loads
 * @param records ESPN's records when they are loaded
 */
export function usePlayerCareer(id, person, records) {
  const log = usePlayerSeasonLog(id);
  const wikiQ = usePlayerWikiCareer(id, person);
  const path = usePlayerCareerPath(id, { enabled: Boolean(id && wikiQ.data) });
  const wiki = useMemo(() => (wikiQ.data && (log.isError || sameCareer(log.data, wikiQ.data)) ? wikiQ.data : null), [wikiQ.data, log.data, log.isError]);
  const named = path.data;
  // The clubs ESPN's career path leaves out, by name, to tell which are missing from Wikipedia's table.
  const unnamed = useMemo(() => {
    if (!wiki?.clubs.length || path.isLoading) return [];
    const known = new Set((named?.clubs || []).map((t) => t.id));
    return [...new Map((log.data || []).filter((e) => e.teamId && !isNationalTeam(e.slug) && !known.has(e.teamId)).map((e) => [e.teamId, e])).values()];
  }, [wiki, path.isLoading, named, log.data]);
  const looked = useQueries({ queries: unnamed.map(teamQuery), combine: combineTeams });
  const { seasons, ids, extra } = useMemo(() => linkClubs(log.data, wiki, [...(named?.clubs || []), ...looked.teams]), [log.data, wiki, named, looked.teams]);
  const rows = useMemo(() => clubRows(seasons, records || [], ids, wiki?.asOf, extra), [seasons, records, ids, wiki, extra]);
  const teams = useMemo(() => careerTeams(rows, records, wiki), [rows, records, wiki]);
  // Crests the career path brought along.
  const crests = useMemo(() => new Map([...(named?.clubs || []), ...(named?.national || [])].map((t) => [t.id, t])), [named]);
  return {
    log: log.data,
    wiki,
    wikiFailed: wikiQ.isError,
    seasons,
    rows,
    ids,
    extra,
    teams,
    national: useMemo(() => nationalYears(wiki), [wiki]),
    crests,
    isLoading: log.isLoading || !person || wikiQ.isLoading || (Boolean(wiki) && path.isLoading) || looked.isLoading,
    refetch: () => {
      if (log.isError) log.refetch();
      if (wikiQ.isError) wikiQ.refetch();
    },
    noLog: log.isError || (log.isSuccess && !log.data?.length),
  };
}

/**
 * A player's numbers for one season (every club competition added up) or all
 * time (every season, club and country), and the seasons they have numbers
 * in. Used by the player card and the compare page. Works for retired players.
 * @param person        { name, born }, null while the profile loads
 * @param view          'season' | 'career'
 * @param season        the season picked (its first year, e.g. '2005'), or null
 * @param preferSeason  used when nothing is picked and the player has it (the
 *                      season being browsed); otherwise their latest season
 */
export function usePlayerStats(id, person, { view = 'season', season = null, preferSeason = null } = {}) {
  const log = usePlayerSeasonLog(id);
  const whole = view === 'career';
  // All time is every record, so it is only fetched when asked for.
  const careerQ = usePlayerRecords(id, 'all', log.data, { enabled: Boolean(whole && id && log.data?.length) });
  const career = usePlayerCareer(id, person, whole ? careerQ.data?.records : null);
  const { seasons, wiki } = career;

  const has = (y) => y != null && seasons.some((s) => s.year === String(y));
  const year = has(season) ? String(season) : has(preferSeason) ? String(preferSeason) : seasons[0]?.year ?? null;
  const picked = seasons.find((s) => s.year === year) || null;
  const seasonQ = usePlayerRecords(id, year, picked?.entries, {
    enabled: Boolean(!whole && !career.isLoading && id && picked?.entries.length),
  });

  const q = whole ? careerQ : seasonQ;
  const records = q.data?.records;
  // The picked season alone, keeping which ESPN team is which club from the whole career.
  const seasonRowsNow = useMemo(() => {
    if (whole || !picked) return [];
    const first = seasons.find((s) => s.rows.length)?.year;
    return clubRows([picked], records || [], career.ids, first === picked.year ? wiki?.asOf : '9999', career.extra);
  }, [whole, picked, career.ids, career.extra, records, seasons, wiki]);

  const rows = whole ? career.rows : seasonRowsNow;
  const official = whole ? Boolean(wiki) : Boolean(picked?.rows.length);
  const numbers = useMemo(() => {
    const parts = (whole ? career.teams : seasonRowsNow).map((r) => r.numbers);
    return parts.length ? sumNumbers(parts) : null;
  }, [whole, career.teams, seasonRowsNow]);
  // With Wikipedia's numbers in, ESPN's extras can follow; without them they are all there is.
  const waiting = q.isLoading;
  return {
    seasons,
    season: year,
    seasonLabel: picked?.label || null,
    numbers,
    rows,
    teams: career.teams,
    national: career.national,
    records: records || [],
    crests: career.crests,
    wiki,
    extra: career.extra,
    official,
    wikiFailed: career.wikiFailed,
    hasNational: Boolean((wiki?.national.length || log.data?.some((e) => isNationalTeam(e.slug))) && (wiki?.clubs.length || log.data?.some((e) => !isNationalTeam(e.slug)))),
    partial: (q.data?.failed || 0) > 0 || (official && q.isError),
    // Neither source has seasons for them: the card falls back to the profile's numbers.
    noLog: !career.isLoading && seasons.length === 0,
    isLoading: career.isLoading || (waiting && !official),
    moreLoading: waiting && official,
    isError: q.isError && !official,
    refetch: () => { career.refetch(); if (q.isError) q.refetch(); },
  };
}

/**
 * Names and crests of teams in a player's records (national teams too).
 * @param samples { slug, year, teamId }[]: a competition each team played in
 * @returns {Map<string, { id, name, logo } | null>} by team id
 */
export function useTeamInfos(samples) {
  const unique = [...new Map((samples || []).filter((s) => s?.teamId && s.slug).map((s) => [s.teamId, s])).values()];
  const queries = useQueries({
    queries: unique.map(teamQuery),
  });
  return new Map(unique.map((t, i) => [t.teamId, queries[i]?.data || null]));
}
