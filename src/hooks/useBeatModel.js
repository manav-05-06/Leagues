import { useEffect, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { fetchDayMatches } from '../api';
import { useAppStore } from '../store';
import { daysToCheck, refreshPicks, settlePicks } from '../ui/beatModel.js';

const CLOCK_MS = 30 * 1000;
const CHECK_MS = 3 * 60 * 1000;

/** The time, moving on every 30 seconds (so picking stops at kick-off on an open page). */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
}

/**
 * Keeps the visitor's picks up to date while the predictions page is open:
 * the model's latest pick before kick-off, and the results afterwards, from
 * the shared day scores (so a busy evening adds no ESPN requests).
 * @param matches this week's predictions, as loaded
 */
export function useBeatModel(matches, now) {
  const picks = useAppStore((s) => s.picks);
  const updatePicks = useAppStore((s) => s.updatePicks);
  const keys = daysToCheck(picks, now);

  const days = useQueries({
    queries: keys.map((key) => ({
      queryKey: ['matches', 'espnDay', key],
      queryFn: () => fetchDayMatches(key),
      staleTime: CHECK_MS,
      refetchInterval: CHECK_MS, // only while a picked match has no result: then its day drops out
      retry: false,
    })),
    combine: (results) => Object.fromEntries(results.map((r, i) => [keys[i], r.data]).filter(([, d]) => d)),
  });

  useEffect(() => {
    updatePicks((p) => settlePicks(refreshPicks(p, matches, now), days, now));
  }, [matches, days, now, updatePicks]);

  return picks;
}
