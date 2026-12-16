import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isQuietDay, dayReuseMs, liveScoresInterval, matchPageOpen, IDLE_SCORES_MS, LIVE_SCORES_MS, COVERED_SCORES_MS } from './scoresPolling.js';

const NOW = Date.parse('2026-12-19T15:00:00Z');
const at = (minutes) => new Date(NOW + minutes * 60000).toISOString();
const day = (...matches) => ({ matches, failedLeagues: [] });

test('a day is quiet unless something is live or about to start', () => {
  assert.equal(isQuietDay(day(), NOW), true);
  assert.equal(isQuietDay(day({ status: 'finished', kickoff: at(-200) }), NOW), true);
  assert.equal(isQuietDay(day({ status: 'upcoming', kickoff: at(60) }), NOW), true);
  assert.equal(isQuietDay(day({ status: 'finished' }, { status: 'live' }), NOW), false);
  assert.equal(isQuietDay(day({ status: 'upcoming', kickoff: at(15) }), NOW), false, 'in time for the "starting soon" alert');
  assert.equal(isQuietDay(day({ status: 'upcoming', kickoff: at(-5) }), NOW), false, 'late kick-off');
  assert.equal(isQuietDay(day({ status: 'upcoming', kickoff: at(-600) }), NOW), true, 'never started');
  assert.equal(isQuietDay(day({ status: 'upcoming' }), NOW), true, 'no kick-off time');
});

test('a day that is missing, behind or incomplete is asked for again soon', () => {
  assert.equal(isQuietDay(undefined, NOW), false);
  assert.equal(isQuietDay({ ...day(), stale: true }, NOW), false);
  assert.equal(isQuietDay({ ...day(), failedLeagues: [{ id: 'eng.1' }] }, NOW), false);
});

test('a quiet day is reused, but never past the idle poll; a live one is always asked for again', () => {
  const quiet = dayReuseMs(day(), NOW);
  assert.ok(quiet > LIVE_SCORES_MS && quiet < IDLE_SCORES_MS);
  assert.ok(dayReuseMs(day({ status: 'live' }), NOW) < LIVE_SCORES_MS);
});

test('scores are asked for less often while a match page covers them', () => {
  assert.equal(matchPageOpen('/match/401/arsenal-vs-chelsea'), true);
  assert.equal(matchPageOpen('/live'), false);
  assert.equal(matchPageOpen(undefined), false);
  assert.equal(liveScoresInterval('/'), LIVE_SCORES_MS);
  assert.equal(liveScoresInterval('/match/401'), COVERED_SCORES_MS);
});
