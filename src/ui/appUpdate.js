/**
 * When an installed app that was resumed from the background may reload into
 * a new version (see registerServiceWorker in src/pwa.js). Pure, so it can be
 * tested.
 */

/** How long after coming back to the app a reload still feels like "opening" it. */
export const RESUME_WINDOW_MS = 10 * 1000;
/** Least time between two update checks. */
export const CHECK_EVERY_MS = 5 * 60 * 1000;

// Pages with work that isn't saved automatically: never reload under them.
const UNSAFE_PATHS = [/^\/tactics(\/|$)/];

/**
 * @param msSinceResume  ms since the app last came to the front (Infinity if unknown)
 * @param pathname       current route
 * @returns true to reload into the new version now; false to wait for the next resume
 */
export function shouldReloadNow({ msSinceResume, pathname = '/' }) {
  if (UNSAFE_PATHS.some((re) => re.test(pathname))) return false;
  return msSinceResume >= 0 && msSinceResume <= RESUME_WINDOW_MS;
}

/** True when it's been long enough since the last update check. */
export function shouldCheck({ now, lastCheck }) {
  return !lastCheck || now - lastCheck >= CHECK_EVERY_MS;
}
