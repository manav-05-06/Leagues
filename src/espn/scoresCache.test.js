import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validDayKey, dayCachePolicy, cacheControlHeader } from './scoresCache.js';
import { fetchDayMatches } from './matches.js';
import handler, { scoresDeps, clearScoresMemo } from '../../api/scores/day.js';

const NOW = new Date('2026-12-10T20:00:00Z');
const m = (status, kickoff, id = '1') => ({ id, status, kickoff });

test('validDayKey: YYYYMMDD (dashes allowed), nothing else', () => {
  assert.equal(validDayKey('20261210'), '20261210');
  assert.equal(validDayKey('2026-12-10'), '20261210');
  for (const bad of [undefined, '', '2026121', '20261310', '19991210', '../../x', '20261210&x=1']) {
    assert.equal(validDayKey(bad), null, String(bad));
  }
});

test('dayCachePolicy: short while busy, long for days that are over', () => {
  assert.deepEqual(dayCachePolicy({ matches: [m('live', '2026-12-10T19:00:00Z')] }, '20261210', NOW), { sMaxAge: 30, swr: 30 });
  // Kicking off in 5 minutes, or past kick-off and not live yet.
  assert.equal(dayCachePolicy({ matches: [m('upcoming', '2026-12-10T20:05:00Z')] }, '20261210', NOW).sMaxAge, 30);
  assert.equal(dayCachePolicy({ matches: [m('upcoming', '2026-12-10T19:58:00Z')] }, '20261210', NOW).sMaxAge, 30);
  assert.equal(dayCachePolicy({ matches: [m('upcoming', '2026-12-10T22:00:00Z')] }, '20261210', NOW).sMaxAge, 120);
  assert.equal(dayCachePolicy({ matches: [], failedLeagues: [{ id: 'eng.1' }] }, '20261210', NOW).sMaxAge, 30);
  assert.deepEqual(dayCachePolicy({ matches: [m('finished', '2026-12-01T19:00:00Z')] }, '20261201', NOW), { sMaxAge: 21600, swr: 86400 });
  assert.equal(cacheControlHeader({ sMaxAge: 30, swr: 30 }), 'public, max-age=0, s-maxage=30, stale-while-revalidate=30');
});

function fakeRes() {
  const res = { statusCode: 0, headers: {}, body: null };
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}
const call = async (date) => { const res = fakeRes(); await handler({ query: { date } }, res); return res; };

test('api/scores/day: one ESPN fetch shared, cached by what is on', async (t) => {
  clearScoresMemo();
  let calls = 0;
  let clock = NOW;
  t.mock.method(scoresDeps, 'now', () => clock);
  t.mock.method(scoresDeps, 'fetchDay', async () => { calls += 1; return { matches: [m('live', '2026-12-10T19:00:00Z')], failedLeagues: [] }; });

  assert.equal((await call('nope')).statusCode, 400);
  const first = await call('20261210');
  assert.equal(first.statusCode, 200);
  assert.equal(first.body.matches.length, 1);
  assert.equal(first.headers['cache-control'], 'public, max-age=0, s-maxage=30, stale-while-revalidate=30');
  assert.equal(first.headers['x-matchday-cache'], 'day');
  await call('20261210');
  assert.equal(calls, 1, 'second request within 30 s is answered from memory');
  clock = new Date(NOW.getTime() + 31 * 1000);
  await call('20261210');
  assert.equal(calls, 2);
});

test('api/scores/day: when ESPN refuses, keep the last good copy, else say so and hold off', async (t) => {
  clearScoresMemo();
  let clock = NOW;
  let fail = false;
  let calls = 0;
  t.mock.method(scoresDeps, 'now', () => clock);
  t.mock.method(scoresDeps, 'fetchDay', async () => {
    calls += 1;
    if (fail) throw Object.assign(new Error('refused'), { blocked: true });
    return { matches: [m('live', '2026-12-10T19:00:00Z')], failedLeagues: [] };
  });
  await call('20261210');
  fail = true;
  clock = new Date(NOW.getTime() + 60 * 1000);
  const stale = await call('20261210');
  assert.equal(stale.statusCode, 200);
  assert.equal(stale.body.stale, true);
  assert.equal(stale.body.matches.length, 1);

  const none = await call('20261209');
  assert.equal(none.statusCode, 503);
  assert.deepEqual(none.body, { error: 'refused', blocked: true });
  const before = calls;
  await call('20261209');
  assert.equal(calls, before, 'no ESPN request while holding off');
});

