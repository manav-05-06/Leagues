import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeDay, judgeEspn, healthDayKey, healthTableUrl, DAY_MAX_AGE_MIN } from './health.js';

const NOW = new Date('2026-12-10T20:00:00Z');
const marked = (extra = {}) => ({ 'x-matchday-cache': 'day', ...extra });
const minsAgo = (n) => new Date(NOW.getTime() - n * 60000).toISOString();

test('healthDayKey and healthTableUrl', () => {
  assert.equal(healthDayKey(new Date('2026-12-11T03:00:00Z')), '20261210', 'US Eastern day');
  assert.match(healthTableUrl(NOW), /eng\.1\/standings\?season=2026$/);
  assert.match(healthTableUrl(new Date('2027-03-01T00:00:00Z')), /season=2026$/);
  assert.match(healthTableUrl(new Date('2027-07-01T00:00:00Z')), /season=2027$/);
});

test('judgeDay: fresh scores are healthy', () => {
  const r = judgeDay({ status: 200, headers: marked(), body: { matches: [{}, {}], failedLeagues: [{}], fetchedAt: minsAgo(3) } }, NOW);
  assert.deepEqual(r, { name: 'scores', ok: true, detail: '2 matches, 3 min old, 1 competitions failed' });
});

test('judgeDay: each way scores go stale is reported', () => {
  const bad = (res) => {
    const r = judgeDay(res, NOW);
    assert.equal(r.ok, false);
    return r.detail;
  };
  assert.match(bad({ status: 200, headers: {}, body: { matches: [] } }), /No answer from the scores cache/);
  assert.match(bad({ status: 0, headers: null, body: { error: 'timeout' } }), /No answer/);
  assert.match(bad({ status: 503, headers: marked(), body: { error: 'x', blocked: true } }), /ESPN is refusing/);
  assert.match(bad({ status: 503, headers: marked(), body: { error: 'down' } }), /HTTP 503\): down/);
  assert.match(bad({ status: 200, headers: marked(), body: { matches: [], stale: true, fetchedAt: minsAgo(40) } }), /ESPN is failing/);
  assert.match(bad({ status: 200, headers: marked(), body: { matches: [], fetchedAt: minsAgo(DAY_MAX_AGE_MIN + 5) } }), /25 min old/);
  assert.match(bad({ status: 200, headers: marked(), body: { matches: [] } }), /no fetch time/);
  const many = Array.from({ length: 12 }, () => ({}));
  assert.match(bad({ status: 200, headers: marked(), body: { matches: [], failedLeagues: many, fetchedAt: minsAgo(1) } }), /12 competitions failed/);
});

test('judgeEspn', () => {
  const h = (extra) => new Headers({ 'x-matchday-cache': 'espn', ...extra });
  assert.equal(judgeEspn({ status: 200, headers: h(), body: { children: [] } }).ok, true);
  assert.match(judgeEspn({ status: 200, headers: h({ 'x-espn-cache': 'stale' }), body: { children: [] } }).detail, /older copy/);
  assert.match(judgeEspn({ status: 503, headers: h(), body: { blocked: true } }).detail, /refusing/);
  assert.match(judgeEspn({ status: 200, headers: new Headers(), body: {} }).detail, /No answer from the ESPN cache/);
  assert.match(judgeEspn({ status: 200, headers: h(), body: { error: 'x' } }).detail, /no standings/);
});
