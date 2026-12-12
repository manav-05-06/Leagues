import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { allowedEspnUrl, espnCachePolicy, trimEspnBody } from './espnCache.js';
import { espnFetch, resetEspnCacheProbe } from './http.js';
import handler, { espnDeps, clearEspnMemo } from '../../api/espn.js';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';

test('allowedEspnUrl: only ESPN soccer API addresses', () => {
  assert.equal(allowedEspnUrl(`${SITE}/eng.1/standings?season=2026`.replace('/apis/site/v2/', '/apis/v2/')), 'https://site.api.espn.com/apis/v2/sports/soccer/eng.1/standings?season=2026');
  assert.equal(allowedEspnUrl(`${SITE}/all/summary?event=1`), `${SITE}/all/summary?event=1`);
  assert.equal(allowedEspnUrl('http://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.1/teams/359'), 'https://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.1/teams/359');
  assert.equal(allowedEspnUrl('https://site.api.espn.com/apis/common/v3/sports/soccer/eng.1/athletes/1'), 'https://site.api.espn.com/apis/common/v3/sports/soccer/eng.1/athletes/1');
  assert.equal(allowedEspnUrl('https://site.api.espn.com/apis/search/v2?query=saka&limit=20'), 'https://site.api.espn.com/apis/search/v2?query=saka&limit=20');
  for (const bad of [
    undefined, '', 'not a url', 'https://evil.example/apis/site/v2/sports/soccer/x',
    'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard',
    'https://site.api.espn.com.evil.example/apis/site/v2/sports/soccer/x',
    'https://user:pw@site.api.espn.com/apis/site/v2/sports/soccer/x',
    'https://site.api.espn.com:8443/apis/site/v2/sports/soccer/x',
    'ftp://site.api.espn.com/apis/site/v2/sports/soccer/x',
    'https://en.wikipedia.org/w/api.php',
  ]) assert.equal(allowedEspnUrl(bad), null, String(bad));
});

test('espnCachePolicy: short while a match is on, long for things that do not change', () => {
  assert.equal(espnCachePolicy(`${SITE}/all/summary?event=1`, 200, '{"state":"in"}').sMaxAge, 30);
  assert.equal(espnCachePolicy(`${SITE}/all/summary?event=1`, 200, '{"state": "post"}').sMaxAge, 3600);
  assert.equal(espnCachePolicy(`${SITE}/all/summary?event=1`, 200, '{"state":"pre"}').sMaxAge, 120);
  assert.equal(espnCachePolicy('https://site.api.espn.com/apis/v2/sports/soccer/eng.1/standings?season=2026', 200, '{}').sMaxAge, 60);
  assert.equal(espnCachePolicy(`${SITE}/eng.1/scoreboard?dates=2026&limit=500`, 200, '{}').sMaxAge, 600);
  assert.equal(espnCachePolicy(`${SITE}/eng.1/scoreboard?dates=2026&limit=500`, 200, '{"state":"in"}').sMaxAge, 30);
  assert.equal(espnCachePolicy(`${SITE}/all/teams/359/schedule`, 200, '{}').sMaxAge, 300);
  assert.equal(espnCachePolicy('https://site.api.espn.com/apis/search/v2?query=x', 200, '{}').sMaxAge, 86400);
  assert.equal(espnCachePolicy('https://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.1/teams/359', 200, '{}').sMaxAge, 86400);
  assert.equal(espnCachePolicy(`${SITE}/all/teams/0/schedule`, 404, '').sMaxAge, 600);

  // A player's numbers: a finished season keeps for a day, this one for half an hour.
  const year = new Date().getUTCFullYear();
  const core = 'https://sports.core.api.espn.com/v2/sports/soccer/leagues';
  const age = (path) => espnCachePolicy(`${core}/${path}`, 200, '{}').sMaxAge;
  assert.equal(age(`eng.1/seasons/${year - 3}/types/1/teams/359/athletes/1/statistics/1`), 86400);
  assert.equal(age(`all/seasons/${year - 3}/athletes/1/eventlog?limit=500`), 86400);
  assert.equal(age(`eng.1/seasons/${year}/types/1/teams/359/athletes/1/statistics/1`), 1800);
  assert.equal(age(`all/seasons/${year - 1}/athletes/1/eventlog?limit=500`), 1800);
});

