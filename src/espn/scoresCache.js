// How long the shared scores cache (api/scores/day.js, on Vercel's CDN) may
// keep a day's scoreboard: short while anything is happening, long for days
// that are over. Every visitor shares one cached copy, so ESPN sees a handful
// of requests however many people have the site open.

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

const keyToUtcMs = (key) => Date.UTC(+key.slice(0, 4), +key.slice(4, 6) - 1, +key.slice(6, 8));

/** A plausible YYYYMMDD key (2000–2100), or null. */
export function validDayKey(raw) {
  const key = String(raw ?? '').replace(/-/g, '');
  if (!/^\d{8}$/.test(key)) return null;
  const y = +key.slice(0, 4);
  const m = +key.slice(4, 6);
  const d = +key.slice(6, 8);
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return key;
}

/**
 * Seconds a day's scoreboard may be served from the shared cache, and how long
 * after that a stale copy may still be served while a fresh one is fetched.
 * @param data { matches, failedLeagues } from fetchDayMatchesFromEspn
 * @returns {{ sMaxAge: number, swr: number }}
 */
export function dayCachePolicy(data, dateKey, now = new Date()) {
  const nowMs = new Date(now).getTime();
  const matches = data?.matches || [];
  const kick = (m) => new Date(m.kickoff).getTime();
  // Something on, or about to kick off (or past kick-off and not yet live).
  const busy = matches.some((m) => m.status === 'live'
    || (m.status === 'upcoming' && Number.isFinite(kick(m)) && kick(m) - nowMs < 10 * MIN));
  if (busy) return { sMaxAge: 30, swr: 30 };
  // Some competitions failed: try again soon rather than keep a gap.
  if (data?.failedLeagues?.length) return { sMaxAge: 30, swr: 30 };
  // A day that ended more than two days ago doesn't change.
  if (keyToUtcMs(dateKey) < nowMs - 2 * DAY) return { sMaxAge: 6 * 60 * 60, swr: 24 * 60 * 60 };
  // Today or soon: pick up kick-off times, postponements and results.
  return { sMaxAge: 120, swr: 300 };
}

export function cacheControlHeader({ sMaxAge, swr }) {
  // max-age=0: the browser asks again each time (react-query decides when);
  // s-maxage: Vercel's CDN answers for everyone meanwhile.
  return `public, max-age=0, s-maxage=${sMaxAge}, stale-while-revalidate=${swr}`;
}
