// How often an open page asks for scores. Every request counts towards the
// host's monthly allowance (Vercel's free plan: 1 million), and a live match
// keeps pages open for hours, so ask no more often than the scores are worth.

const SECOND = 1000;
const MIN = 60 * SECOND;

/** The day's scores, and a saved match, while something is live. */
export const LIVE_SCORES_MS = MIN;
/** The same scores while a match page covers them: it polls its own match. */
export const COVERED_SCORES_MS = 3 * MIN;
/** Today's scores with nothing live. */
export const IDLE_SCORES_MS = 5 * MIN;
/** The open match itself. The shared cache keeps a live match for 30 s, so asking sooner is wasted. */
export const LIVE_MATCH_MS = 30 * SECOND;
/** The open match's xG, shots and win chances. */
export const LIVE_ANALYTICS_MS = MIN;

// Neighbouring local days share an ESPN day: fetched once, reused for this long.
const DAY_SHARE_MS = 15 * SECOND;
// Just under IDLE_SCORES_MS, so an idle poll always finds it due.
const QUIET_DAY_MS = 4.5 * MIN;
// "Starting soon" alerts go out 15 minutes before kick-off: be up to date by then.
const KICKOFF_LEAD_MS = 20 * MIN;
// Still "upcoming" this long after kick-off: postponed, not about to start.
const KICKOFF_LATE_MS = 3 * 60 * MIN;

/** Is a match page open (over the scores)? */
export function matchPageOpen(pathname = globalThis.location?.pathname) {
  return /^\/match\/./.test(pathname || '');
}

/** How often to ask for scores while a match is live. */
export function liveScoresInterval(pathname) {
  return matchPageOpen(pathname) ? COVERED_SCORES_MS : LIVE_SCORES_MS;
}

/** Nothing live or about to start on this day, and all of it loaded. */
export function isQuietDay(data, now = Date.now()) {
  if (!data?.matches || data.stale || data.failedLeagues?.length) return false;
  return !data.matches.some((m) => {
    if (m.status === 'live') return true;
    if (m.status !== 'upcoming') return false;
    const wait = Date.parse(m.kickoff) - now;
    return wait <= KICKOFF_LEAD_MS && wait >= -KICKOFF_LATE_MS;
  });
}

/** How long one ESPN day's scores can be reused before asking again. */
export function dayReuseMs(data, now = Date.now()) {
  return isQuietDay(data, now) ? QUIET_DAY_MS : DAY_SHARE_MS;
}