test('trimEspnBody: drops web links and extras from scoreboards only', () => {
  const board = { events: [{ id: '1', links: [1], competitions: [{ odds: [1], geoBroadcasts: [1], headlines: [1], broadcasts: [1], details: [1], competitors: [{ team: { id: '9', links: [1], logo: 'x' } }] }] }] };
  const out = trimEspnBody(`${SITE}/eng.1/scoreboard?dates=2026`, board);
  assert.deepEqual(out, { events: [{ id: '1', competitions: [{ broadcasts: [1], details: [1], competitors: [{ team: { id: '9', logo: 'x' } }] }] }] });
  const summary = { header: {}, broadcasts: [1], links: [1] };
  assert.deepEqual(trimEspnBody(`${SITE}/all/summary?event=1`, summary), summary);
});

function fakeRes() {
  const res = { statusCode: 0, headers: {}, body: undefined };
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  res.end = (b) => { res.body = b; return res; };
  return res;
}
const call = async (url, gzip = true) => {
  const res = fakeRes();
  await handler({ query: { url }, headers: gzip ? { 'accept-encoding': 'gzip, br' } : {} }, res);
  return res;
};
const read = (res) => JSON.parse(res.headers['content-encoding'] === 'gzip' ? gunzipSync(res.body).toString() : res.body);
const upstream = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

test('api/espn: fetches once, trims, compresses and shares by cache time', async (t) => {
  clearEspnMemo();
  let clock = 1_000_000;
  const asked = [];
  t.mock.method(espnDeps, 'now', () => clock);
  t.mock.method(espnDeps, 'fetch', async (url) => { asked.push(url); return upstream({ events: [{ id: '1', links: ['x'], competitions: [] }] }); });

  assert.equal((await call('https://evil.example/x')).statusCode, 400);
  assert.equal(asked.length, 0);

  const url = `${SITE}/eng.1/scoreboard?dates=2026&limit=500`;
  const first = await call(url);
  assert.equal(first.statusCode, 200);
  assert.equal(first.headers['content-encoding'], 'gzip');
  assert.equal(first.headers['cache-control'], 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600');
  assert.deepEqual(read(first), { events: [{ id: '1', competitions: [] }] });
  assert.deepEqual(read(await call(url, false)), { events: [{ id: '1', competitions: [] }] }, 'plain when gzip not accepted');
  assert.equal(asked.length, 1, 'answered from memory within the cache time');
  clock += 601 * 1000;
  await call(url);
  assert.equal(asked.length, 2);
});

test('api/espn: ESPN refusing serves the last good copy, else 503 blocked, and holds off', async (t) => {
  clearEspnMemo();
  let clock = 1_000_000;
  let status = 200;
  let asked = 0;
  t.mock.method(espnDeps, 'now', () => clock);
  t.mock.method(espnDeps, 'fetch', async () => { asked += 1; return status === 200 ? upstream({ ok: 1 }) : upstream('<html>Access Denied</html>', status); });
  const url = 'https://site.api.espn.com/apis/v2/sports/soccer/eng.1/standings?season=2026';
  await call(url);
  status = 403;
  clock += 61 * 1000;
  const stale = await call(url);
  assert.equal(stale.statusCode, 200);
  assert.equal(stale.headers['x-espn-cache'], 'stale');
  assert.deepEqual(read(stale), { ok: 1 });

  const fresh = `${SITE}/all/summary?event=42`;
  const refused = await call(fresh);
  assert.equal(refused.statusCode, 503);
  assert.equal(read(refused).blocked, true);
  const before = asked;
  await call(fresh);
  assert.equal(asked, before, 'no ESPN request while holding off');

  // "Not found" passes through (team and player pages rely on it).
  clearEspnMemo();
  status = 404;
  const missing = await call(`${SITE}/all/teams/0/schedule`);
  assert.equal(missing.statusCode, 404);
});

// ---- the browser side ----

async function inBrowser(t, impl, fn) {
  const urls = [];
  resetEspnCacheProbe();
  globalThis.window = {};
  t.after(() => { delete globalThis.window; resetEspnCacheProbe(); });
  t.mock.method(globalThis, 'fetch', async (url) => { urls.push(String(url)); return impl(String(url)); });
  await fn();
  return urls;
}
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
// An answer from the site's cache functions (they mark every one).
const cached = (body, status = 200) => json(body, status, { 'x-matchday-cache': 'yes' });

test('espnFetch (browser): through the shared cache, status passed on', async (t) => {
  const target = `${SITE}/all/teams/0/schedule`;
  const urls = await inBrowser(t, () => cached({ error: 'nope' }, 404), async () => {
    const res = await espnFetch(target);
    assert.equal(res.status, 404);
  });
  assert.deepEqual(urls, [`/api/espn?url=${encodeURIComponent(target)}`]);
});

test('espnFetch (browser): no cache (dev server) goes to ESPN, and remembers', async (t) => {
  const target = `${SITE}/all/summary?event=1`;
  const urls = await inBrowser(t, (url) => (url.startsWith('/api/')
    ? new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })
    : json({ header: {} })), async () => {
    assert.deepEqual(await (await espnFetch(target)).json(), { header: {} });
    await espnFetch('http://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.1/teams/1');
  });
  assert.deepEqual(urls, [
    `/api/espn?url=${encodeURIComponent(target)}`,
    target,
    'https://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.1/teams/1',
  ]);
});

