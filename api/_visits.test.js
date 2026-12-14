// Device counting: api/visits.js end to end with Redis faked, and the
// browser's once-a-day logic (src/visitCount.js).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import visits, { visitDeps, PER_IP_DAILY_LIMIT, TOTAL_KEY } from './visits.js';
import { countThisDevice, visitToSend, VISIT_KEY } from '../src/visitCount.js';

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
    assert.equal(url, REDIS);
    const [cmd, key, ...args] = JSON.parse(opts.body);
    let result;
    if (cmd === 'INCR') { store[key] = String(Number(store[key] || 0) + 1); result = Number(store[key]); }
    else if (cmd === 'EXPIRE') result = 1;
    else if (cmd === 'MGET') result = [key, ...args].map((k) => store[k] ?? null);
    else throw new Error(`unexpected ${cmd}`);
    return new Response(JSON.stringify({ result }), { status: 200 });
  };
});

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
