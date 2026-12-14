// Device counting: api/visits.js end to end with Redis faked, and the
// browser's once-a-day logic (src/visitCount.js).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import visits, { visitDeps, PER_IP_DAILY_LIMIT, TOTAL_KEY, NAMES_KEY } from './visits.js';
import { countThisDevice, visitToSend, VISIT_KEY } from '../src/visitCount.js';
import { createTracker, watchFollows } from '../src/track.js';
import { cleanEvents, MAX_EVENTS } from '../src/ui/siteEvents.js';

const REDIS = 'https://redis.example.test';
const env = { ...process.env };
const originalFetch = globalThis.fetch;
const originalNow = visitDeps.now;
let store;

function fakeRes() {
  return {
    statusCode: 200, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

beforeEach(() => {
  store = {};
  Object.assign(process.env, { UPSTASH_REDIS_REST_URL: REDIS, UPSTASH_REDIS_REST_TOKEN: 't', STATS_SECRET: 's3cret' });
  visitDeps.now = () => new Date('2026-12-14T10:00:00Z');
  globalThis.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    if (url === `${REDIS}/pipeline`) {
      return new Response(JSON.stringify(body.map((c) => ({ result: run(c) }))), { status: 200 });
    }
    assert.equal(url, REDIS);
    return new Response(JSON.stringify({ result: run(body) }), { status: 200 });
  };
});

/** A tiny Redis: strings, hashes and sorted sets, just the commands api/visits.js uses. */
function run([cmd, key, ...args]) {
  const hash = () => (store[key] ??= {});
  if (cmd === 'INCR') { store[key] = String(Number(store[key] || 0) + 1); return Number(store[key]); }
  if (cmd === 'EXPIRE') return 1;
  if (cmd === 'MGET') return [key, ...args].map((k) => (typeof store[k] === 'string' ? store[k] : null));
  if (cmd === 'HINCRBY') { const h = hash(); h[args[0]] = Number(h[args[0]] || 0) + Number(args[1]); return h[args[0]]; }
  if (cmd === 'HSET') { hash()[args[0]] = args[1]; return 1; }
  if (cmd === 'HGETALL') return Object.entries(store[key] || {}).flat().map(String);
  if (cmd === 'HMGET') return args.map((f) => store[key]?.[f] ?? null);
  if (cmd === 'HLEN') return Object.keys(store[key] || {}).length;
  if (cmd === 'ZINCRBY') { const z = hash(); z[args[1]] = Number(z[args[1]] || 0) + Number(args[0]); return z[args[1]]; }
  if (cmd === 'ZUNIONSTORE') {
    const keys = args.slice(1, 1 + Number(args[0]));
    const z = {};
    for (const k of keys) for (const [m, v] of Object.entries(store[k] || {})) z[m] = (z[m] || 0) + v;
    store[key] = z;
    return Object.keys(z).length;
  }
  if (cmd === 'ZREVRANGE') {
    return Object.entries(store[key] || {}).sort((a, b) => b[1] - a[1]).slice(Number(args[0]), Number(args[1]) + 1).flatMap(([m, v]) => [m, String(v)]);
  }
  throw new Error(`unexpected ${cmd}`);
}

afterEach(() => {
  process.env = { ...env };
  globalThis.fetch = originalFetch;
  visitDeps.now = originalNow;
});

const post = (body, headers = {}) => ({
  method: 'POST',
  body,
  headers: { origin: 'https://leagues-fb.vercel.app', host: 'leagues-fb.vercel.app', 'x-forwarded-for': '203.0.113.7', ...headers },
});

test('a first visit counts a new device; a later day counts only as active', async () => {
  let res = fakeRes();
  await visits(post({ first: true }), res);
  assert.equal(res.statusCode, 200);
  visitDeps.now = () => new Date('2026-12-15T09:00:00Z');
  res = fakeRes();
  await visits(post({ first: false }), res);
  assert.equal(store[TOTAL_KEY], '1');
  assert.equal(store['visits:new:2026-12-14'], '1');
  assert.equal(store['visits:active:2026-12-14'], '1');
  assert.equal(store['visits:active:2026-12-15'], '1');
  assert.equal(store['visits:new:2026-12-15'], undefined);
  // Nothing that identifies the device or its network in plain text.
  assert.ok(!JSON.stringify(store).includes('203.0.113.7'));
});

test('other sites cannot count', async () => {
  const res = fakeRes();
  await visits(post({ first: true }, { origin: 'https://elsewhere.example' }), res);
  assert.equal(res.statusCode, 403);
  const none = fakeRes();
  await visits(post({ first: true }, { origin: undefined }), none);
  assert.equal(none.statusCode, 403);
  assert.equal(store[TOTAL_KEY], undefined);
});

test('one network sending too many in a day stops counting', async () => {
  for (let i = 0; i < PER_IP_DAILY_LIMIT + 5; i += 1) await visits(post({ first: true }), fakeRes());
  assert.equal(store[TOTAL_KEY], String(PER_IP_DAILY_LIMIT));
  await visits(post({ first: true }, { 'x-forwarded-for': '198.51.100.1' }), fakeRes());
  assert.equal(store[TOTAL_KEY], String(PER_IP_DAILY_LIMIT + 1));
});

test('stats need the secret and add up per day', async () => {
  await visits(post({ first: true }), fakeRes());
  await visits(post({ first: false }, { 'x-forwarded-for': '198.51.100.1' }), fakeRes());

  const denied = fakeRes();
  await visits({ method: 'GET', query: { key: 'wrong' }, headers: {} }, denied);
  assert.equal(denied.statusCode, 401);

  const res = fakeRes();
  await visits({ method: 'GET', query: { key: 's3cret', days: '3' }, headers: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(res.body.devicesAllTime, 1);
  assert.deepEqual(res.body.today, { day: '2026-12-14', active: 2, new: 1 });
  assert.deepEqual(res.body.days.map((d) => d.day), ['2026-12-14', '2026-12-13', '2026-12-12']);

  const bearer = fakeRes();
  await visits({ method: 'GET', query: {}, headers: { authorization: 'Bearer s3cret' } }, bearer);
  assert.equal(bearer.statusCode, 200);
});

test('without a STATS_SECRET the numbers cannot be read', async () => {
  delete process.env.STATS_SECRET;
  const res = fakeRes();
  await visits({ method: 'GET', query: { key: '' }, headers: {} }, res);
  assert.equal(res.statusCode, 401);
});

test('without Redis the site carries on: counting just reports unavailable', async () => {
  delete process.env.UPSTASH_REDIS_REST_URL;
  const res = fakeRes();
  await visits(post({ first: true }), res);
  assert.equal(res.statusCode, 503);
});

test('a visit records its source; unknown sources are ignored', async () => {
  await visits(post({ first: true, source: 'whatsapp' }), fakeRes());
  await visits(post({ first: false, source: 'whatsapp' }, { 'x-forwarded-for': '198.51.100.2' }), fakeRes());
  await visits(post({ first: false, source: 'evil<script>' }, { 'x-forwarded-for': '198.51.100.3' }), fakeRes());
  assert.deepEqual(store['visits:src:2026-12-14'], { whatsapp: 2 });
  assert.equal(store['visits:active:2026-12-14'], '3');
});

test('a batch of events adds up features and page opens, with names', async () => {
  const res = fakeRes();
  await visits(post({ events: [
    { t: 'feat', k: 'share:match' },
    { t: 'feat', k: 'share:match' },
    { t: 'feat', k: 'install:shown' },
    { t: 'feat', k: 'made-up' },
    { t: 'open', kind: 'match', id: '401', name: 'Arsenal v Chelsea' },
    { t: 'open', kind: 'match', id: '401' },
    { t: 'open', kind: 'team', id: '359', name: 'Arsenal' },
    { t: 'open', kind: 'team', id: 'DROP TABLE', name: 'x' },
    { t: 'open', kind: 'player', id: '1', name: 'not counted' },
  ] }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.counted, 5);
  assert.deepEqual(store['visits:feat:2026-12-14'], { 'share:match': 2, 'install:shown': 1 });
  assert.deepEqual(store['visits:open:match:2026-12-14'], { 401: 2 });
  assert.deepEqual(store['visits:open:team:2026-12-14'], { 359: 1 });
  assert.deepEqual(store[NAMES_KEY], { 'match:401': 'Arsenal v Chelsea', 'team:359': 'Arsenal' });
  // Events never count as visits.
  assert.equal(store['visits:active:2026-12-14'], undefined);
});

test('events from other sites are refused, and an empty batch costs nothing', async () => {
  const other = fakeRes();
  await visits(post({ events: [{ t: 'feat', k: 'share:match' }] }, { origin: 'https://elsewhere.example' }), other);
  assert.equal(other.statusCode, 403);
  const empty = fakeRes();
  await visits(post({ events: [{ t: 'feat', k: 'nope' }] }), empty);
  assert.equal(empty.body.counted, 0);
  assert.deepEqual(store, {});
});

test('the breakdown adds up the chosen period, with top pages and alert subscribers', async () => {
  store['push:subs'] = { a: '{}', b: '{}' };
  await visits(post({ first: true, source: 'google' }), fakeRes());
  await visits(post({ events: [{ t: 'open', kind: 'match', id: '7', name: 'Older match' }] }), fakeRes());
  visitDeps.now = () => new Date('2026-12-15T09:00:00Z');
  await visits(post({ first: false, source: 'google' }), fakeRes());
  await visits(post({ events: [
    { t: 'feat', k: 'follow:team' },
    { t: 'open', kind: 'match', id: '8', name: 'Newer match' },
    { t: 'open', kind: 'match', id: '8' },
  ] }), fakeRes());

  const res = fakeRes();
  await visits({ method: 'GET', query: { days: '2', range: '7' }, headers: { authorization: 'Bearer s3cret' } }, res);
  const b = res.body.breakdown;
  assert.equal(b.range, 7);
  assert.deepEqual(b.sources, { google: 2 });
  assert.deepEqual(b.features, { 'follow:team': 1 });
  assert.deepEqual(b.top.match, [{ id: '8', name: 'Newer match', count: 2 }, { id: '7', name: 'Older match', count: 1 }]);
  assert.deepEqual(b.top.team, []);
  assert.equal(b.pushSubscribers, 2);

  const lastDay = fakeRes();
  await visits({ method: 'GET', query: { range: '1' }, headers: { authorization: 'Bearer s3cret' } }, lastDay);
  assert.deepEqual(lastDay.body.breakdown.top.match, [{ id: '8', name: 'Newer match', count: 2 }]);
});

/* ---------- the browser side ---------- */

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    data,
  };
}

test('what a device sends: first visit, then once per day', () => {
  assert.deepEqual(visitToSend(null, '2026-12-14'), { first: true });
  assert.equal(visitToSend({ day: '2026-12-14' }, '2026-12-14'), null);
  assert.deepEqual(visitToSend({ day: '2026-12-13' }, '2026-12-14'), { first: false });
});

test('a device is counted once a day, and only the day is remembered', async () => {
  const storage = memoryStorage();
  const sent = [];
  const send = async (v) => { sent.push(v); return true; };
  const now = new Date(2026, 11, 14, 9);
  await countThisDevice({ storage, now, send });
  await countThisDevice({ storage, now, send });
  await countThisDevice({ storage, now: new Date(2026, 11, 15, 9), send });
  assert.deepEqual(sent, [{ first: true }, { first: false }]);
  assert.deepEqual(Object.keys(storage.data), [VISIT_KEY]);
  assert.deepEqual(JSON.parse(storage.data[VISIT_KEY]), { day: '2026-12-15' });
});

test('a failed send is tried again next time; no storage means no counting', async () => {
  const storage = memoryStorage();
  const sent = [];
  await countThisDevice({ storage, send: async (v) => { sent.push(v); return false; } });
  await countThisDevice({ storage, send: async (v) => { sent.push(v); return true; } });
  assert.deepEqual(sent, [{ first: true }, { first: true }]);

  const blocked = { getItem: () => null, setItem: () => { throw new Error('denied'); }, removeItem: () => {} };
  let called = false;
  assert.equal(await countThisDevice({ storage: blocked, send: async () => { called = true; return true; } }), null);
  assert.equal(called, false);

  const garbled = memoryStorage({ [VISIT_KEY]: '{oops' });
  assert.deepEqual(await countThisDevice({ storage: garbled, send: async () => true }), { first: true });
});

test('the visit carries its source when known', () => {
  assert.deepEqual(visitToSend(null, '2026-12-14', 'google'), { first: true, source: 'google' });
  assert.deepEqual(visitToSend({ day: '2026-12-13' }, '2026-12-14', undefined), { first: false });
});

/* ---------- usage events, in the browser ---------- */

function fakeTimers() {
  const pending = new Map();
  let id = 0;
  return {
    setTimer: (fn) => { id += 1; pending.set(id, fn); return id; },
    clearTimer: (t) => pending.delete(t),
    fire: () => { const fns = [...pending.values()]; pending.clear(); fns.forEach((f) => f()); },
    count: () => pending.size,
  };
}

test('events wait for a batch, then go together', () => {
  const sent = [];
  const timers = fakeTimers();
  const t = createTracker({ send: (b) => sent.push(b), ...timers });
  t.feature('share:match'); // not enabled yet: dropped
  t.enable();
  t.feature('share:match');
  t.open('match', 401, 'Arsenal v Chelsea');
  t.open('team', '', 'no id: dropped');
  assert.equal(sent.length, 0);
  assert.equal(timers.count(), 1); // one timer for the whole batch
  timers.fire();
  assert.deepEqual(sent, [[{ t: 'feat', k: 'share:match' }, { t: 'open', kind: 'match', id: '401', name: 'Arsenal v Chelsea' }]]);
});

test('a full batch goes at once; hiding the page sends the rest', () => {
  const sent = [];
  const timers = fakeTimers();
  const t = createTracker({ send: (b) => sent.push(b), ...timers });
  t.enable();
  for (let i = 0; i < MAX_EVENTS + 3; i += 1) t.feature('tab:live');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].length, MAX_EVENTS);
  t.flush();
  assert.equal(sent[1].length, 3);
  assert.equal(t.pending(), 0);
  assert.equal(timers.count(), 0);
});