// ---- the browser side: fetchDayMatches asks the cache ----

async function inBrowser(t, fetchImpl, fn) {
  const urls = [];
  globalThis.window = {};
  t.after(() => { delete globalThis.window; });
  t.mock.method(globalThis, 'fetch', async (url) => { urls.push(String(url)); return fetchImpl(String(url)); });
  await fn();
  return urls;
}
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
// An answer from the site's cache functions (they mark every one).
const cached = (body, status = 200) => json(body, status, { 'x-matchday-cache': 'yes' });

test('fetchDayMatches (browser): one request to the shared cache', async (t) => {
  const urls = await inBrowser(t, () => cached({ matches: [{ id: '9' }], failedLeagues: [] }), async () => {
    const day = await fetchDayMatches('20261210');
    assert.deepEqual(day, { matches: [{ id: '9' }], failedLeagues: [], stale: false, fetchedAt: null });
  });
  assert.deepEqual(urls, ['/api/scores/day?date=20261210']);
});

test('fetchDayMatches (browser): a stale copy from the cache says so, and when it is from', async (t) => {
  const body = { matches: [{ id: '9' }], failedLeagues: [], stale: true, fetchedAt: '2026-12-10T16:12:00.000Z' };
  await inBrowser(t, () => cached(body), async () => {
    const day = await fetchDayMatches('20261210');
    assert.equal(day.stale, true);
    assert.equal(day.fetchedAt, '2026-12-10T16:12:00.000Z');
  });
});

test('fetchDayMatches (browser): ESPN refusing via the cache is an error, not 25 direct requests', async (t) => {
  const urls = await inBrowser(t, () => cached({ error: 'refusing', blocked: true }, 503), async () => {
    await assert.rejects(fetchDayMatches('20261210'), (err) => err.blocked === true && err.message === 'refusing');
  });
  assert.equal(urls.length, 1);
});

test('fetchDayMatches (browser): a failing cache (timeout, 5xx, no connection) is an error, not 25 direct requests', async (t) => {
  const failures = [
    () => new Response('FUNCTION_INVOCATION_TIMEOUT', { status: 504, headers: { 'content-type': 'text/plain' } }),
    () => new Response('<html>Bad gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } }),
    () => json({ message: 'rate limited' }, 429),
    () => { throw new TypeError('Failed to fetch'); },
    () => cached({ oops: true }, 500), // the cache answered, but not with matches
  ];
  for (const fail of failures) {
    const urls = await inBrowser(t, (url) => (url.startsWith('/api/') ? fail() : json({ events: [], leagues: [] })), async () => {
      await assert.rejects(fetchDayMatches('20261210'), (err) => /isn\u2019t answering/.test(err.message) && !err.blocked);
    });
    assert.deepEqual(urls, ['/api/scores/day?date=20261210']);
  }
});

test('fetchDayMatches (browser): no cache (dev server) falls back to ESPN', async (t) => {
  const urls = await inBrowser(t, (url) => (url.startsWith('/api/')
    ? new Response('<!doctype html>', { status: 404, headers: { 'content-type': 'text/html' } })
    : json({ events: [], leagues: [] })), async () => {
    const day = await fetchDayMatches('20261210');
    assert.deepEqual(day.matches, []);
  });
  assert.equal(urls[0], '/api/scores/day?date=20261210');
  assert.ok(urls.slice(1).every((u) => u.startsWith('https://site.api.espn.com/')));
  assert.ok(urls.length > 10);
});
