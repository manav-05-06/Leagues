// What to do when part of the app fails to load or render.
//
// The common case is a deploy: someone still has the old page open, clicks a
// match, and the browser asks for a code file (e.g. MatchDetailModal-abc123.js)
// that the new deploy no longer serves. Reloading fetches the new files and
// fixes it. Anything else is a real bug, and reloading in a loop would not help.

export const RELOAD_KEY = 'ma:chunk-reload-at';
// One automatic reload per this window, so a file that is truly missing can't
// make the page reload forever.
export const RELOAD_GUARD_MS = 30_000;

const CHUNK_ERROR_PATTERNS = [
  /Failed to fetch dynamically imported module/i, // Chrome, Edge
  /error loading dynamically imported module/i, // Firefox
  /Importing a module script failed/i, // Safari
  /Unable to preload CSS/i, // Vite, missing CSS file
  /Loading (CSS )?chunk [\w-]+ failed/i,
];

/** True when the error means a code file could not be downloaded. */
export function isChunkLoadError(error) {
  if (!error) return false;
  if (error.name === 'ChunkLoadError') return true;
  const message = String(error.message ?? error);
  return CHUNK_ERROR_PATTERNS.some((re) => re.test(message));
}

/** True when no automatic reload happened in the last RELOAD_GUARD_MS. */
export function canAutoReload(now, lastReloadAt) {
  const last = Number(lastReloadAt);
  if (!Number.isFinite(last) || last <= 0) return true;
  return now - last > RELOAD_GUARD_MS;
}

/**
 * Reloads the page once to pick up a new deploy. Returns false (and does
 * nothing) if it already did so recently; the caller then shows an error.
 */
export function reloadForNewVersion(storage = globalThis.sessionStorage, location = globalThis.location) {
  let last = null;
  try { last = storage?.getItem(RELOAD_KEY); } catch { /* storage blocked */ }
  const now = Date.now();
  if (!canAutoReload(now, last)) return false;
  // Without a working guard a missing file would reload forever: don't risk it.
  try { storage.setItem(RELOAD_KEY, String(now)); } catch { return false; }
  location?.reload();
  return true;
}
