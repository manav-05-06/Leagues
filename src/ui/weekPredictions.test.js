import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localDayKey, dayLabel, kickoffTime, groupByDay, leagueOptions, percents, pickLabel, nextPredictions, confidence, weekSummary } from './weekPredictions.js';

const match = (id, kickoff, league, wp, pick, home = 'Home', away = 'Away') => ({
  event_id: id, kickoff, league, win_probability: wp, pick, home: { name: home }, away: { name: away },
});

const WEEK = [
  match('3', '2026-12-16T20:00Z', 'esp.1', { home: 0.77, draw: 0.15, away: 0.08 }, 'home', 'Real Madrid', 'Osasuna'),
  match('1', '2026-12-14T17:30Z', 'ita.1', { home: 0.54, draw: 0.25, away: 0.21 }, 'home', 'Atalanta', 'Genoa'),
  match('2', '2026-12-14T23:30Z', 'eng.1', { home: 0.36, draw: 0.3, away: 0.34 }, 'home'),
  match('4', '2026-12-19T15:00Z', 'eng.1', { home: 0.2, draw: 0.25, away: 0.55 }, 'away', 'Burnley', 'Arsenal'),
];

test('localDayKey and kickoffTime use the reader’s time zone', () => {
  assert.equal(localDayKey('2026-12-14T23:30Z', 'UTC'), '2026-12-14');
  assert.equal(localDayKey('2026-12-14T23:30Z', 'Asia/Kolkata'), '2026-12-15');
  assert.equal(kickoffTime('2026-12-14T17:30Z', 'Europe/London'), '17:30');
  assert.equal(kickoffTime('2026-12-14T17:30Z', 'Asia/Kolkata'), '23:00');
  assert.equal(localDayKey('nope', 'UTC'), '');
});

test('dayLabel says Today, Tomorrow, then the date', () => {
  assert.equal(dayLabel('2026-12-14', '2026-12-14'), 'Today');
  assert.equal(dayLabel('2026-12-15', '2026-12-14'), 'Tomorrow');
  assert.equal(dayLabel('2026-12-19', '2026-12-14'), 'Saturday 19 December');
});

test('groupByDay sorts by kick-off and splits days in local time', () => {
  const now = new Date('2026-12-14T10:00Z');
  const utc = groupByDay(WEEK, { now, timeZone: 'UTC' });
  assert.deepEqual(utc.map((d) => [d.label, d.matches.map((m) => m.event_id)]), [
    ['Today', ['1', '2']],
    ['Wednesday 16 December', ['3']],
    ['Saturday 19 December', ['4']],
  ]);
  // In India the late Premier League game is already tomorrow.
  const ist = groupByDay(WEEK, { now, timeZone: 'Asia/Kolkata' });
  assert.deepEqual(ist.slice(0, 2).map((d) => [d.label, d.matches.map((m) => m.event_id)]), [
    ['Today', ['1']],
    ['Tomorrow', ['2']],
  ]);
});

test('leagueOptions lists leagues in the usual order with counts', () => {
  assert.deepEqual(leagueOptions(WEEK).map((l) => [l.slug, l.count]), [['eng.1', 2], ['esp.1', 1], ['ita.1', 1]]);
  assert.equal(leagueOptions(WEEK)[0].name, 'Premier League');
});

test('percents add up to 100', () => {
  assert.deepEqual(percents({ home: 0.7734, draw: 0.1475, away: 0.0791 }), { home: 77, draw: 15, away: 8 });
  const p = percents({ home: 1 / 3, draw: 1 / 3, away: 1 / 3 });
  assert.equal(p.home + p.draw + p.away, 100);
  assert.deepEqual(percents(null), { home: 0, draw: 0, away: 0 });
});

test('pickLabel, confidence and weekSummary', () => {
  assert.equal(pickLabel(WEEK[0]), 'Real Madrid win');
  assert.equal(pickLabel(WEEK[3]), 'Arsenal win');
  assert.equal(pickLabel({ ...WEEK[0], pick: 'draw' }), 'Draw');
  assert.deepEqual(WEEK.map(confidence), ['clear', 'lean', 'close', 'lean']);
  const s = weekSummary(WEEK);
  assert.deepEqual({ total: s.total, clear: s.clear, lean: s.lean, close: s.close }, { total: 4, clear: 1, lean: 2, close: 1 });
  assert.equal(s.strongest.event_id, '3');
  assert.equal(weekSummary([]).strongest, null);
});

test('nextPredictions: matches still to come, soonest first, for one league or all', () => {
  const now = Date.parse('2026-12-14T18:00Z');
  const ids = (opts) => nextPredictions(WEEK, { now, ...opts }).map((m) => m.event_id);
  assert.deepEqual(ids(), ['2', '3', '4']);
  assert.deepEqual(ids({ limit: 2 }), ['2', '3']);
  assert.deepEqual(ids({ league: 'eng.1' }), ['2', '4']);
  assert.deepEqual(ids({ league: 'ita.1' }), []);
  assert.deepEqual(nextPredictions(undefined, { now }), []);
});
