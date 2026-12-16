import { useEffect, useMemo, useState } from 'react';
import { useStandings, useLiveWindowMatches, useHeadToHeadResults } from './useMatches.js';
import { leagueTableMoving } from '../ui/matchFormat.js';
import { liveStandings, recordLiveBaseline, pruneLiveBaseline } from '../ui/leagueTable.js';

const STORE_KEY = 'matchday-live-table';

function loadBaseline() {
  try { return JSON.parse(sessionStorage.getItem(STORE_KEY) || '{}') || {}; } catch { return {}; }
}
function saveBaseline(b) {
  try { sessionStorage.setItem(STORE_KEY, JSON.stringify(b)); } catch { /* private mode */ }
}

/**
 * A league table as it stands: the official standings with the scores of the
 * league's matches in play added and the rows re-sorted. A match that has
 * just finished stays in until the official table counts it, so the table
 * doesn't jump back to the pre-match order at full time. Scores come from the
 * day scoreboards (today's and yesterday's), polled every minute while live.
 *
 * @returns the useStandings result with `data` adjusted, and `isLive` and
 *   `scoresBehind` set
 */
export function useLiveStandings(slug, season, options = {}) {
  const query = useStandings(slug, season, options);
  const { data: windowData, delayed } = useLiveWindowMatches();
  const matches = windowData?.matches;
  const official = query.data;
  // Head-to-head tiebreaks need the season's results; only fetched while the table is moving.
  const results = useHeadToHeadResults(slug, season, {
    enabled: options.enabled !== false && leagueTableMoving(matches, slug, season),
  });

  // Games played at first sight of each live match, kept for the tab's session
  // so a reload just after full time still knows what the table had.
  const [baseline, setBaseline] = useState(loadBaseline);
  const ctx = useMemo(() => ({ slug, season }), [slug, season]);
  // Adjusted while rendering (not in an effect); converges because both
  // helpers return the same object when nothing changes.
  if (official?.groups && matches) {
    const next = recordLiveBaseline(pruneLiveBaseline(baseline, matches), official.groups, matches, ctx);
    if (next !== baseline) setBaseline(next);
  }
  useEffect(() => saveBaseline(baseline), [baseline]);

  const live = useMemo(() => {
    if (!official?.groups) return { data: official, isLive: false };
    const { groups, live: isLive } = liveStandings(official.groups, matches, { ...ctx, baseline, results });
    return { data: isLive ? { ...official, groups } : official, isLive };
  }, [official, matches, ctx, baseline, results]);

  // scoresBehind: the live scores in it may be behind (ESPN not answering).
  return { ...query, data: live.data, isLive: live.isLive, scoresBehind: live.isLive && delayed };
}
