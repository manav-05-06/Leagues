import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  statusCell,
  winnerSide,
  countdown,
  sortMatches,
  leagueOrder,
  groupByLeague,
  groupByDate,
} from './matchFormat.js';

test('statusCell formats live, finished, upcoming and postponed matches', () => {
  // Live
  assert.deepEqual(statusCell({ status: 'live', statusDetail: "67'" }), { text: "67'", isLive: true });
  assert.deepEqual(statusCell({ status: 'live', statusDetail: "45'+2'" }), { text: "45'+2'", isLive: true });
  assert.deepEqual(statusCell({ status: 'live', statusDetail: "Halftime" }), { text: "HT", isLive: true });

  // Finished
  assert.deepEqual(statusCell({ status: 'finished', statusDetail: "Final" }), { text: "FT", isLive: false });
  assert.deepEqual(statusCell({ status: 'finished', statusDetail: "AET" }), { text: "AET", isLive: false });
  assert.deepEqual(statusCell({ status: 'finished', statusDetail: "Shootout - 4-3 Pens" }), { text: "Pens", isLive: false });

  // Postponed
  const ppd = statusCell({ status: 'postponed', statusDetail: "Postponed due to weather" });
  assert.equal(ppd.text, 'PPD');
  assert.equal(ppd.isLive, false);

  // Upcoming
  const upcoming = statusCell({ status: 'upcoming', kickoff: '2026-11-23T17:30:00Z' });
  assert.match(upcoming.text, /^\d{2}:\d{2}$/);
});

test('winnerSide determines home, away, or draw', () => {
  assert.equal(winnerSide({ status: 'finished', homeTeam: { score: '2' }, awayTeam: { score: '1' } }), 'home');
  assert.equal(winnerSide({ status: 'finished', homeTeam: { score: '0' }, awayTeam: { score: '3' } }), 'away');
  assert.equal(winnerSide({ status: 'finished', homeTeam: { score: '2' }, awayTeam: { score: '2' } }), null);
  assert.equal(winnerSide({ status: 'live', homeTeam: { score: '2' }, awayTeam: { score: '1' } }), null);
});

test('countdown calculates hours and minutes', () => {
  const now = new Date('2026-11-23T12:00:00Z');
  assert.equal(countdown('2026-11-23T14:15:00Z', now), 'in 2h 15m');
  assert.equal(countdown('2026-11-23T12:45:00Z', now), 'in 45m');
  assert.equal(countdown('2026-11-23T11:00:00Z', now), null); // past
  assert.equal(countdown('2026-11-25T12:00:00Z', now), null); // > 24h
});

test('sortMatches prioritizes live -> upcoming -> finished -> postponed', () => {
  const matches = [
    { id: '1', status: 'finished', kickoff: '2026-11-23T10:00:00Z' },
    { id: '2', status: 'live', kickoff: '2026-11-23T12:00:00Z' },
    { id: '3', status: 'upcoming', kickoff: '2026-11-23T18:00:00Z' },
    { id: '4', status: 'upcoming', kickoff: '2026-11-23T15:00:00Z' },
    { id: '5', status: 'postponed' },
  ];
  const sorted = sortMatches(matches);
  assert.deepEqual(sorted.map((m) => m.id), ['2', '4', '3', '1', '5']);
});

test('leagueOrder ranks default chip leagues first, then others', () => {
  assert.equal(leagueOrder('eng.1') < leagueOrder('esp.1'), true);
  assert.equal(leagueOrder('esp.1') < leagueOrder('ger.1'), true);
  assert.equal(leagueOrder('ger.1') < leagueOrder('ned.1'), true);
});

test('groupByLeague groups and sorts by competition rank', () => {
  const matches = [
    { id: '1', leagueSlug: 'ned.1', league: 'Eredivisie', status: 'upcoming' },
    { id: '2', leagueSlug: 'eng.1', league: 'Premier League', status: 'live' },
  ];
  const groups = groupByLeague(matches);
  assert.equal(groups[0].id, 'eng.1');
  assert.equal(groups[1].id, 'ned.1');
});

test('groupByDate groups matches by date', () => {
  const matches = [
    { id: '1', kickoff: '2026-11-23T15:00:00Z', status: 'upcoming' },
    { id: '2', kickoff: '2026-11-24T18:00:00Z', status: 'upcoming' },
  ];
  const groups = groupByDate(matches);
  assert.equal(groups.length, 2);
});

test('groupByDate: fixtures first (soonest first), then results (newest first), undated last', () => {
  const at = (day, hour = 15) => `2026-12-${String(day).padStart(2, '0')}T${hour}:00:00`;
  const matches = [
    { id: 'aug', kickoff: '2026-08-22T15:00:00', status: 'finished' },
    { id: 'r5', kickoff: at(5), status: 'finished' },
    { id: 'r9', kickoff: at(9), status: 'finished' },
    { id: 'u20', kickoff: at(20), status: 'upcoming' },
    { id: 'u13', kickoff: at(13), status: 'upcoming' },
    { id: 'today-done', kickoff: at(11, 12), status: 'finished' },
    { id: 'today-later', kickoff: at(11, 20), status: 'upcoming' },
    { id: 'live-yday', kickoff: at(10, 23), status: 'live' },
    { id: 'tbd', kickoff: null, status: 'postponed' },
  ];
  const groups = groupByDate(matches, '2026-12-11');
  assert.deepEqual(groups.map((g) => g.id), [
    '2026-12-10', // still live, from before midnight
    '2026-12-11', // today: one played, one to come
    '2026-12-13',
    '2026-12-20',
    '2026-12-09', // results from here, newest first
    '2026-12-05',
    '2026-08-22',
    'unknown',
  ]);
  // Within today: the game to come before the one already played.
  assert.deepEqual(groups[1].matches.map((m) => m.id), ['today-later', 'today-done']);
});
