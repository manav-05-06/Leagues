import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { planPushTick, pushPayload, sanitizeSubscription, isPushServiceEndpoint, FIRED_LIMIT } from './pushTick.js';
import { verifyQstashSignature, subId } from '../../api/push/_lib.js';

const NOW = Date.parse('2026-12-06T16:00:00Z');
const ALL = { soon: true, kickoff: true, goals: true, redCards: true, fullTime: true };
const match = (id, status, home, away, score, extra = {}) => ({
  id, status, league: 'English Premier League', kickoff: '2026-12-06T16:30:00Z',
  homeTeamId: String(home), awayTeamId: String(away),
  homeTeam: { id: String(home), name: `T${home}` }, awayTeam: { id: String(away), name: `T${away}` },
  score: score ? { home: String(score[0]), away: String(score[1]) } : null, details: [], ...extra,
});
const arsenalFan = { id: 'a', teamIds: ['359'], matchIds: [], prefs: ALL };
const quietFan = { id: 'q', teamIds: ['359'], matchIds: [], prefs: { ...ALL, goals: false } };
const starFan = { id: 's', teamIds: [], matchIds: ['900'], prefs: ALL };

test('planPushTick: a goal goes to every follower who wants goals, once', () => {
  const prev = [match('900', 'live', 367, 359, [0, 0])];
  const next = [match('900', 'live', 367, 359, [0, 1])];
  const first = planPushTick({ subs: [arsenalFan, quietFan, starFan], state: { prev, fired: [] }, next, now: NOW });
  assert.deepEqual(first.sends.map((s) => s.subId).sort(), ['a', 's']);
  assert.equal(first.sends[0].alert.kind, 'goals');
  // Same scoreboard again: nothing repeats.
  const again = planPushTick({ subs: [arsenalFan, starFan], state: first.state, next, now: NOW });
  assert.equal(again.sends.length, 0);
});

test('planPushTick: kick-off and full time; no alerts on the very first check except "soon"', () => {
  const up = [match('900', 'upcoming', 367, 359, null, { kickoff: '2026-12-06T16:10:00Z' })];
  const first = planPushTick({ subs: [arsenalFan], state: {}, next: up, now: NOW });
  assert.deepEqual(first.sends.map((s) => s.alert.kind), ['soon']);
  const live = [match('900', 'live', 367, 359, [0, 0])];
  const ko = planPushTick({ subs: [arsenalFan], state: first.state, next: live, now: NOW });
  assert.deepEqual(ko.sends.map((s) => s.alert.kind), ['kickoff']);
  const ft = planPushTick({ subs: [arsenalFan], state: ko.state, next: [match('900', 'finished', 367, 359, [0, 0])], now: NOW });
  assert.deepEqual(ft.sends.map((s) => s.alert.kind), ['fullTime']);
});

test('planPushTick: snapshot keeps only watched matches; fired list is capped', () => {
  const next = [match('900', 'live', 367, 359, [0, 0]), match('901', 'live', 1, 2, [0, 0])];
  const plan = planPushTick({ subs: [arsenalFan], state: { fired: Array.from({ length: FIRED_LIMIT + 50 }, (_, i) => `k${i}`) }, next, now: NOW });
  assert.deepEqual(plan.state.prev.map((m) => m.id), ['900']);
  assert.equal(plan.state.fired.length, FIRED_LIMIT);
});

test('pushPayload: opens the match', () => {
  assert.deepEqual(pushPayload({ key: '900:ft', kind: 'fullTime', matchId: '900', title: 'Full time', body: 'EPL' }),
    { title: 'Full time', body: 'EPL', tag: '900:ft', url: '/match/900', kind: 'fullTime' });
});

