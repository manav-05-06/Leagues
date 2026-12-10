// GET /api/espn?url=<ESPN API address>: the shared ESPN cache for everything
// the site reads from ESPN (tables, match pages, teams, players, seasons,
// search). Visitors' browsers ask here instead of ESPN, Vercel's CDN shares
// each answer among everyone, so ESPN sees few requests however busy the site
// is and no visitor's network gets rate-limited. Day scoreboards have their
// own function (api/scores/day.js), which also combines the 25 competitions.
import { gzipSync } from 'node:zlib';
import { allowedEspnUrl, espnCachePolicy, trimEspnBody, cacheControlHeader } from '../src/espn/espnCache.js';

// Per warm instance: recent answers (gzipped), so CDN misses and ESPN
// refusals don't each become an ESPN request. Bounded by size.
const memo = new Map();
const MEMO_BYTES = 40 * 1024 * 1024;
let memoBytes = 0;
// While ESPN refuses or fails, answer from memory for this long before trying again.
const FAIL_HOLD_MS = 30 * 1000;

// On every answer from this function: the app only trusts JSON that has it.
export const CACHE_MARK = 'X-Matchday-Cache';

export const espnDeps = { fetch: (...a) => globalThis.fetch(...a), now: () => Date.now() };

export function clearEspnMemo() {
  memo.clear();
  memoBytes = 0;
}

function remember(url, entry) {
  const old = memo.get(url);
  if (old) { memoBytes -= old.gz?.length || 0; memo.delete(url); }
  memo.set(url, entry);
  memoBytes += entry.gz?.length || 0;
  for (const [k, v] of memo) {
    if (memoBytes <= MEMO_BYTES) break;
    memo.delete(k);
    memoBytes -= v.gz?.length || 0;
  }
}

function send(req, res, entry) {
  res.setHeader('Cache-Control', entry.cacheControl);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Vary', 'Accept-Encoding');
  res.setHeader(CACHE_MARK, 'espn');
  if (entry.stale) res.setHeader('X-Espn-Cache', 'stale');
  const gzipOk = /\bgzip\b/.test(String(req.headers?.['accept-encoding'] || ''));
  res.statusCode = entry.status;
  if (gzipOk) {
    res.setHeader('Content-Encoding', 'gzip');
    return res.end(entry.gz);
  }
  return res.end(entry.text);
}

export default async function handler(req, res) {
  const url = allowedEspnUrl(req.query?.url);
  if (!url) {
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
    res.setHeader(CACHE_MARK, 'espn');
    return res.status(400).json({ error: 'Only ESPN soccer API addresses can be fetched here.' });
  }

  const now = espnDeps.now();
  const held = memo.get(url);
  if (held && now < held.until) return send(req, res, held);

  let upstream;
  let text = '';
  try {
    upstream = await espnDeps.fetch(url, { headers: { accept: 'application/json' } });
    text = await upstream.text();
  } catch {
    upstream = null;
  }

  const ok = upstream && (upstream.ok || upstream.status === 404 || upstream.status === 400);
  if (ok) {
    let body = text;
    if (upstream.ok) {
      try {
        body = JSON.stringify(trimEspnBody(url, JSON.parse(text)));
      } catch {
        upstream = null; // not JSON: treat as a failure below
      }
    }
    if (upstream) {
      const policy = espnCachePolicy(url, upstream.status, text);
      const entry = {
        status: upstream.status,
        text: body,
        gz: gzipSync(body),
        cacheControl: cacheControlHeader(policy),
        until: now + policy.sMaxAge * 1000,
      };
      remember(url, entry);
      return send(req, res, entry);
    }
  }

  // ESPN refused (403/429), failed (5xx) or couldn't be reached. Serve the
  // last good answer if there is one; otherwise say why. Either way, don't
  // ask ESPN again for a bit.
  const blocked = upstream?.status === 403 || upstream?.status === 429;
  const cacheControl = 'public, max-age=0, s-maxage=15';
  if (held && held.status < 300) {
    const entry = { ...held, stale: true, cacheControl, until: now + FAIL_HOLD_MS };
    remember(url, entry);
    return send(req, res, entry);
  }
  const text503 = JSON.stringify({
    error: blocked
      ? 'The scores provider (ESPN) is refusing requests for now. This usually clears in a few minutes.'
      : 'Couldn’t reach the scores provider.',
    blocked,
  });
  const entry = { status: 503, text: text503, gz: gzipSync(text503), cacheControl, until: now + FAIL_HOLD_MS };
  remember(url, entry);
  return send(req, res, entry);
}
