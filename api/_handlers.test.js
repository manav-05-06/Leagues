// The serverless functions run end to end with their outside world faked:
// Redis (Upstash REST), the scores cache, push services and the clock.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { generateVAPIDKeys } from 'web-push';
import tick, { pushDeps } from './push/tick.js';
import health, { healthDeps } from './health.js';
import subscription, { NEW_SUBS_PER_IP_DAILY } from './push/subscription.js';

const REDIS = 'https://redis.example.test';
const env = { ...process.env };
const originalFetch = globalThis.fetch;
const originalDeps = { tick: { ...pushDeps }, health: { ...healthDeps } };

function fakeRes() {
  return {
    statusCode: 200, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

/** A tiny Redis: just the commands the push functions use. */
function fakeRedis(initial = {}) {
  const store = { hashes: { ...initial.hashes }, strings: { ...initial.strings } };
  const calls = [];
  const handle = ([cmd, key, ...args]) => {
    calls.push(cmd);
    if (cmd === 'HGETALL') return Object.entries(store.hashes[key] || {}).flat();
    if (cmd === 'GET') return store.strings[key] ?? null;
    if (cmd === 'SET') { store.strings[key] = args[0]; return 'OK'; }
    if (cmd === 'HDEL') { for (const f of args) delete store.hashes[key]?.[f]; return args.length; }
    if (cmd === 'HEXISTS') return store.hashes[key]?.[args[0]] != null ? 1 : 0;
    if (cmd === 'HSET') { store.hashes[key] = { ...store.hashes[key], [args[0]]: args[1] }; return 1; }
    if (cmd === 'INCR') { store.strings[key] = String(Number(store.strings[key] || 0) + 1); return Number(store.strings[key]); }
    if (cmd === 'EXPIRE') return 1;
    throw new Error(`unexpected ${cmd}`);
  };
  return { store, calls, handle };
}

beforeEach(() => {
  const keys = generateVAPIDKeys();
  Object.assign(process.env, {
    CRON_SECRET: 'tick-secret', UPSTASH_REDIS_REST_URL: REDIS, UPSTASH_REDIS_REST_TOKEN: 't',
    VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, VAPID_SUBJECT: 'mailto:test@example.test',
    VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'site.example.test',
  });
});
afterEach(() => {
  process.env = { ...env };
  globalThis.fetch = originalFetch;
  Object.assign(pushDeps, originalDeps.tick);
  Object.assign(healthDeps, originalDeps.health);
});

const match = (score, status = 'live') => ({
  id: '900', status, league: 'English Premier League', kickoff: new Date(Date.now() - 30 * 60000).toISOString(),
  homeTeamId: '367', awayTeamId: '359', homeTeam: { id: '367', name: 'Spurs' }, awayTeam: { id: '359', name: 'Arsenal' },
  score: { home: String(score[0]), away: String(score[1]) }, details: [],
});
const sub = (endpoint) => JSON.stringify({
  subscription: { endpoint, keys: { p256dh: 'k', auth: 'a' } }, teamIds: ['359'], matchIds: [],
  prefs: { soon: true, kickoff: true, goals: true, redCards: true, fullTime: true },
});
const tickReq = (auth = 'Bearer tick-secret') => ({ headers: { authorization: auth, host: 'x.vercel.app' }, body: '' });

test('push tick: a goal reaches the follower, gone phones are removed, state is saved', async () => {
  const redis = fakeRedis({
    hashes: { 'push:subs': { s1: sub('https://push.example/1'), s2: sub('https://push.example/2') } },
    strings: { 'push:state': JSON.stringify({ prev: [match([0, 0])], fired: [] }) },
  });
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), REDIS, 'only Redis is reached directly');
    return new Response(JSON.stringify({ result: redis.handle(JSON.parse(init.body)) }));
  };
  const asked = [];
  pushDeps.fetchDay = async (origin, key) => { asked.push([origin, key]); return { matches: [match([0, 1])] }; };
  const sent = [];
  pushDeps.send = async (subscription, payload, opts) => {
    if (subscription.endpoint.endsWith('/2')) throw Object.assign(new Error('gone'), { statusCode: 410 });
    sent.push({ endpoint: subscription.endpoint, payload: JSON.parse(payload), opts });
  };

  const res = fakeRes();
  await tick(tickReq(), res);
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.ok(asked.length >= 1 && asked.every(([o]) => o === 'https://site.example.test'), 'scores come from the shared cache');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].payload.kind, 'goals');
  assert.equal(sent[0].payload.url, '/match/900');
  assert.equal(sent[0].opts.urgency, 'high');
  assert.deepEqual(res.body, { subs: 2, matches: 1, alerts: 2, sent: 1, removed: 1 });
  assert.deepEqual(Object.keys(redis.store.hashes['push:subs']), ['s1'], 'the unsubscribed phone is dropped');
  assert.equal(JSON.parse(redis.store.strings['push:state']).prev[0].score.away, '1');

  // The next check with the same score sends nothing again.
  sent.length = 0;
  const again = fakeRes();
  await tick(tickReq(), again);
  assert.equal(sent.length, 0);
  assert.equal(again.body.alerts, 0);
});

test('push tick: refuses callers without the secret, and says when push is not set up', async () => {
  globalThis.fetch = async () => { throw new Error('no network'); };
  const res = fakeRes();
  await tick(tickReq('Bearer wrong'), res);
  assert.equal(res.statusCode, 401);

  delete process.env.VAPID_PRIVATE_KEY;
  const res2 = fakeRes();
  await tick(tickReq(), res2);
  assert.equal(res2.statusCode, 503);
});

