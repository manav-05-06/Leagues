import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teamMatch, teamSchedule, squadByPosition } from './teamPage.js';

const team = (id, name, homeAway, score, winner) => ({
  id, homeAway, winner, score: score == null ? undefined : { displayValue: String(score) },
  team: { id, displayName: name, abbreviation: name.slice(0, 3).toUpperCase(), logos: [{ href: `${id}.png` }] },
});
const ev = (id, date, state, competitors, league = 'Premier League') => ({
  id, date, league: { abbreviation: league },
  competitions: [{ status: { type: { state, completed: state === 'post', shortDetail: state === 'post' ? 'FT' : '' } }, competitors }],
});

const events = [
  ev('1', '2026-11-01T15:00Z', 'post', [team('364', 'Liverpool', 'home', 2, true), team('359', 'Arsenal', 'away', 1, false)]),
  ev('2', '2026-11-08T15:00Z', 'post', [team('360', 'Man Utd', 'home', 1), team('364', 'Liverpool', 'away', 1)]),
  ev('3', '2026-11-22T15:00Z', 'post', [team('363', 'Chelsea', 'home', 1, false), team('364', 'Liverpool', 'away', 1, true)], 'FA Cup'),
  ev('4', '2026-12-05T18:00Z', 'pre', [team('364', 'Liverpool', 'home'), team('363', 'Chelsea', 'away')]),
  ev('5', '2026-12-12T15:00Z', 'pre', [team('366', 'Sunderland', 'home'), team('364', 'Liverpool', 'away')]),
];

test('teamMatch reads the match from the team\'s side', () => {
  const m = teamMatch(events[1], '364');
  assert.deepEqual([m.home, m.opponent.name, m.gf, m.ga, m.outcome], [false, 'Man Utd', 1, 1, 'D']);
  assert.equal(m.homeTeam.name, 'Man Utd');
  assert.equal(teamMatch(events[0], '999'), null);
});

test('a level score won on penalties counts as a win', () => {
  assert.equal(teamMatch(events[2], '364').outcome, 'W');
  assert.equal(teamMatch(events[2], '363').outcome, 'L');
});

test('teamSchedule: newest results first, next fixtures soonest first, no duplicates', () => {
  const s = teamSchedule([...events, events[0], events[3]], '364');
  assert.deepEqual(s.results.map((m) => [m.id, m.outcome]), [['3', 'W'], ['2', 'D'], ['1', 'W']]);
  assert.deepEqual(s.upcoming.map((m) => [m.id, m.home, m.opponent.name]), [['4', true, 'Chelsea'], ['5', false, 'Sunderland']]);
  assert.equal(s.live, null);
  assert.equal(s.results[0].competition, 'FA Cup');
  assert.deepEqual(teamSchedule(null, '1'), { live: null, upcoming: [], results: [] });
});

test('squadByPosition orders by shirt number and drops empty groups', () => {
  const g = squadByPosition([
    { id: 'a', name: 'Bee', pos: 'D', jersey: '4' },
    { id: 'b', name: 'Cee', pos: 'D', jersey: '' },
    { id: 'c', name: 'Ay', pos: 'D', jersey: '2' },
    { id: 'd', name: 'Gee', pos: 'G', jersey: '1' },
    { id: 'e', name: 'Odd', pos: 'X', jersey: '8' },
  ]);
  assert.deepEqual(g.map((x) => [x.key, x.players.map((p) => p.name)]), [['G', ['Gee']], ['D', ['Ay', 'Bee', 'Cee']], ['M', ['Odd']]]);
});
