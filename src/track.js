/**
 * Counts how the site is used: shares, installs, follows, match tabs, and the
 * match and team pages opened (src/ui/siteEvents.js lists them all). Events
 * are batched and sent every 15 seconds at most, and when the page is hidden
 * or closed, to api/visits.js, which keeps only per-day totals. Nothing
 * identifies the device. Production only, and never in automated browsers.
 */
import { MAX_EVENTS } from './ui/siteEvents.js';

const FLUSH_MS = 15 * 1000;

/**
 * The queue, with its outside world passed in (so tests can drive it).
 * send(events) delivers one batch; timers are setTimeout/clearTimeout.
 */
export function createTracker({ send, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let queue = [];
  let timer = null;
  let enabled = false;

  const flush = () => {
    if (timer) { clearTimer(timer); timer = null; }
    while (queue.length) send(queue.splice(0, MAX_EVENTS));
  };
  const push = (ev) => {
    if (!enabled) return;
    queue.push(ev);
    if (queue.length >= MAX_EVENTS) flush();
    else if (!timer) timer = setTimer(flush, FLUSH_MS);
  };

  return {
    enable: () => { enabled = true; },
    flush,
    feature: (k) => push({ t: 'feat', k }),
    open: (kind, id, name) => { if (id) push({ t: 'open', kind, id: String(id), name: name || '' }); },
    pending: () => queue.length,
  };
}

function beacon(events) {
  const body = JSON.stringify({ events });
  // text/plain keeps sendBeacon simple (no CORS preflight rules); the server reads it as JSON.
  try {
    if (navigator.sendBeacon?.('/api/visits', new Blob([body], { type: 'text/plain' }))) return;
  } catch { /* fall back to fetch */ }
  fetch('/api/visits', { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'application/json' } }).catch(() => {});
}

const tracker = createTracker({ send: beacon });

/** Count one use of a feature, e.g. trackFeature('share:match'). Names: src/ui/siteEvents.js. */
export const trackFeature = (k) => tracker.feature(k);
/** Count a match or team page being opened. */
export const trackOpen = (kind, id, name) => tracker.open(kind, id, name);

/**
 * Follows of teams, players and matches, seen as the saved lists growing (so
 * every follow button counts without each one knowing about this).
 */
export function watchFollows(store, feature = trackFeature) {
  const sizes = (s) => ({ team: s.followedTeams.length, player: s.followedPlayers.length, match: s.favorites.length });
  let prev = sizes(store.getState());
  return store.subscribe((state) => {
    const next = sizes(state);
    for (const what of ['team', 'player', 'match']) if (next[what] > prev[what]) feature(`follow:${what}`);
    prev = next;
  });
}

export function startTracking({ store, viaShare = false }) {
  if (!import.meta.env.PROD || typeof window === 'undefined' || navigator.webdriver) return;
  tracker.enable();
  if (viaShare) trackFeature('arrive:share');
  if (store) watchFollows(store);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') tracker.flush(); });
  window.addEventListener('pagehide', () => tracker.flush());
}
