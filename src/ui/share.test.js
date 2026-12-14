import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareUrl, matchShareText, predictionShareText, playerShareText, teamShareText } from './share.js';
import {
  NUDGE_KEY, SESSION_KEY, SNOOZE_MS, readNudge, countVisit, dismissNudge, nudgeReason,
} from './installNudge.js';

const ORIGIN = 'https://leagues-fb.vercel.app';
const match = (over) => ({ home: { name: 'Arsenal' }, away: { name: 'Chelsea' }, score: { home: 2, away: 1 }, league: 'Premier League', ...over });

test('share links are absolute addresses on this site', () => {
  assert.equal(shareUrl('/match/1/arsenal-vs-chelsea', ORIGIN), `${ORIGIN}/match/1/arsenal-vs-chelsea?via=share`);
  assert.equal(shareUrl('', ORIGIN), `${ORIGIN}/?via=share`);
});

test('match text follows the match state', () => {
  assert.equal(matchShareText(match({ status: 'finished' })), 'Arsenal 2–1 Chelsea, full-time · Premier League');
  assert.equal(matchShareText(match({ status: 'live', statusDetail: "63'" })), "Live 63': Arsenal 2–1 Chelsea · Premier League");
  assert.equal(matchShareText(match({ status: 'upcoming', score: {} })), 'Arsenal v Chelsea · Premier League');
  assert.equal(matchShareText(match({ status: 'postponed', league: '' })), 'Arsenal v Chelsea');
});

test('prediction, player and team texts', () => {
  assert.equal(
    predictionShareText({ home: 'Arsenal', away: 'Chelsea', pH: 52, pD: 25, pA: 23 }),
    "Matchday Arena's prediction for Arsenal v Chelsea: Arsenal 52% · Draw 25% · Chelsea 23%",
  );
  assert.equal(playerShareText({ name: 'Bukayo Saka', team: { name: 'Arsenal' } }), 'Bukayo Saka, Arsenal: stats and career on Matchday Arena');
  assert.equal(playerShareText({ name: 'Thierry Henry', team: { name: 'Arsenal' }, retired: true }), 'Thierry Henry: stats and career on Matchday Arena');
  assert.equal(teamShareText({ name: 'Arsenal' }), 'Arsenal: fixtures, results and squad on Matchday Arena');
});

/* ---------- install suggestion ---------- */

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    data,
  };
}

const NOW = Date.UTC(2026, 11, 14);
const fresh = { visits: 1, dismissals: 0, dismissedAt: 0 };

test('a visit counts once per session', () => {
  const local = memoryStorage();
  const tab1 = memoryStorage();
  assert.equal(countVisit(local, tab1).visits, 1);
  assert.equal(countVisit(local, tab1).visits, 1); // another page in the same tab
  assert.equal(countVisit(local, memoryStorage()).visits, 2); // next visit
  assert.equal(tab1.data[SESSION_KEY], '1');
});

test('a broken saved record reads as a fresh one', () => {
  assert.deepEqual(readNudge(memoryStorage({ [NUDGE_KEY]: '{oops' })), { visits: 0, dismissals: 0, dismissedAt: 0 });
  assert.deepEqual(readNudge(null), { visits: 0, dismissals: 0, dismissedAt: 0 });
});

test('not on the first visit; on the second, or just after following something', () => {
  const base = { installState: 'prompt', now: NOW, pathname: '/' };
  assert.equal(nudgeReason({ ...base, record: fresh }), null);
  assert.equal(nudgeReason({ ...base, record: { ...fresh, visits: 2 } }), 'return');
  assert.equal(nudgeReason({ ...base, record: fresh, justFollowed: true }), 'follow');
  assert.equal(nudgeReason({ ...base, installState: 'ios', record: fresh, justFollowed: true }), 'follow');
});

test('never when installed or not installable, nor on the tactics board or replays', () => {
  const record = { ...fresh, visits: 5 };
  assert.equal(nudgeReason({ installState: null, record, now: NOW }), null);
  assert.equal(nudgeReason({ installState: 'prompt', record, now: NOW, pathname: '/tactics' }), null);
  assert.equal(nudgeReason({ installState: 'prompt', record, now: NOW, pathname: '/replay' }), null);
  assert.equal(nudgeReason({ installState: 'prompt', record, now: NOW, pathname: '/team/359/arsenal' }), 'return');
});

test('"Not now" waits a month, and two of them end it for good', () => {
  const base = { installState: 'prompt', justFollowed: true, pathname: '/' };
  const once = dismissNudge({ ...fresh, visits: 3 }, NOW);
  assert.deepEqual(once, { visits: 3, dismissals: 1, dismissedAt: NOW });
  assert.equal(nudgeReason({ ...base, record: once, now: NOW + SNOOZE_MS - 1 }), null);
  assert.equal(nudgeReason({ ...base, record: once, now: NOW + SNOOZE_MS }), 'follow');
  const twice = dismissNudge(once, NOW + SNOOZE_MS);
  assert.equal(nudgeReason({ ...base, record: twice, now: NOW + 10 * SNOOZE_MS }), null);
});
