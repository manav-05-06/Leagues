/**
 * When to suggest installing the app. Not on someone's first look at the site:
 * on their second visit, or right after they follow a team, a player or a
 * match (alerts are the best reason to install, and on iPhone phone alerts
 * only work from the installed app). "Not now" is respected for a month, and
 * after two of them it never asks again. The top bar's Install button stays.
 */

export const NUDGE_KEY = 'matchday-install-nudge';
export const SESSION_KEY = 'matchday-session';
const DAY = 24 * 60 * 60 * 1000;
export const SNOOZE_MS = 30 * DAY;
export const MAX_DISMISSALS = 2;
// Pages where a card over the content would get in the way.
const QUIET_PATHS = ['/tactics', '/replay'];

/** The saved record: { visits, dismissals, dismissedAt }. Never throws. */
export function readNudge(storage) {
  try {
    const saved = JSON.parse(storage?.getItem(NUDGE_KEY) || '{}');
    return {
      visits: Number(saved.visits) || 0,
      dismissals: Number(saved.dismissals) || 0,
      dismissedAt: Number(saved.dismissedAt) || 0,
    };
  } catch {
    return { visits: 0, dismissals: 0, dismissedAt: 0 };
  }
}

export function writeNudge(storage, record) {
  try { storage?.setItem(NUDGE_KEY, JSON.stringify(record)); } catch { /* private mode or full: ask again next time */ }
}

/**
 * Counts this visit once per browser session (a new tab or a relaunch of the
 * app is a new visit; moving between pages isn't). Returns the record.
 */
export function countVisit(local, session) {
  const record = readNudge(local);
  let seen = false;
  try { seen = session?.getItem(SESSION_KEY) === '1'; } catch { /* no sessionStorage */ }
  if (seen) return record;
  try { session?.setItem(SESSION_KEY, '1'); } catch { /* counted anyway */ }
  const next = { ...record, visits: record.visits + 1 };
  writeNudge(local, next);
  return next;
}

/** The record after "Not now" (or closing the browser's own install dialog). */
export function dismissNudge(record, now) {
  return { ...record, dismissals: record.dismissals + 1, dismissedAt: now };
}

/**
 * Why to show the suggestion now: 'follow' (just followed something),
 * 'return' (a returning visitor), or null (don't).
 */
export function nudgeReason({ installState, record, justFollowed = false, now, pathname = '/' }) {
  if (!installState) return null; // installed already, or this browser can't install
  if (QUIET_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  if (record.dismissals >= MAX_DISMISSALS) return null;
  if (record.dismissedAt && now - record.dismissedAt < SNOOZE_MS) return null;
  if (justFollowed) return 'follow';
  if (record.visits >= 2) return 'return';
  return null;
}
