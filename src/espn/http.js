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

// Set once the site's ESPN cache turns out not to be there (the Vite dev
// server answers /api/* with the app's page): then go to ESPN directly.
let cacheMissing = false;

/** For tests. */
export function resetEspnCacheProbe() {
  cacheMissing = false;
}

/**
 * fetch() for an ESPN API address. In the browser it goes through the site's
 * shared cache (/api/espn, on Vercel), so visitors don't each hit ESPN, which
 * gets their network rate-limited. Same Response as fetch: status, ok,
 * json(). Where there is no cache (dev server) it asks ESPN directly; on the
 * server it always does.
 */
export async function espnFetch(url) {
  const target = httpsUrl(url);
  if (typeof window === 'undefined' || cacheMissing) return fetch(target);
  let res;
  try {
    res = await fetch(`/api/espn?url=${encodeURIComponent(target)}`);
  } catch {
    return fetch(target);
  }
  if (isCacheAnswer(res)) return res;
  cacheMissing = true;
  return fetch(target);
}