test('follows are seen as the saved lists growing, not shrinking', () => {
  let state = { followedTeams: [], followedPlayers: [], favorites: [] };
  const listeners = [];
  const store = { getState: () => state, subscribe: (fn) => { listeners.push(fn); return () => {}; } };
  const seen = [];
  watchFollows(store, (k) => seen.push(k));
  const set = (next) => { state = { ...state, ...next }; listeners.forEach((fn) => fn(state)); };
  set({ followedTeams: [{ id: '359' }] });
  set({ favorites: ['401'] });
  set({ followedTeams: [] });
  set({ followedPlayers: [{ id: '1' }] });
  assert.deepEqual(seen, ['follow:team', 'follow:match', 'follow:player']);
});

test('names are cleaned and capped', () => {
  const { opens } = cleanEvents([{ t: 'open', kind: 'team', id: '1', name: '  <b>Arsenal</b>\u0000   FC  ' + 'x'.repeat(200) }]);
  for (const bad of ['<', '>', '\u0000']) assert.ok(!opens[0].name.includes(bad));
  assert.ok(opens[0].name.startsWith('bArsenal/b FC'));
  assert.equal(opens[0].name.length, 80);
});

test('a batch sent by sendBeacon (a text body) is read as JSON', async () => {
  const res = fakeRes();
  await visits(post(JSON.stringify({ events: [{ t: 'feat', k: 'tab:analytics' }] })), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(store['visits:feat:2026-12-14'], { 'tab:analytics': 1 });
});
