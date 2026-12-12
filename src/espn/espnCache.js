// Rules for the shared ESPN cache (api/espn.js on Vercel): which ESPN
// addresses it may fetch, how long each kind of answer may be shared, and how
// season-long scoreboards are trimmed to fit a function response.

const MIN = 60;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const HOSTS = {
  'site.api.espn.com': /^\/apis\/(site\/v2\/sports\/soccer|v2\/sports\/soccer|common\/v3\/sports\/soccer|search\/v2)(\/|$|\?)/,
  'sports.core.api.espn.com': /^\/v2\/sports\/soccer\//,
};

/**
 * The ESPN address to fetch, as a canonical https URL string, or null when it
 * isn't one the cache serves (any other host, path or scheme).
 */
export function allowedEspnUrl(raw) {
  let u;
  try {
    u = new URL(String(raw ?? '').replace(/^http:\/\//, 'https://'));
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  const path = HOSTS[u.hostname];
  if (!path || !path.test(u.pathname)) return null;
  if (u.pathname.includes('..')) return null;
  u.hash = '';
  return u.toString();
}

/**
 * How long one ESPN answer may be served from the shared cache.
 * @param url canonical ESPN URL
 * @param status upstream HTTP status
 * @param text response body (to spot a match in play)
 * @returns {{ sMaxAge: number, swr: number }}
 */
export function espnCachePolicy(url, status, text = '') {
  if (status === 404 || status === 400) return { sMaxAge: 10 * MIN, swr: HOUR };
  const live = /"state"\s*:\s*"in"/.test(text);
  if (live) return { sMaxAge: 30, swr: 30 };
  const { pathname: p, searchParams: q } = new URL(url);
  if (p.endsWith('/summary')) {
    // A match over: final. Before kick-off: line-ups and news still come in.
    return /"state"\s*:\s*"post"/.test(text) ? { sMaxAge: HOUR, swr: DAY } : { sMaxAge: 2 * MIN, swr: 10 * MIN };
  }
  if (p.endsWith('/standings')) return { sMaxAge: MIN, swr: 5 * MIN };
  if (p.endsWith('/scoreboard')) return /^\d{4}$/.test(q.get('dates') || '') ? { sMaxAge: 10 * MIN, swr: HOUR } : { sMaxAge: 2 * MIN, swr: 5 * MIN };
  // One match, and one player's numbers in it (the player page): final once it's over.
  if (/\/scoreboard\/\d+$/.test(p)) return /"state"\s*:\s*"post"/.test(text) ? { sMaxAge: HOUR, swr: DAY } : { sMaxAge: 2 * MIN, swr: 10 * MIN };
  if (/\/roster\/\d+\/statistics\/\d+$/.test(p)) return { sMaxAge: 30 * MIN, swr: DAY };
  if (p.endsWith('/schedule')) return { sMaxAge: 5 * MIN, swr: HOUR };
  if (p.startsWith('/apis/search/')) return { sMaxAge: DAY, swr: 7 * DAY };
  // A player's numbers and matches from seasons well over: they don't change,
  // and a player page adds up every one of them.
  const past = p.match(/\/seasons\/(\d{4})\/(?:types\/\d+\/(?:teams\/\d+\/)?athletes\/\d+\/statistics\/\d+|athletes\/\d+\/eventlog)$/);
  if (past && Number(past[1]) < new Date().getUTCFullYear() - 1) return { sMaxAge: DAY, swr: 7 * DAY };
  if (/\/(roster|statistics|leaders)$/.test(p) || p.includes('/athletes/')) return { sMaxAge: 30 * MIN, swr: DAY };
  if (p.startsWith('/v2/sports/soccer/')) return { sMaxAge: DAY, swr: 7 * DAY }; // core: team and player records
  return { sMaxAge: 5 * MIN, swr: HOUR };
}

/**
 * A season of matches (scoreboard?dates=YYYY) is ~4 MB, mostly web links and
 * extras the site never shows; a function may only answer 4.5 MB. Drops those
 * fields (match pages read broadcasts from the match summary, not here).
 * Anything else is returned untouched.
 */
export function trimEspnBody(url, data) {
  const { pathname } = new URL(url);
  if (!pathname.endsWith('/scoreboard') || !Array.isArray(data?.events)) return data;
  for (const e of data.events) {
    delete e.links;
    for (const c of e.competitions || []) {
      delete c.odds;
      delete c.geoBroadcasts;
      delete c.headlines;
      for (const t of c.competitors || []) {
        if (t.team) delete t.team.links;
      }
    }
  }
  return data;
}

export function cacheControlHeader({ sMaxAge, swr }) {
  return `public, max-age=0, s-maxage=${sMaxAge}, stale-while-revalidate=${swr}`;
}
