/**
 * One server-side push check (api/push/tick.js), kept pure so it can be tested.
 * Reuses the in-app alert rules (ui/alerts.js), so phone notifications say
 * exactly what the in-app toasts say.
 *
 * Every check: compare the previous scoreboard snapshot with the current one,
 * work out each subscriber's alerts from their followed teams, starred matches
 * and alert preferences, and return the next snapshot to store.
 */
import { matchAlerts, isWatched, SOON_MINUTES } from './alerts.js';
import { espnDayKeyAt } from '../espn/dates.js';

/** Most alert keys remembered as already sent (oldest dropped first). */
export const FIRED_LIMIT = 2000;

const toSet = (list) => new Set((Array.isArray(list) ? list : []).map(String));

/** A subscriber's watch list in the shape ui/alerts.js expects. */
export function watchOf(sub) {
  return { teamIds: toSet(sub?.teamIds), matchIds: toSet(sub?.matchIds) };
}

/**
 * @param subs     [{ id, teamIds, matchIds, prefs }]
 * @param state    { prev: match[] | null, fired: string[] } from the last check
 * @param next     today's matches (mapEvent shape)
 * @param now      ms timestamp
 * @returns {{ sends: [{ subId, alert }], state: { prev, fired } }}
 */
export function planPushTick({ subs = [], state = {}, next = [], now = Date.now() }) {
  const fired = new Set(state.fired || []);
  const watches = subs.map((s) => ({ sub: s, watch: watchOf(s) }));
  const sends = [];
  const newKeys = new Set();

  for (const { sub, watch } of watches) {
    const alerts = matchAlerts({ prev: state.prev || null, next, watch, prefs: sub.prefs, now, fired });
    for (const alert of alerts) {
      sends.push({ subId: sub.id, alert });
      newKeys.add(alert.key);
    }
  }

  // Keep only matches someone watches: the snapshot stays small.
  const watchedNext = next.filter((m) => watches.some(({ watch }) => isWatched(m, watch)));
  const firedList = [...fired, ...newKeys];
  return {
    sends,
    state: { prev: watchedNext, fired: firedList.slice(-FIRED_LIMIT) },
  };
}

/** The notification payload the service worker shows (public/sw.js 'push'). */
export function pushPayload(alert) {
  return {
    title: alert.title,
    body: alert.body || '',
    tag: alert.key,
    url: `/match/${alert.matchId}`,
    kind: alert.kind,
  };
}

/**
 * Cleans a subscription request from a phone. Returns null when it isn't valid.
 * Limits keep one record small (Redis free tier, and no abuse via huge lists).
 */
/**
 * Is this a browser push service's address? Only those are accepted, so the
 * server never sends requests to an address someone made up.
 * Chrome, Edge (Chromium), Samsung, Opera, Brave: fcm.googleapis.com;
 * Safari: *.push.apple.com; Firefox: *.push.services.mozilla.com;
 * older Edge/Windows: *.notify.windows.com.
 */
export function isPushServiceEndpoint(endpoint) {
  let url;
  try { url = new URL(endpoint); } catch { return false; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return host === 'fcm.googleapis.com'
    || host === 'android.googleapis.com'
    || host.endsWith('.push.apple.com')
    || host === 'push.services.mozilla.com'
    || host.endsWith('.push.services.mozilla.com')
    || host.endsWith('.notify.windows.com');
}

export function sanitizeSubscription(body) {
  const sub = body?.subscription;
  const endpoint = sub?.endpoint;
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || !isPushServiceEndpoint(endpoint)) return null;
  const p256dh = sub?.keys?.p256dh;
  const auth = sub?.keys?.auth;
  const b64url = /^[A-Za-z0-9_-]+={0,2}$/;
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || !b64url.test(p256dh) || !b64url.test(auth)
    || p256dh.length > 200 || auth.length > 100) return null;
  const ids = (list, max) => [...toSet(list)].filter((id) => /^\d{1,12}$/.test(id)).slice(0, max);
  const prefs = {};
  for (const k of ['soon', 'kickoff', 'goals', 'redCards', 'fullTime']) prefs[k] = body?.prefs?.[k] !== false;
  return {
    subscription: { endpoint, keys: { p256dh, auth } },
    teamIds: ids(body?.teamIds, 50),
    matchIds: ids(body?.matchIds, 200),
    prefs,
  };
}

const HOUR_MS = 60 * 60 * 1000;

/**
 * ESPN's days a push check needs (ESPN days run on US Eastern time): the
 * current one, the one a late game still in play kicked off on (up to 6 hours
 * back), and the one a match starting soon is on (the next hour or so).
 */
export function pushDayKeys(now = new Date()) {
  const t = new Date(now).getTime();
  const times = [t - 6 * HOUR_MS, t, t + (SOON_MINUTES + 45) * 60 * 1000];
  return [...new Set(times.map(espnDayKeyAt))].sort();
}

/**
 * Where the site's shared scores cache lives, for a push check running on
 * Vercel: the production address in production, else the host it was called on.
 */
export function cacheOrigin(env = {}, headers = {}) {
  if (env.VERCEL_ENV === 'production' && env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  const host = headers['x-forwarded-host'] || headers.host;
  if (!host || !/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return null;
  const proto = headers['x-forwarded-proto'] === 'http' || /^localhost(:|$)/.test(host) ? 'http' : 'https';
  return `${proto}://${host}`;
}