test('push tick: nothing loaded is not an error, and nothing is sent', async () => {
  const redis = fakeRedis({ hashes: { 'push:subs': { s1: sub('https://push.example/1') } } });
  globalThis.fetch = async (url, init) => new Response(JSON.stringify({ result: redis.handle(JSON.parse(init.body)) }));
  pushDeps.fetchDay = async () => { throw new Error('cache down'); };
  pushDeps.send = async () => assert.fail('nothing to send');
  const res = fakeRes();
  await tick(tickReq(), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.note, 'no matches loaded');
  assert.ok(!redis.calls.includes('SET'), 'state is not overwritten with an empty scoreboard');
});

const answer = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', ...headers },
});

test('health: 200 when both caches serve fresh data', async () => {
  const now = new Date('2026-12-10T20:00:00Z');
  healthDeps.now = () => now;
  const urls = [];
  healthDeps.fetch = async (url) => {
    urls.push(String(url));
    if (String(url).includes('/api/scores/day')) {
      return answer({ matches: [{}], failedLeagues: [], fetchedAt: '2026-12-10T19:58:00Z' }, 200, { 'x-matchday-cache': 'day' });
    }
    return answer({ children: [] }, 200, { 'x-matchday-cache': 'espn' });
  };
  const res = fakeRes();
  await health({ headers: { host: 'x.vercel.app' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(res.body.ok, true);
  assert.equal(urls[0], 'https://site.example.test/api/scores/day?date=20261210');
  assert.ok(urls[1].startsWith('https://site.example.test/api/espn?url=https%3A%2F%2Fsite.api.espn.com'));
});

test('health: 503 with the reason when ESPN is refusing the site', async () => {
  healthDeps.fetch = async (url) => (String(url).includes('/api/scores/day')
    ? answer({ error: 'refusing', blocked: true }, 503, { 'x-matchday-cache': 'day' })
    : answer({ children: [] }, 200, { 'x-matchday-cache': 'espn', 'x-espn-cache': 'stale' }));
  const res = fakeRes();
  await health({ headers: {} }, res);
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body.checks.map((c) => [c.name, c.ok]), [['scores', false], ['espn', false]]);
  assert.match(res.body.checks[0].detail, /refusing/);
});

test('health: a cache that cannot be reached is a failure, not a crash', async () => {
  healthDeps.fetch = async () => { throw new Error('connect ECONNREFUSED'); };
  const res = fakeRes();
  await health({ headers: {} }, res);
  assert.equal(res.statusCode, 503);
  assert.match(res.body.checks[0].detail, /No answer/);
});

/* ---------- iOS push: VAPID settings and the push service's refusals ---------- */
import { vapidConfig } from './push/_lib.js';
import { pushErrorDetail } from './push/test.js';

test('vapidConfig trims pasted keys and cleans the subject Apple checks', () => {
  const saved = { ...process.env };
  try {
    Object.assign(process.env, { VAPID_PUBLIC_KEY: ' pub\n', VAPID_PRIVATE_KEY: 'priv \n', VAPID_SUBJECT: ' mailto: <me@example.test> ' });
    assert.deepEqual(vapidConfig(), { publicKey: 'pub', privateKey: 'priv', subject: 'mailto:me@example.test' });
    process.env.VAPID_SUBJECT = 'https://leagues-fb.vercel.app\n';
    assert.equal(vapidConfig().subject, 'https://leagues-fb.vercel.app');
    process.env.VAPID_SUBJECT = 'leagues-fb.vercel.app'; // no scheme: web-push and Apple refuse it
    assert.equal(vapidConfig().subject, 'https://leagues-fb.vercel.app');
  } finally {
    for (const k of ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT']) {
      if (k in saved) process.env[k] = saved[k]; else delete process.env[k];
    }
  }
});

test('pushErrorDetail gives the status and Apple’s reason', () => {
  assert.equal(pushErrorDetail({ statusCode: 403, body: '{"reason":"BadJwtToken"}' }), '403 BadJwtToken');
  assert.equal(pushErrorDetail({ statusCode: 400, body: 'not json' }), '400 not json');
  assert.equal(pushErrorDetail({ message: 'socket hang up' }), 'socket hang up');
});

test('push subscription: refuses made-up endpoints and limits new devices per network', async () => {
  const redis = fakeRedis();
  globalThis.fetch = async (url, init) => new Response(JSON.stringify({ result: redis.handle(JSON.parse(init.body)) }));
  const keys = { p256dh: 'test_p256dh_key', auth: 'test_auth_key' };
  const post = async (endpoint, ip = '203.0.113.7') => {
    const res = fakeRes();
    await subscription({ method: 'POST', headers: { 'x-forwarded-for': ip }, body: { subscription: { endpoint, keys }, teamIds: ['359'] } }, res);
    return res;
  };

  assert.equal((await post('https://evil.example.com/hook')).statusCode, 400);

  for (let i = 0; i < NEW_SUBS_PER_IP_DAILY; i += 1) {
    assert.equal((await post(`https://fcm.googleapis.com/fcm/send/d${i}`)).statusCode, 200);
  }
  assert.equal((await post('https://fcm.googleapis.com/fcm/send/one-too-many')).statusCode, 429);
  // Updating a device already saved (following another team) is never limited.
  assert.equal((await post('https://fcm.googleapis.com/fcm/send/d0')).statusCode, 200);
  // Another network is counted on its own.
  assert.equal((await post('https://web.push.apple.com/abc', '198.51.100.9')).statusCode, 200);
  assert.equal(Object.keys(redis.store.hashes['push:subs']).length, NEW_SUBS_PER_IP_DAILY + 1);
});
