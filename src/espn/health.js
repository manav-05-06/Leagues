// The health check's rules (api/health.js), kept pure so they can be tested.
// "Healthy" means visitors are getting fresh scores: the shared caches answer
// and what they serve came from ESPN recently, not a held copy while ESPN fails.
import { espnDayKeyAt } from './dates.js';

/** Older than this, today's scores count as stuck even if the cache answers. */
export const DAY_MAX_AGE_MIN = 20;

const CACHE_MARK = 'x-matchday-cache';
const header = (headers, name) => (typeof headers?.get === 'function' ? headers.get(name) : headers?.[name]) || null;

/** The ESPN day to check now (ESPN's days run on US Eastern time). */
export function healthDayKey(now = new Date()) {
  return espnDayKeyAt(now);
}

/** A table every season has: the Premier League's, for the season under way. */
export function healthTableUrl(now = new Date()) {
  const d = new Date(now);
  const season = d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return `https://site.api.espn.com/apis/v2/sports/soccer/eng.1/standings?season=${season}`;
}

/**
 * Today's scores from /api/scores/day.
 * @returns {{ name, ok, detail }}
 */
export function judgeDay({ status, headers, body }, now = new Date()) {
  const name = 'scores';
  if (!header(headers, CACHE_MARK)) return { name, ok: false, detail: `No answer from the scores cache (HTTP ${status})` };
  if (status !== 200 || !Array.isArray(body?.matches)) {
    return { name, ok: false, detail: body?.blocked ? 'ESPN is refusing the site' : `Scores cache failed (HTTP ${status}): ${body?.error || 'no matches list'}` };
  }
  if (body.stale) return { name, ok: false, detail: `ESPN is failing; serving scores from ${body.fetchedAt || 'earlier'}` };
  const age = (new Date(now).getTime() - Date.parse(body.fetchedAt)) / 60000;
  if (!Number.isFinite(age)) return { name, ok: false, detail: 'Scores have no fetch time' };
  if (age > DAY_MAX_AGE_MIN) return { name, ok: false, detail: `Scores are ${Math.round(age)} min old` };
  const failed = (body.failedLeagues || []).length;
  // A few competitions failing is ordinary (ESPN hiccups); most failing is not.
  if (failed >= 10) return { name, ok: false, detail: `${failed} competitions failed to load` };
  return { name, ok: true, detail: `${body.matches.length} matches, ${Math.max(0, Math.round(age))} min old${failed ? `, ${failed} competitions failed` : ''}` };
}

/**
 * A league table from /api/espn (the cache for everything else).
 * @returns {{ name, ok, detail }}
 */
export function judgeEspn({ status, headers, body }) {
  const name = 'espn';
  if (!header(headers, CACHE_MARK)) return { name, ok: false, detail: `No answer from the ESPN cache (HTTP ${status})` };
  if (status !== 200) return { name, ok: false, detail: body?.blocked ? 'ESPN is refusing the site' : `ESPN cache failed (HTTP ${status})` };
  if (header(headers, 'x-espn-cache') === 'stale') return { name, ok: false, detail: 'ESPN is failing; serving an older copy' };
  if (!Array.isArray(body?.children) && !body?.standings) return { name, ok: false, detail: 'Table answer has no standings' };
  return { name, ok: true, detail: 'Table loads' };
}
