// Counting devices, without identifying any of them.
//   POST { first: true|false }  -> a device opened the site today (sent at
//        most once a day per device; `first` on its very first visit).
//        See src/visitCount.js. Redis only ever holds totals: no device ID,
//        IP address or page is stored.
//   GET  ?key=<STATS_SECRET> (or "Authorization: Bearer <STATS_SECRET>")
//        -> { devicesAllTime, today, days: [{ day, active, new }] }
import crypto from 'node:crypto';
import { redis, jsonBody } from './push/_lib.js';

export const TOTAL_KEY = 'visits:devices';
const dayKey = (kind, day) => `visits:${kind}:${day}`;
const KEEP_DAYS_S = 400 * 24 * 60 * 60;
// More than this from one network in a day is someone refreshing or scripting.
export const PER_IP_DAILY_LIMIT = 30;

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

function allowedToRead(req) {
  const secret = process.env.STATS_SECRET;
  if (!secret) return false;
  const given = req.query?.key || String(req.headers?.authorization || '').replace(/^Bearer /, '');
  const a = Buffer.from(String(given));
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Over today's limit for this network? Keeps only a hash of the IP and day, for one day. */
async function overLimit(req, day) {
  const ip = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  if (!ip) return false;
  const salt = process.env.STATS_SECRET || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  const hash = crypto.createHash('sha256').update(`${salt}|${day}|${ip}`).digest('base64url').slice(0, 22);
  const key = `visits:ip:${hash}`;
  const n = Number(await redis('INCR', key));
  if (n === 1) await redis('EXPIRE', key, 24 * 60 * 60);
  return n > PER_IP_DAILY_LIMIT;
}

async function count(req, res) {
  if (!sameSite(req)) return res.status(403).json({ error: 'Not from this site' });
  const body = await jsonBody(req, 200);
  const first = body?.first === true;
  const day = utcDay(visitDeps.now());
  if (await overLimit(req, day)) return res.status(202).json({ ok: true, counted: false });

  await redis('INCR', dayKey('active', day));
  await redis('EXPIRE', dayKey('active', day), KEEP_DAYS_S);
  if (first) {
    await redis('INCR', TOTAL_KEY);
    await redis('INCR', dayKey('new', day));
    await redis('EXPIRE', dayKey('new', day), KEEP_DAYS_S);
  }
  return res.status(200).json({ ok: true, counted: true });
}

async function stats(req, res) {
  if (!allowedToRead(req)) return res.status(401).json({ error: 'Add ?key=<STATS_SECRET>' });
  const n = Math.min(Math.max(Number(req.query?.days) || 30, 1), 400);
  const today = visitDeps.now();
  const days = [];
  for (let i = 0; i < n; i += 1) days.push(utcDay(new Date(today.getTime() - i * 86400000)));
  const values = await redis('MGET', TOTAL_KEY, ...days.flatMap((d) => [dayKey('active', d), dayKey('new', d)]));
  const num = (v) => Number(v) || 0;
  const rows = days.map((day, i) => ({ day, active: num(values[1 + 2 * i]), new: num(values[2 + 2 * i]) }));
  return res.status(200).json({
    devicesAllTime: num(values[0]),
    today: rows[0],
    note: 'Days are UTC. "active": devices that opened the site that day. "new": first visit ever on that device. A device whose site data was cleared, or a private window, counts as new.',
    days: rows,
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
