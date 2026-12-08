import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { planPushTick, pushPayload, sanitizeSubscription, FIRED_LIMIT } from './pushTick.js';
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
    subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'BNcRdreALRFX', auth: 'tBHItJI5svbpez7KI4CCXg' } },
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
