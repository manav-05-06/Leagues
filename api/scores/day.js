// GET /api/scores/day?date=YYYYMMDD: one day's matches across every covered
// competition, fetched from ESPN here and cached on Vercel's CDN for everyone.
// The site asks this instead of 25 ESPN scoreboards per visitor (see
// fetchDayMatches in src/espn/matches.js), so visitors' networks never get
// rate-limited by ESPN, and ESPN sees a few requests however busy the site is.
import { fetchDayMatchesFromEspn } from '../../src/espn/matches.js';
import { validDayKey, dayCachePolicy, cacheControlHeader } from '../../src/espn/scoresCache.js';

// Per warm instance: the last answer per day, so CDN misses (other regions,
// expiry) and ESPN refusals don't each turn into 25 ESPN requests.
const memo = new Map();
const MEMO_MAX = 40;
// While ESPN is failing, answer from memory for this long before trying again.
const FAIL_HOLD_MS = 30 * 1000;

// On every answer from this function: the app only trusts JSON that has it.
const CACHE_MARK = 'X-Matchday-Cache';

export const scoresDeps = { fetchDay: fetchDayMatchesFromEspn, now: () => new Date() };

function remember(key, entry) {
  memo.delete(key);
  memo.set(key, entry);
  while (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value);
}

export function clearScoresMemo() {
  memo.clear();
}

export default async function handler(req, res) {
  res.setHeader(CACHE_MARK, 'day');
  const key = validDayKey(req.query?.date);
  if (!key) {
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
    return res.status(400).json({ error: 'Give the day as ?date=YYYYMMDD' });
  }

  const now = scoresDeps.now();
  const nowMs = now.getTime();
  const held = memo.get(key);
  if (held && nowMs < held.until) {
    res.setHeader('Cache-Control', held.cacheControl);
    return res.status(held.status).json(held.body);
  }

  try {
    const data = await scoresDeps.fetchDay(key);
    const policy = dayCachePolicy(data, key, now);
    const cacheControl = cacheControlHeader(policy);
    const body = { matches: data.matches, failedLeagues: data.failedLeagues, fetchedAt: now.toISOString() };
    remember(key, { status: 200, body, cacheControl, until: nowMs + policy.sMaxAge * 1000 });
    res.setHeader('Cache-Control', cacheControl);
    return res.status(200).json(body);
  } catch (err) {
    // Every competition failed. Keep serving the last good copy if there is
    // one (marked stale); otherwise say why, and hold off ESPN for a bit.
    const blocked = Boolean(err?.blocked);
    const cacheControl = 'public, max-age=0, s-maxage=15';
    if (held?.status === 200) {
      const body = { ...held.body, stale: true };
      remember(key, { ...held, body, cacheControl, until: nowMs + FAIL_HOLD_MS });
      res.setHeader('Cache-Control', cacheControl);
      return res.status(200).json(body);
    }
    const body = { error: err?.message || 'Couldn’t reach the scores provider.', blocked };
    remember(key, { status: 503, body, cacheControl, until: nowMs + FAIL_HOLD_MS });
    res.setHeader('Cache-Control', cacheControl);
    return res.status(503).json(body);
  }
}
