// Small helpers shared by the ESPN modules.
// ESPN's public soccer API; src/api.js re-exports everything here.

/** ESPN core links come as http://; the browser blocks those on an https page. */
export function httpsUrl(url) {
  return String(url || '').replace(/^http:\/\//, 'https://');
}

/** Run `fn` over `items` with at most `limit` at once; failed items become null. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try { out[i] = await fn(items[i], i); } catch { out[i] = null; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/**
 * True for an answer from the site's ESPN cache: the functions mark every
 * answer (X-Matchday-Cache). Anything else, like the dev server's page or
 * another service's JSON 404, means the cache isn't there.
 */
export function isCacheAnswer(res) {
  return Boolean(res?.headers?.get('x-matchday-cache'))
    && (res.headers.get('content-type') || '').includes('application/json');
}

/**
 * True when an unmarked answer means this host has no ESPN cache at all, so
 * asking ESPN directly is the only way: the app's own page served for /api/*
 * (a static preview), or "not found" (no such function here). A cache that is
 * there but failing (a timeout, a 5xx, Vercel's own 429) is not this: going
 * round it would send every visitor's requests to ESPN at the worst moment.
 */
export function noCacheHere(res) {
  if (!res || isCacheAnswer(res)) return false;
  if (res.status === 404) return true;
  return res.ok && (res.headers?.get('content-type') || '').includes('text/html');
}

/** The answer when the site's cache is there but failing: like its own 503. */
export const CACHE_DOWN_MESSAGE = 'The scores service isn\u2019t answering right now. Please try again in a minute.';
function cacheDownResponse(status) {
  return new Response(JSON.stringify({ error: CACHE_DOWN_MESSAGE, blocked: false, status }), {
    status: 503,
    headers: { 'content-type': 'application/json' },
  });
}

// Set once the site's ESPN cache turns out not to be there (a static preview
// answers /api/* with the app's page): then go to ESPN directly.
let cacheMissing = false;

/** For tests. */
export function resetEspnCacheProbe() {
  cacheMissing = false;
}

/**
 * fetch() for an ESPN API address. In the browser it goes through the site's
 * shared cache (/api/espn, on Vercel), so visitors don't each hit ESPN, which
 * gets their network rate-limited. Same Response as fetch: status, ok,
 * json(). Where there is no cache (a static preview) it asks ESPN directly; on
 * the server it always does. When the cache is there but failing, the answer
 * is a 503 (and a network failure throws, as fetch does): never ESPN directly.
 */
export async function espnFetch(url) {
  const target = httpsUrl(url);
  if (typeof window === 'undefined' || cacheMissing) return fetch(target);
  const res = await fetch(`/api/espn?url=${encodeURIComponent(target)}`);
  if (isCacheAnswer(res)) return res;
  if (!noCacheHere(res)) return cacheDownResponse(res.status);
  cacheMissing = true;
  return fetch(target);
}