test('sanitizeSubscription: accepts a real-shaped subscription, rejects junk, caps lists', () => {
  const good = {
    subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'test_p256dh_key', auth: 'test_auth_key' } },
    teamIds: ['359', 367, 'x<script>', ...Array.from({ length: 80 }, (_, i) => String(i))],
    matchIds: ['900'],
    prefs: { goals: false },
  };
  const clean = sanitizeSubscription(good);
  assert.equal(clean.subscription.endpoint, good.subscription.endpoint);
  assert.equal(clean.teamIds.length, 50);
  assert.ok(!clean.teamIds.includes('x<script>'));
  assert.equal(clean.prefs.goals, false);
  assert.equal(clean.prefs.kickoff, true);
  assert.equal(sanitizeSubscription({ subscription: { endpoint: 'http://insecure', keys: good.subscription.keys } }), null);
  assert.equal(sanitizeSubscription({ subscription: { endpoint: good.subscription.endpoint, keys: { p256dh: 'a b', auth: 'x' } } }), null);
  assert.equal(sanitizeSubscription(null), null);
});

const b64u = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
function qstashToken(key, claims, header = { alg: 'HS256', typ: 'JWT' }) {
  const h = b64u(header);
  const p = b64u(claims);
  const sig = crypto.createHmac('sha256', key).update(`${h}.${p}`).digest('base64url');
  return `${h}.${p}.${sig}`;
}

test('verifyQstashSignature: valid with current or next key; rejects bad key, body, expiry, alg', () => {
  const now = Date.parse('2026-12-08T12:00:00Z');
  const sec = Math.floor(now / 1000);
  const body = '';
  const claims = { iss: 'Upstash', sub: 'https://x/api/push/tick', exp: sec + 300, nbf: sec - 5, body: crypto.createHash('sha256').update(body).digest('base64url') };
  assert.equal(verifyQstashSignature(qstashToken('cur', claims), body, ['cur', 'nxt'], now), true);
  assert.equal(verifyQstashSignature(qstashToken('nxt', claims), body, ['cur', 'nxt'], now), true);
  assert.equal(verifyQstashSignature(qstashToken('evil', claims), body, ['cur', 'nxt'], now), false);
  assert.equal(verifyQstashSignature(qstashToken('cur', claims), 'tampered', ['cur'], now), false);
  assert.equal(verifyQstashSignature(qstashToken('cur', { ...claims, exp: sec - 600 }), body, ['cur'], now), false);
  assert.equal(verifyQstashSignature(qstashToken('cur', { ...claims, iss: 'Other' }), body, ['cur'], now), false);
  assert.equal(verifyQstashSignature(qstashToken('cur', claims, { alg: 'none' }), body, ['cur'], now), false);
  assert.equal(verifyQstashSignature(undefined, body, ['cur'], now), false);
});

test('subId: stable and does not reveal the endpoint', () => {
  const e = 'https://fcm.googleapis.com/fcm/send/abc';
  assert.equal(subId(e), subId(e));
  assert.ok(!subId(e).includes('fcm'));
});

