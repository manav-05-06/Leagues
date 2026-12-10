import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { espnDayKeyAt, espnKeysForLocalDay, kicksOffOnLocalDay } from './dates.js';
import { fetchLocalDayMatches, fetchDayMatchesViaCache } from './matches.js';

// Node re-reads TZ when it changes, so each test can be in its own zone.
const ORIGINAL_TZ = process.env.TZ;
const ORIGINAL_FETCH = globalThis.fetch;
afterEach(() => {
  process.env.TZ = ORIGINAL_TZ;
  globalThis.fetch = ORIGINAL_FETCH;
});

test('espnDayKeyAt: ESPN days follow US Eastern time, summer and winter', () => {
  assert.equal(espnDayKeyAt('2026-12-06T00:30:00Z'), '20261205'); // 19:30 EST
  assert.equal(espnDayKeyAt('2026-12-06T05:00:00Z'), '20261206'); // 00:00 EST
  assert.equal(espnDayKeyAt('2026-07-01T03:30:00Z'), '20260630'); // 23:30 EDT
  assert.equal(espnDayKeyAt('2026-07-01T04:00:00Z'), '20260701'); // 00:00 EDT
});

test('espnKeysForLocalDay: the ESPN days that overlap a local day', () => {
  process.env.TZ = 'Asia/Kolkata';
  assert.deepEqual(espnKeysForLocalDay('20261210'), ['20261209', '20261210']);
  process.env.TZ = 'Europe/London';
  assert.deepEqual(espnKeysForLocalDay('20261210'), ['20261209', '20261210']);
  process.env.TZ = 'America/Los_Angeles';
  assert.deepEqual(espnKeysForLocalDay('20261210'), ['20261210', '20261211']);
  process.env.TZ = 'America/New_York';
  assert.deepEqual(espnKeysForLocalDay('20261210'), ['20261209', '20261210', '20261211'], 'with a few hours either side');
});

test('kicksOffOnLocalDay', () => {
  process.env.TZ = 'Asia/Kolkata';
  assert.equal(kicksOffOnLocalDay('2026-12-10T01:00Z', '20261210'), true); // 06:30 IST
  assert.equal(kicksOffOnLocalDay('2026-12-09T18:29Z', '20261210'), false); // 23:59 IST the day before
  assert.equal(kicksOffOnLocalDay('2026-12-09T18:30Z', '20261210'), true); // 00:00 IST
  assert.equal(kicksOffOnLocalDay(null, '20261210'), null);
  assert.equal(kicksOffOnLocalDay('TBD', '20261210'), null);
});

const m = (id, kickoff, extra = {}) => ({ id, kickoff, status: 'upcoming', ...extra });

test('fetchLocalDayMatches: a local day put together from ESPN’s two days (India)', async () => {
  process.env.TZ = 'Asia/Kolkata';
  const espn = {
    20261209: {
      matches: [
        m('wed-evening', '2026-12-09T17:45Z'), // 23:15 IST Wed: not Thursday
        m('thu-early', '2026-12-10T01:00Z'), // 06:30 IST Thu: in ESPN's Wednesday
        m('no-time-wed', null),
      ],
      failedLeagues: [{ id: 'usa.1', name: 'MLS' }],
      fetchedAt: '2026-12-10T05:00:00Z',
    },
    20261210: {
      matches: [
        m('thu-evening', '2026-12-10T17:45Z'), // 23:15 IST Thu
        m('fri-early', '2026-12-10T20:00Z'), // 01:30 IST Fri
        m('thu-early', '2026-12-10T01:00Z'), // repeated: kept once
        m('no-time-thu', ''),
      ],
      failedLeagues: [{ id: 'usa.1', name: 'MLS' }, { id: 'ksa.1', name: 'Saudi Pro League' }],
      fetchedAt: '2026-12-10T04:00:00Z',
    },
  };
  const asked = [];
  const day = await fetchLocalDayMatches('20261210', async (k) => { asked.push(k); return espn[k]; });
  assert.deepEqual(asked, ['20261209', '20261210']);
  assert.deepEqual(day.matches.map((x) => x.id), ['no-time-thu', 'thu-early', 'thu-evening']);
  assert.deepEqual(day.failedLeagues.map((f) => f.id), ['usa.1', 'ksa.1']);
  assert.equal(day.stale, false);
  assert.equal(day.incomplete, false);
  assert.equal(day.fetchedAt, '2026-12-10T04:00:00Z', 'the older of the two');
});

test('fetchLocalDayMatches: stale and missing ESPN days are reported, not hidden', async () => {
  process.env.TZ = 'Asia/Kolkata';
  const staleDay = { matches: [m('a', '2026-12-10T01:00Z')], failedLeagues: [], stale: true };
  const half = await fetchLocalDayMatches('20261210', async (k) => {
    if (k === '20261210') throw new Error('down');
    return staleDay;
  });
  assert.deepEqual(half.matches.map((x) => x.id), ['a']);
  assert.equal(half.stale, true);
  assert.equal(half.incomplete, true);

  // Every day failing: the error, preferring the "ESPN is refusing us" one.
  const blocked = Object.assign(new Error('refusing'), { blocked: true });
  await assert.rejects(
    fetchLocalDayMatches('20261210', async (k) => { throw k === '20261210' ? blocked : new Error('other'); }),
    (err) => err === blocked,
  );
});

const cacheAnswer = (body) => new Response(JSON.stringify(body), {
  status: 200, headers: { 'content-type': 'application/json', 'x-matchday-cache': 'day' },
});

test('fetchDayMatchesViaCache: asks the site’s cache, not ESPN', async () => {
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return cacheAnswer({ matches: [m('x', '2026-12-10T01:00Z')], failedLeagues: [], stale: true });
  };
  const day = await fetchDayMatchesViaCache('https://example.test/', '20261210');
  assert.deepEqual(urls, ['https://example.test/api/scores/day?date=20261210']);
  assert.deepEqual(day.matches.map((x) => x.id), ['x']);
  assert.equal(day.stale, true);
});

test('fetchDayMatchesViaCache: goes to ESPN when the cache can’t answer', async () => {
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    if (String(url).includes('/api/scores/day')) return new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } });
    return new Response(JSON.stringify({ events: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const day = await fetchDayMatchesViaCache('https://example.test', '20261210');
  assert.equal(urls[0], 'https://example.test/api/scores/day?date=20261210');
  assert.ok(urls.slice(1).every((u) => u.startsWith('https://site.api.espn.com/')), 'then ESPN');
  assert.deepEqual(day.matches, []);

  urls.length = 0;
  await fetchDayMatchesViaCache(null, '20261210');
  assert.ok(urls.length > 0 && urls.every((u) => u.startsWith('https://site.api.espn.com/')), 'no cache address: ESPN');
});
