import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchAlerts, isWatched, needsFastPoll } from './alerts.js';

const NOW = Date.parse('2026-12-07T15:00:00Z');
const prefs = { soon: true, kickoff: true, goals: true, redCards: true, fullTime: true };
const watch = { teamIds: new Set(['359']), matchIds: new Set(['900']) };
const match = (over = {}) => ({
  id: '1', league: 'Premier League', kickoff: '2026-12-07T15:00:00Z', status: 'live', score: { home: '0', away: '0' },
  homeTeamId: '359', awayTeamId: '363',
  homeTeam: { id: '359', name: 'Arsenal', shortName: 'Arsenal' }, awayTeam: { id: '363', name: 'Chelsea', shortName: 'Chelsea' },
  details: [], ...over,
});
const goal = (teamId, name, minute, sec) => ({ type: { type: 'goal' }, scoringPlay: true, team: { id: teamId }, clock: { value: sec, displayValue: minute },
  athletesInvolved: [{ id: '1', displayName: name, shortName: name }] });

test('isWatched: followed team on either side, or a starred match', () => {
  assert.ok(isWatched(match(), watch));
  assert.ok(isWatched(match({ homeTeamId: '1', awayTeamId: '359' }), watch));
  assert.ok(isWatched(match({ id: '900', homeTeamId: '5', awayTeamId: '6' }), watch));
  assert.ok(!isWatched(match({ homeTeamId: '5', awayTeamId: '6' }), watch));
});

test('goal alert names the scorer and the score; not repeated once fired', () => {
  const prev = [match()];
  const next = [match({ score: { home: '1', away: '0' }, details: [goal('359', 'B. Saka', "67'", 4000)] })];
  const a = matchAlerts({ prev, next, watch, prefs, now: NOW });
  assert.equal(a.length, 1);
  assert.equal(a[0].title, 'GOAL! Arsenal · Arsenal 1–0 Chelsea');
  assert.equal(a[0].body, "B. Saka 67' · Premier League");
  const again = matchAlerts({ prev, next, watch, prefs, now: NOW, fired: new Set([a[0].key]) });
  assert.equal(again.length, 0);
});

test('kick-off, red card and full time; nothing on the first poll except "soon"', () => {
  const kick = matchAlerts({ prev: [match({ status: 'upcoming', score: null })], next: [match()], watch, prefs, now: NOW });
  assert.deepEqual(kick.map((x) => x.kind), ['kickoff']);
  const red = { type: { type: 'red-card' }, redCard: true, team: { id: '363' }, clock: { value: 3000, displayValue: "50'" }, athletesInvolved: [{ id: '9', displayName: 'Cucurella' }] };
  const r = matchAlerts({ prev: [match()], next: [match({ details: [red] })], watch, prefs, now: NOW });
  assert.equal(r[0].title, 'Red card: Chelsea');
  const ft = matchAlerts({ prev: [match({ score: { home: '2', away: '1' } })], next: [match({ status: 'finished', score: { home: '2', away: '1' } })], watch, prefs, now: NOW });
  assert.deepEqual(ft.map((x) => [x.kind, x.title]), [['fullTime', 'Full time: Arsenal 2–1 Chelsea']]);
  assert.equal(matchAlerts({ prev: null, next: [match({ score: { home: '3', away: '0' } })], watch, prefs, now: NOW }).length, 0);
});

test('starting soon within 15 minutes; prefs switch kinds off; unwatched matches ignored', () => {
  const soon = match({ status: 'upcoming', score: null, kickoff: '2026-12-07T15:10:00Z' });
  const a = matchAlerts({ prev: null, next: [soon], watch, prefs, now: NOW });
  assert.deepEqual([a[0].kind, a[0].body], ['soon', 'Kick-off in 10 min · Premier League']);
  assert.equal(matchAlerts({ prev: null, next: [soon], watch, prefs: { ...prefs, soon: false }, now: NOW }).length, 0);
  assert.equal(matchAlerts({ prev: null, next: [match({ status: 'upcoming', kickoff: '2026-12-07T16:00:00Z' })], watch, prefs, now: NOW }).length, 0);
  const other = match({ homeTeamId: '5', awayTeamId: '6' });
  assert.equal(matchAlerts({ prev: [other], next: [{ ...other, score: { home: '1', away: '0' } }], watch, prefs, now: NOW }).length, 0);
});

test('needsFastPoll: a watched match live or about to start', () => {
  assert.ok(needsFastPoll([match()], watch, NOW));
  assert.ok(needsFastPoll([match({ status: 'upcoming', kickoff: '2026-12-07T15:15:00Z' })], watch, NOW));
  assert.ok(!needsFastPoll([match({ status: 'upcoming', kickoff: '2026-12-07T18:00:00Z' })], watch, NOW));
  assert.ok(!needsFastPoll([match({ homeTeamId: '5', awayTeamId: '6' })], watch, NOW));
});
