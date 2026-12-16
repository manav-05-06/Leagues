// Counting visits and how the site is used, without identifying anyone.
// Redis only ever holds per-day totals: no device ID, IP address or page
// address. (One function for all of it: Vercel's free plan allows 12.)
//
//   POST { first, source }   a device opened the site today (at most once a
//                            day per device; `first` on its first visit ever;
//                            `source` from src/ui/trafficSource.js). See src/visitCount.js.
//   POST { events: [...] }   a batch of uses: shares, installs, follows, match
//                            tabs, match and team pages opened (src/ui/siteEvents.js,
//                            sent by src/track.js).
//   GET  ?days=30&range=30   with "Authorization: Bearer <STATS_SECRET>" (or ?key=):
//        { devicesAllTime, today, days: [{ day, active, new }],
//          breakdown: { range, sources, features, top: { match, team }, pushSubscribers } }
import crypto from 'node:crypto';
import { redis, redisPipeline, jsonBody, SUBS_KEY } from './push/_lib.js';
import { SOURCES } from '../src/ui/trafficSource.js';
import { cleanEvents, OPEN_KINDS } from '../src/ui/siteEvents.js';

export const TOTAL_KEY = 'visits:devices';
export const NAMES_KEY = 'visits:names';
export const dayKey = (kind, day) => `visits:${kind}:${day}`;
const KEEP_DAYS_S = 400 * 24 * 60 * 60;
// A college's Wi-Fi or a mobile network can put hundreds of people behind one
// address. More than this from one in a day is more likely a script.
export const PER_IP_DAILY_LIMIT = 500;
export const PER_IP_DAILY_EVENT_BATCHES = 2000;
const TOP_N = 10;

export const visitDeps = { now: () => new Date() };

export const utcDay = (date) => date.toISOString().slice(0, 10);