test('api/push/test: only subscribed devices, sends the test payload, rate-limited, drops expired ones', async () => {
  const { generateVAPIDKeys } = await import('web-push');
  const vapid = generateVAPIDKeys();
  const saved = { ...process.env };
  Object.assign(process.env, {
    VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey,
    UPSTASH_REDIS_REST_URL: 'https://redis.test', UPSTASH_REDIS_REST_TOKEN: 't',
  });
  const db = new Map();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    if (!String(url).startsWith('https://redis.test')) return realFetch(url, opts);
    const [cmd, key, ...args] = JSON.parse(opts.body);
    let result = null;
    if (cmd === 'HSET') { const h = db.get(key) || new Map(); h.set(args[0], args[1]); db.set(key, h); result = 1; }
    if (cmd === 'HGET') result = db.get(key)?.get(args[0]) ?? null;
    if (cmd === 'HDEL') { db.get(key)?.delete(args[0]); result = 1; }
    if (cmd === 'SET') { if (args.includes('NX') && db.has(key)) result = null; else { db.set(key, args[0]); result = 'OK'; } }
    return new Response(JSON.stringify({ result }), { status: 200 });
  };
  try {
    const { default: handler, pushDeps, TEST_PAYLOAD } = await import('../../api/push/test.js');
    const sent = [];
    pushDeps.sleep = async () => {};
    pushDeps.send = async (sub, payload) => {
      if (sub.endpoint.endsWith('/gone')) throw Object.assign(new Error('gone'), { statusCode: 410 });
      sent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
    };
    const call = async (body) => {
      const r = { code: 0, body: null, setHeader() {} };
      r.status = (c) => { r.code = c; return r; };
      r.json = (b) => { r.body = b; return r; };
      await handler({ method: 'POST', headers: {}, body }, r);
      return r;
    };
    const keys = { p256dh: 'test_p256dh_key', auth: 'test_auth_key' };
    const phone = 'https://push.test/phone';
    assert.equal((await call({ endpoint: phone })).code, 404, 'not subscribed yet');
    db.set('push:subs', new Map([[subId(phone), JSON.stringify({ subscription: { endpoint: phone, keys } })]]));
    assert.equal((await call({ endpoint: phone, delaySeconds: 10 })).code, 200);
    assert.deepEqual(sent, [{ endpoint: phone, payload: TEST_PAYLOAD }]);
    assert.equal(TEST_PAYLOAD.test, true);
    assert.equal((await call({ endpoint: phone })).code, 429, 'second test within 20 s');
    const gone = 'https://push.test/gone';
    db.get('push:subs').set(subId(gone), JSON.stringify({ subscription: { endpoint: gone, keys } }));
    assert.equal((await call({ endpoint: gone })).code, 410);
    assert.equal(db.get('push:subs').has(subId(gone)), false, 'expired device removed');
    assert.equal((await call({ endpoint: 'http://x' })).code, 400);
  } finally {
    globalThis.fetch = realFetch;
    process.env = saved;
  }
});

test('pushDayKeys: the ESPN days a push check needs', async () => {
  const { pushDayKeys } = await import('./pushTick.js');
  // 22:00 US Eastern: today's ESPN day only.
  assert.deepEqual(pushDayKeys(new Date('2026-12-10T03:00:00Z')), ['20261209']);
  // 23:30 Eastern: a kick-off in the next hour is on ESPN's next day.
  assert.deepEqual(pushDayKeys(new Date('2026-12-10T04:30:00Z')), ['20261209', '20261210']);
  // 03:00 Eastern: games that kicked off late last night are on ESPN's previous day.
  assert.deepEqual(pushDayKeys(new Date('2026-12-10T08:00:00Z')), ['20261209', '20261210']);
});

test('cacheOrigin: where a push check finds the shared scores cache', async () => {
  const { cacheOrigin } = await import('./pushTick.js');
  assert.equal(cacheOrigin({ VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'leagues-fb.vercel.app' }, { host: 'x.vercel.app' }),
    'https://leagues-fb.vercel.app');
  assert.equal(cacheOrigin({ VERCEL_ENV: 'preview' }, { host: 'leagues-git-x.vercel.app' }), 'https://leagues-git-x.vercel.app');
  assert.equal(cacheOrigin({}, { 'x-forwarded-host': 'a.example', host: 'b.example' }), 'https://a.example');
  assert.equal(cacheOrigin({}, { host: 'localhost:3000' }), 'http://localhost:3000');
  assert.equal(cacheOrigin({}, { host: 'evil.example/path?' }), null);
  assert.equal(cacheOrigin({}, {}), null);
});

test('isPushServiceEndpoint: only real browser push services', () => {
  for (const ok of [
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://web.push.apple.com/QK1abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
  ]) assert.equal(isPushServiceEndpoint(ok), true, ok);
  for (const bad of [
    'https://evil.example.com/hook',
    'https://fcm.googleapis.com.evil.com/x',
    'https://evilpush.apple.com.attacker.net/x',
    'https://user:pw@fcm.googleapis.com/x',
    'https://fcm.googleapis.com:8443/x',
    'http://fcm.googleapis.com/x',
    'https://169.254.169.254/latest',
    'not a url',
  ]) assert.equal(isPushServiceEndpoint(bad), false, bad);
  const keys = { p256dh: 'test_p256dh_key', auth: 'test_auth_key' };
  assert.equal(sanitizeSubscription({ subscription: { endpoint: 'https://evil.example.com/hook', keys } }), null);
});