test('espnFetch (browser): another service\u2019s JSON 404 is not the cache (the dev-proxy bug)', async (t) => {
  const target = `${SITE}/all/teams/359/schedule`;
  const urls = await inBrowser(t, (url) => (url.startsWith('/api/')
    ? json({ detail: 'Not Found' }, 404) // the analytics API, no cache mark
    : json({ team: { id: '359' } })), async () => {
    const res = await espnFetch(target);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { team: { id: '359' } });
  });
  assert.deepEqual(urls, [`/api/espn?url=${encodeURIComponent(target)}`, target]);
});

test('espnFetch (browser): a failing cache (Vercel timeout, 5xx) is a 503, never ESPN directly', async (t) => {
  const target = `${SITE}/all/summary?event=5`;
  let answer = () => new Response('An error occurred with your deployment\n\nFUNCTION_INVOCATION_TIMEOUT', {
    status: 504, headers: { 'content-type': 'text/plain', 'x-vercel-error': 'FUNCTION_INVOCATION_TIMEOUT' },
  });
  const urls = await inBrowser(t, (url) => (url.startsWith('/api/') ? answer() : json({ header: {} })), async () => {
    const res = await espnFetch(target);
    assert.equal(res.status, 503);
    assert.equal(res.ok, false);
    assert.match((await res.json()).error, /isn\u2019t answering/);
    // Vercel's own rate limit page, and a plain 500, are the same.
    answer = () => new Response('Too Many Requests', { status: 429, headers: { 'content-type': 'text/plain' } });
    assert.equal((await espnFetch(target)).status, 503);
    // The cache came back: the next request uses it (no switch to ESPN for the visit).
    answer = () => cached({ header: { id: '5' } });
    assert.deepEqual(await (await espnFetch(target)).json(), { header: { id: '5' } });
  });
  assert.ok(urls.every((u) => u.startsWith('/api/espn?')), `no ESPN requests: ${urls.join(', ')}`);
  assert.equal(urls.length, 3);
});

test('espnFetch (browser): no connection to the site throws, without trying ESPN', async (t) => {
  const urls = await inBrowser(t, (url) => {
    if (url.startsWith('/api/')) throw new TypeError('Failed to fetch');
    return json({});
  }, async () => {
    await assert.rejects(espnFetch(`${SITE}/all/summary?event=6`), TypeError);
  });
  assert.equal(urls.length, 1);
});

test('api/espn marks its answers', async (t) => {
  clearEspnMemo();
  t.mock.method(espnDeps, 'fetch', async () => upstream({ ok: 1 }));
  assert.equal((await call(`${SITE}/all/summary?event=7`)).headers['x-matchday-cache'], 'espn');
  assert.equal((await call('https://evil.example/x')).headers['x-matchday-cache'], 'espn');
});

test('espnFetch (server): straight to ESPN', async (t) => {
  const urls = [];
  t.mock.method(globalThis, 'fetch', async (url) => { urls.push(String(url)); return json({}); });
  await espnFetch(`${SITE}/all/summary?event=1`);
  assert.deepEqual(urls, [`${SITE}/all/summary?event=1`]);
});