/** Only this site's own pages may count (another site's visitors can't inflate it). */
export function sameSite(req) {
  const origin = req.headers?.origin;
  const host = req.headers?.['x-forwarded-host'] || req.headers?.host;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function allowedToRead(req) {
  const secret = process.env.STATS_SECRET;
  if (!secret) return false;
  const given = req.query?.key || String(req.headers?.authorization || '').replace(/^Bearer /, '');
  const a = Buffer.from(String(given));
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Over today's limit for this network? Keeps only a hash of the IP and day, for one day. */
async function overLimit(req, day, bucket, limit) {
  const ip = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  if (!ip) return false;
  const salt = process.env.STATS_SECRET || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  const hash = crypto.createHash('sha256').update(`${salt}|${day}|${ip}`).digest('base64url').slice(0, 22);
  const key = `visits:${bucket}:${hash}`;
  const n = Number(await redis('INCR', key));
  if (n === 1) await redis('EXPIRE', key, 24 * 60 * 60);
  return n > limit;
}

async function countVisit(req, res, body, day) {
  if (await overLimit(req, day, 'ip', PER_IP_DAILY_LIMIT)) return res.status(202).json({ ok: true, counted: false });
  const commands = [
    ['INCR', dayKey('active', day)],
    ['EXPIRE', dayKey('active', day), KEEP_DAYS_S],
  ];
  if (body?.first === true) {
    commands.push(['INCR', TOTAL_KEY], ['INCR', dayKey('new', day)], ['EXPIRE', dayKey('new', day), KEEP_DAYS_S]);
  }
  if (SOURCES.includes(body?.source)) {
    commands.push(['HINCRBY', dayKey('src', day), body.source, 1], ['EXPIRE', dayKey('src', day), KEEP_DAYS_S]);
  }
  await redisPipeline(commands);
  return res.status(200).json({ ok: true, counted: true });
}

async function countEvents(req, res, body, day) {
  const { features, opens } = cleanEvents(body.events);
  if (!Object.keys(features).length && !opens.length) return res.status(200).json({ ok: true, counted: 0 });
  if (await overLimit(req, day, 'ev', PER_IP_DAILY_EVENT_BATCHES)) return res.status(202).json({ ok: true, counted: 0 });
  const commands = [];
  const featKey = dayKey('feat', day);
  for (const [k, n] of Object.entries(features)) commands.push(['HINCRBY', featKey, k, n]);
  if (Object.keys(features).length) commands.push(['EXPIRE', featKey, KEEP_DAYS_S]);
  const touched = new Set();
  for (const o of opens) {
    const key = dayKey(`open:${o.kind}`, day);
    commands.push(['ZINCRBY', key, o.count, o.id]);
    if (o.name) commands.push(['HSET', NAMES_KEY, `${o.kind}:${o.id}`, o.name]);
    touched.add(key);
  }
  for (const key of touched) commands.push(['EXPIRE', key, KEEP_DAYS_S]);
  await redisPipeline(commands);
  return res.status(200).json({ ok: true, counted: Object.values(features).reduce((s, n) => s + n, 0) + opens.length });
}

async function count(req, res) {
  if (!sameSite(req)) return res.status(403).json({ error: 'Not from this site' });
  const body = await jsonBody(req, 16000);
  const day = utcDay(visitDeps.now());
  if (Array.isArray(body?.events)) return countEvents(req, res, body, day);
  return countVisit(req, res, body, day);
}

/* ---------- reading ---------- */

const num = (v) => Number(v) || 0;

/** Upstash returns HGETALL as [field, value, field, value…]. */
function addPairs(into, flat) {
  for (let i = 0; i + 1 < (flat?.length || 0); i += 2) into[flat[i]] = (into[flat[i]] || 0) + num(flat[i + 1]);
  return into;
}

function lastDays(today, n) {
  return Array.from({ length: n }, (_, i) => utcDay(new Date(today.getTime() - i * 86400000)));
}

async function stats(req, res) {
  if (!allowedToRead(req)) return res.status(401).json({ error: 'Add ?key=<STATS_SECRET>' });
  const clamp = (v, def, max) => Math.min(Math.max(Number(v) || def, 1), max);
  const n = clamp(req.query?.days, 30, 400);
  const range = clamp(req.query?.range, 30, 90);
  const today = visitDeps.now();
  const days = lastDays(today, n);
  const rangeDays = lastDays(today, range);
  const tmp = (kind) => `visits:tmp:${kind}:${crypto.randomBytes(6).toString('hex')}`;
  const unions = OPEN_KINDS.map((kind) => ({ kind, key: tmp(kind) }));

  const commands = [
    ['MGET', TOTAL_KEY, ...days.flatMap((d) => [dayKey('active', d), dayKey('new', d)])],
    ['HLEN', SUBS_KEY],
    ...rangeDays.map((d) => ['HGETALL', dayKey('src', d)]),
    ...rangeDays.map((d) => ['HGETALL', dayKey('feat', d)]),
    ...unions.flatMap(({ kind, key }) => [
      ['ZUNIONSTORE', key, rangeDays.length, ...rangeDays.map((d) => dayKey(`open:${kind}`, d))],
      ['EXPIRE', key, 60],
      ['ZREVRANGE', key, 0, TOP_N - 1, 'WITHSCORES'],
    ]),
  ];
  const out = await redisPipeline(commands);

  const values = out[0] || [];
  const rows = days.map((day, i) => ({ day, active: num(values[1 + 2 * i]), new: num(values[2 + 2 * i]) }));
  let at = 2;
  const sources = {};
  for (let i = 0; i < range; i += 1) addPairs(sources, out[at + i]);
  at += range;
  const features = {};
  for (let i = 0; i < range; i += 1) addPairs(features, out[at + i]);
  at += range;

  const top = {};
  const members = [];
  unions.forEach(({ kind }, u) => {
    const flat = out[at + u * 3 + 2] || [];
    top[kind] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) {
      top[kind].push({ id: String(flat[i]), name: '', count: num(flat[i + 1]) });
      members.push(`${kind}:${flat[i]}`);
    }
  });
  if (members.length) {
    const names = await redis('HMGET', NAMES_KEY, ...members);
    let j = 0;
    for (const kind of OPEN_KINDS) for (const item of top[kind]) item.name = names?.[j++] || '';
  }

  return res.status(200).json({
    devicesAllTime: num(values[0]),
    today: rows[0],
    note: 'Days are UTC. "active": devices that opened the site that day. "new": first visit ever on that device. A device whose site data was cleared, or a private window, counts as new.',
    days: rows,
    breakdown: { range, sources, features, top, pushSubscribers: num(out[1]) },
  });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'POST') return await count(req, res);
    if (req.method === 'GET') return await stats(req, res);
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('[visits]', err.message);
    // Not set up (no Redis): the site works the same, it just isn't counting.
    return res.status(err.status || 503).json({ error: err.status ? err.message : 'Counting is not available' });
  }
}
