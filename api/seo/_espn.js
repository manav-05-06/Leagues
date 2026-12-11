// ESPN for the server pages: search-engine pages (page.js), share images
// (og.js) and sitemaps (sitemap.js). They ask the site's shared ESPN cache
// (/api/espn, on Vercel's CDN), the same cached answers visitors get, instead
// of ESPN itself: a crawler walking thousands of match and team pages then
// costs ESPN next to nothing, and while ESPN refuses, the cache holds that
// answer for everyone instead of each page asking again. ESPN is asked
// directly only where the cache can't be reached at all (a local run with no
// site address, a preview deployment behind Vercel's login).
import { allowedEspnUrl } from '../../src/espn/espnCache.js';
import { isCacheAnswer, noCacheHere } from '../../src/espn/http.js';
import { cacheOrigin } from '../../src/ui/pushTick.js';

const USER_AGENT = 'LeaguesMatchAnalytics/1.0 (Educational open analytics platform)';

// Indirection so tests can answer instead of the network.
export const seoEspnDeps = {
  fetch: (...a) => globalThis.fetch(...a),
  env: () => process.env,
};

async function read(res) {
  const data = res.ok ? await res.json() : null;
  return { status: res.status, ok: res.ok, data };
}

/**
 * GET one ESPN API address for a server page, once (no retries: asking again
 * while ESPN refuses only extends the block).
 * @param url an ESPN API address the shared cache serves (see allowedEspnUrl)
 * @param req the incoming request: its host is where the cache is, outside production
 * @returns {Promise<{ status: number, ok: boolean, data: any }>} data is the JSON of a 2xx answer, else null
 * @throws on a timeout, no connection, or the cache itself failing (ESPN is not asked then)
 */
export async function espnGet(url, { req, timeoutMs = 4500 } = {}) {
  const target = allowedEspnUrl(url);
  if (!target) throw new Error(`Not an ESPN address the shared cache serves: ${url}`);

  const origin = cacheOrigin(seoEspnDeps.env(), req?.headers || {});
  if (origin) {
    const res = await seoEspnDeps.fetch(`${origin}/api/espn?url=${encodeURIComponent(target)}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (isCacheAnswer(res)) return read(res);
    // 401/403 unmarked: a preview behind Vercel's login, which this server can't pass.
    const unreachable = noCacheHere(res) || res.status === 401 || res.status === 403;
    if (!unreachable) throw new Error(`The site's ESPN cache failed (HTTP ${res.status})`);
  }

  const res = await seoEspnDeps.fetch(target, {
    headers: { accept: 'application/json', 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
  });
  return read(res);
}
