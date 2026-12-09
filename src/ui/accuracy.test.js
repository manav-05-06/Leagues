import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeAccuracy, summarizeTrackRecord, resultLabel, pct, binLabel, formatDay, MIN_BIN_MATCHES } from './accuracy.js';

const report = {
  'esp.1': {
    test_matches: 300,
    hit_rate: 0.5,
    always_home_hit_rate: 0.4,
    test_period: { from: '2024-01-10', to: '2026-11-20' },
    calibration: [
      { bin: '40-60%', count: 200, predicted: 0.5, observed: 0.45 },
      { bin: '0-20%', count: 5, predicted: 0.18, observed: 0 },
    ],
  },
  'eng.1': {
    test_matches: 100,
    hit_rate: 0.6,
    always_home_hit_rate: 0.44,
    test_period: { from: '2023-12-16', to: '2026-11-22' },
    calibration: [
      { bin: '40-60%', count: 50, predicted: 0.4, observed: 0.55 },
      { bin: '60-80%', count: 50, predicted: 0.7, observed: 0.6 },
    ],
  },
  'xyz.1': { test_matches: 0 },
};

test('weights the overall numbers by matches and orders leagues', () => {
  const { leagues, overall } = summarizeAccuracy(report);
  assert.deepEqual(leagues.map((l) => l.slug), ['eng.1', 'esp.1']);
  assert.equal(leagues[0].name, 'Premier League');
  assert.equal(overall.matches, 400);
  assert.ok(Math.abs(overall.hitRate - 0.525) < 1e-9);
  assert.ok(Math.abs(overall.homeRate - 0.41) < 1e-9);
  assert.equal(overall.from, '2023-12-16');
  assert.equal(overall.to, '2026-11-22');
});

test('pools calibration bins and drops small ones', () => {
  const { calibration } = summarizeAccuracy(report);
  assert.deepEqual(calibration.map((b) => b.bin), ['40-60%', '60-80%']);
  const mid = calibration[0];
  assert.equal(mid.matches, 250);
  assert.ok(Math.abs(mid.predicted - 0.48) < 1e-9);
  assert.ok(Math.abs(mid.observed - 0.47) < 1e-9);
  assert.ok(calibration.every((b) => b.matches >= MIN_BIN_MATCHES));
});

test('copes with an empty or older report', () => {
  assert.deepEqual(summarizeAccuracy(null), { leagues: [], overall: null, calibration: [] });
  const { overall } = summarizeAccuracy({ 'eng.1': { test_matches: 10, hit_rate: 0.5, always_home_hit_rate: 0.4 } });
  assert.equal(overall.from, null);
});

test('formats percentages, bins and dates', () => {
  assert.equal(pct(0.4968), '50%');
  assert.equal(binLabel('20-40%'), '20–40%');
  assert.equal(formatDay('2026-11-22'), '22 Nov 2026');
  assert.equal(formatDay(null), '');
});

test('track record: nothing to show before the first saved prediction', () => {
  assert.equal(summarizeTrackRecord(null), null);
  assert.equal(summarizeTrackRecord({ since: null, scored: 0 }), null);
  const waiting = summarizeTrackRecord({ since: '2026-12-09', scored: 0, correct: 0, home_correct: 0, awaiting_result: 58, recent: [] });
  assert.equal(waiting.hitRate, null);
  assert.equal(waiting.awaiting, 58);
});

test('track record: rates and latest matches', () => {
  const r = summarizeTrackRecord({
    since: '2026-12-09',
    scored: 4,
    correct: 3,
    home_correct: 2,
    awaiting_result: 1,
    recent: [
      {
        event_id: '9', league: 'uefa.champions', kickoff: '2026-12-09T20:00Z',
        home_name: 'Arsenal', away_name: 'Real Madrid', home_goals: 2, away_goals: 1,
        pick: 'home', win_probability: { home: 0.62, draw: 0.17, away: 0.21 }, correct: true,
      },
    ],
  });
  assert.equal(r.hitRate, 0.75);
  assert.equal(r.homeRate, 0.5);
  assert.deepEqual(r.recent[0], {
    id: '9', league: 'Champions League', day: '9 Dec 2026', homeName: 'Arsenal', awayName: 'Real Madrid',
    score: '2–1', pickLabel: 'Arsenal win', pickChance: 0.62, correct: true,
  });
});

test('result labels', () => {
  assert.equal(resultLabel('away', 'A', 'B'), 'B win');
  assert.equal(resultLabel('draw', 'A', 'B'), 'Draw');
});
