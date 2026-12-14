// Shared helpers for the push functions. Files starting with "_" in api/ are
// not turned into functions by Vercel.
import crypto from 'node:crypto';

/* ---------- Upstash Redis over its REST API (no client library needed) ---------- */

function redisConfig() {
  // Upstash's own names, or the ones Vercel's Upstash/KV integration sets.
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

/** Runs one Redis command, e.g. redis('HSET', 'key', 'field', 'value'). */
export async function redis(...command) {
  const cfg = redisConfig();
  if (!cfg) throw new Error('Redis is not configured (UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN)');
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(`Redis ${command[0]} failed: ${data.error || res.status}`);
  return data.result;
}

/**
 * Runs several Redis commands in one request (Upstash's /pipeline), e.g.
 * redisPipeline([['INCR', 'a'], ['EXPIRE', 'a', 60]]). Resolves to their results, in order.
 */
export async function redisPipeline(commands) {
  if (!commands.length) return [];
  const cfg = redisConfig();
  if (!cfg) throw new Error('Redis is not configured (UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN)');
  const res = await fetch(`${cfg.url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(data)) throw new Error(`Redis pipeline failed: ${res.status}`);
  return data.map((d, i) => {
    if (d?.error) throw new Error(`Redis ${commands[i][0]} failed: ${d.error}`);
    return d?.result;
  });
}

/**
 * Over today's limit for this network? Keeps only a salted hash of the IP and
 * the day, for one day (same scheme as api/visits.js).
 */
export async function overDailyLimit(req, bucket, limit) {
  const ip = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  if (!ip) return false;
  const day = new Date().toISOString().slice(0, 10);
  const salt = process.env.STATS_SECRET || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  const hash = crypto.createHash('sha256').update(`${salt}|${day}|${ip}`).digest('base64url').slice(0, 22);
  const key = `rl:${bucket}:${hash}`;
  const n = Number(await redis('INCR', key));
  if (n === 1) await redis('EXPIRE', key, 24 * 60 * 60);
  return n > limit;
}

export const SUBS_KEY = 'push:subs';
export const STATE_KEY = 'push:state';

/** Stable id for a subscription: a hash of its endpoint (the endpoint itself stays private). */
export function subId(endpoint) {
  return crypto.createHash('sha256').update(String(endpoint)).digest('base64url').slice(0, 32);
}

/* ---------- VAPID ---------- */

export function vapidConfig() {
  // Trimmed: a space or newline pasted into the dashboard breaks the signed token
  // (Apple answers 403 BadJwtToken). Apple also wants a plain mailto: or https: subject.
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const given = (process.env.VAPID_SUBJECT || '').trim().replace(/^mailto:\s*<?\s*([^>\s]+)\s*>?$/i, 'mailto:$1');
  const subject = /^(mailto:\S+@\S+|https:\/\/\S+)$/.test(given) ? given : 'https://leagues-fb.vercel.app';
  return publicKey && privateKey ? { publicKey, privateKey, subject } : null;
}

/* ---------- Request helpers ---------- */

/** The raw request body as a string (QStash signs the exact bytes). */
export async function rawBody(req) {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

export async function jsonBody(req, limit = 20000) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  const raw = await rawBody(req);
  if (raw.length > limit) throw Object.assign(new Error('Body too large'), { status: 413 });
  try { return raw ? JSON.parse(raw) : {}; } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
}

/* ---------- Who may run the check ---------- */

const b64urlDecode = (s) => Buffer.from(s, 'base64url');

/**
 * Verifies an Upstash QStash request signature (a JWT signed with HS256 using
 * the current or next signing key, carrying the SHA-256 of the body).
 * https://upstash.com/docs/qstash/howto/signature
 */
export function verifyQstashSignature(token, body, keys, now = Date.now()) {
  if (typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [h, p, sig] = parts;
  let header;
  let claims;
  try {
    header = JSON.parse(b64urlDecode(h).toString('utf8'));
    claims = JSON.parse(b64urlDecode(p).toString('utf8'));
  } catch {
    return false;
  }
  if (header.alg !== 'HS256') return false;
  const given = b64urlDecode(sig);
  const signedWith = keys.filter(Boolean).some((key) => {
    const expected = crypto.createHmac('sha256', key).update(`${h}.${p}`).digest();
    return expected.length === given.length && crypto.timingSafeEqual(expected, given);
  });
  if (!signedWith) return false;
  if (claims.iss !== 'Upstash') return false;
  const sec = Math.floor(now / 1000);
  if (typeof claims.exp === 'number' && sec > claims.exp + 60) return false;
  if (typeof claims.nbf === 'number' && sec + 60 < claims.nbf) return false;
  const bodyHash = crypto.createHash('sha256').update(body || '').digest('base64url');
  return String(claims.body || '').replace(/=+$/, '') === bodyHash;
}

/** True when the request comes from QStash (signed) or carries CRON_SECRET. */
export function isAuthorizedTick(req, body) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers?.authorization || '';
  if (secret && auth.length === `Bearer ${secret}`.length
    && crypto.timingSafeEqual(Buffer.from(auth), Buffer.from(`Bearer ${secret}`))) return true;
  const keys = [process.env.QSTASH_CURRENT_SIGNING_KEY, process.env.QSTASH_NEXT_SIGNING_KEY];
  if (!keys.some(Boolean)) return false;
  return verifyQstashSignature(req.headers?.['upstash-signature'], body, keys);
}
