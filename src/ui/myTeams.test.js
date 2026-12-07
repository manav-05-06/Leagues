import { test } from 'node:test';
import assert from 'node:assert/strict';
import { myTeamStatus, resultText } from './myTeams.js';

const day = (id, status, home, away, extra = {}) => ({
  id, status, kickoff: '2026-12-07T15:00Z', statusDetail: status === 'live' ? "67'" : '',
  homeTeamId: home, awayTeamId: away,
  homeTeam: { id: home, name: `Team ${home}`, abbr: `T${home}` },
  awayTeam: { id: away, name: `Team ${away}`, abbr: `T${away}` },
  score: status === 'upcoming' ? null : { home: '1', away: '0' },
  ...extra,
});
const sched = (id, state, extra = {}) => ({
  id, state, date: '2026-12-13T15:00Z', home: true, postponed: false,
  homeTeam: { id: '1', name: 'Reds', short: 'RED' }, awayTeam: { id: '2', name: 'Blues', short: 'BLU' },
  opponent: { id: '2', name: 'Blues', short: 'BLU' }, gf: null, ga: null, ...extra,
});

test('myTeamStatus: today\'s live game wins, next and last skip it', () => {
  const schedule = {
    live: null,
    upcoming: [sched('10', 'pre'), sched('11', 'pre')],
    results: [sched('9', 'post', { gf: 2, ga: 1, outcome: 'W' })],
  };
  const s = myTeamStatus('1', schedule, [day('10', 'live', '1', '2'), day('50', 'live', '3', '4')]);
  assert.equal(s.now.id, '10');
  assert.equal(s.now.state, 'live');
  assert.deepEqual(s.now.score, { home: '1', away: '0' });
  assert.equal(s.now.home.short, 'T1');
  assert.equal(s.next.id, '11');
  assert.equal(s.last.id, '9');
});

test('myTeamStatus: no game today gives next and last only', () => {
  const s = myTeamStatus('1', { live: null, upcoming: [sched('10', 'pre', { postponed: true }), sched('11', 'pre')], results: [] }, []);
  assert.equal(s.now, null);
  assert.equal(s.next.id, '11');
  assert.equal(s.last, null);
});

test('myTeamStatus: the schedule\'s live game when today\'s list lacks it', () => {
  const s = myTeamStatus('1', { live: sched('12', 'in', { gf: 0, ga: 2 }), upcoming: [], results: [] }, []);
  assert.equal(s.now.state, 'live');
  assert.deepEqual(s.now.score, { home: '0', away: '2' });
});

test('resultText: from the team\'s side', () => {
  assert.equal(resultText(sched('9', 'post', { gf: 2, ga: 1, outcome: 'W' })), 'W 2–1 v Blues');
  assert.equal(resultText(sched('9', 'post', { gf: 0, ga: 1, outcome: 'L', home: false })), 'L 0–1 at Blues');
  assert.equal(resultText(sched('9', 'pre')), '');
});
