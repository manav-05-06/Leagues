import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teamMatch, teamSchedule, squadByPosition, withDayScores } from './teamPage.js';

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

test('seasonLeaders: top players per stat, empty categories dropped', async () => {
  const { seasonLeaders } = await import('./teamPage.js');
  const p = (id, jersey, stats) => ({ id, name: `P${id}`, jersey, stats: { apps: 0, goals: 0, assists: 0, yellow: 0, red: 0, ...stats } });
  const l = seasonLeaders([
    p('1', '9', { apps: 14, goals: 4, assists: 1 }),
    p('2', '7', { apps: 7, goals: 4, yellow: 2 }),
    p('3', '8', { apps: 14, goals: 3, red: 1 }),
  ]);
  const by = Object.fromEntries(l.map((c) => [c.key, c.players.map((x) => x.id)]));
  assert.deepEqual(by.goals, ['2', '1', '3'], 'tie on 4 goes to fewer appearances');
  assert.deepEqual(by.assists, ['1']);
  assert.deepEqual(by.cards, ['3', '2'], 'a red counts as three yellows');
  assert.equal(l.find((c) => c.key === 'cards').players[0].text, '1 red');
  assert.deepEqual(seasonLeaders([]), []);
});

test('standingSlice: the team with two either side, clamped at the ends', async () => {
  const { standingSlice } = await import('./teamPage.js');
  const entries = Array.from({ length: 10 }, (_, i) => ({ rank: i + 1, team: { id: String(100 + i) } }));
  const mid = standingSlice(entries, '105');
  assert.deepEqual(mid.rows.map((r) => r.rank), [4, 5, 6, 7, 8]);
  assert.equal(mid.rows.find((r) => r.isTeam).rank, 6);
  assert.deepEqual(standingSlice(entries, '100').rows.map((r) => r.rank), [1, 2, 3, 4, 5]);
  assert.deepEqual(standingSlice(entries, '109').rows.map((r) => r.rank), [6, 7, 8, 9, 10]);
  assert.equal(standingSlice(entries, '999'), null);
});

test('formSummary and kickoffText', async () => {
  const { formSummary, kickoffText } = await import('./teamPage.js');
  assert.deepEqual(formSummary([{ outcome: 'W', gf: 2, ga: 0 }, { outcome: 'L', gf: 1, ga: 3 }]), { w: 1, d: 0, l: 1, gf: 3, ga: 3 });
  const now = new Date(2026, 11, 7, 12, 0).getTime();
  assert.equal(kickoffText(new Date(2026, 11, 7, 14, 30), now).countdown, 'in 2h 30m');
  assert.match(kickoffText(new Date(2026, 11, 7, 14, 30), now).when, /^Today /);
  assert.match(kickoffText(new Date(2026, 11, 8, 15, 0), now).when, /^Tomorrow /);
  assert.equal(kickoffText(new Date(2026, 11, 10, 15, 0), now).countdown, 'in 3 days');
});

test('withDayScores: the day scoreboard brings a live or just-finished game up to date', () => {
  const g = (id, state, date, extra = {}) => ({ id, state, date, home: true, gf: null, ga: null, outcome: null, detail: '', ...extra });
  const schedule = {
    live: null,
    upcoming: [g('a', 'pre', '2026-12-09T22:00:00Z'), g('b', 'pre', '2026-12-13T15:00:00Z')],
    results: [g('old', 'post', '2026-12-06T15:00:00Z', { gf: 1, ga: 0, outcome: 'W' })],
  };
  // Kicked off before midnight, still on: shows live with the score and minute.
  const live = withDayScores(schedule, [{ id: 'a', status: 'live', statusDetail: "61'", score: { home: '0', away: '2' } }]);
  assert.equal(live.live.id, 'a');
  assert.deepEqual([live.live.gf, live.live.ga, live.live.detail], [0, 2, "61'"]);
  assert.deepEqual(live.upcoming.map((m) => m.id), ['b']);
  // Then full time: moves to the front of the results.
  const done = withDayScores(schedule, [{ id: 'a', status: 'finished', statusDetail: 'FT', score: { home: '0', away: '2' } }]);
  assert.equal(done.live, null);
  assert.deepEqual(done.results.map((m) => [m.id, m.outcome]), [['a', 'L'], ['old', 'W']]);
  assert.deepEqual(withDayScores(schedule, [{ id: 'a', status: 'finished', score: { home: '1', away: '1' } }], { results: 1 }).results.map((m) => m.id), ['a']);
  // Nothing on the day list for this team: unchanged.
  assert.equal(withDayScores(schedule, [{ id: 'zzz', status: 'live' }]), schedule);
});

test('squadSummary and sortSquad', async () => {
  const { squadSummary, sortSquad } = await import('./teamPage.js');
  const squad = [
    { id: '1', jersey: '7', age: '25', nationality: 'England', stats: { apps: 7, goals: 3, assists: 0 } },
    { id: '2', jersey: '29', age: '27', nationality: 'Germany', injured: true, stats: { apps: 14, goals: 4, assists: 1 } },
    { id: '3', jersey: '41', age: '26', nationality: 'England', stats: { apps: 13, goals: 0, assists: 6 } },
    { id: '4', jersey: '56', age: '', nationality: '', stats: null },
    { id: '5', jersey: '10', age: '27', nationality: 'England', stats: { apps: 11, goals: 3, assists: 0 } },
  ];
  assert.deepEqual(squadSummary(squad), { count: 5, avgAge: '26.3', nations: 2, injured: 1 });
  assert.deepEqual(squadSummary([]), { count: 0, avgAge: null, nations: 0, injured: 0 });
  assert.deepEqual(sortSquad(squad, 'goals').map((p) => p.id), ['2', '5', '1', '3', '4'], 'level on goals: more games first');
  assert.deepEqual(sortSquad(squad, 'assists').map((p) => p.id)[0], '3');
});
