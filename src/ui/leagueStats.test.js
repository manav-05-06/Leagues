import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSiteLeaders, parseCoreLeaders, withRanks, perGame } from './leagueStats.js';

const athlete = (id, name, team, apps, goals, assists) => ({
  athlete: {
    id, displayName: name, shortName: name.split(' ').pop(), jersey: '9',
    team: { id: team, displayName: `Team ${team}`, abbreviation: `T${team}`, logos: [{ href: `${team}.png` }] },
    statistics: [
      { name: 'appearances', value: apps },
      { name: 'totalGoals', value: goals },
      { name: 'goalAssists', value: assists },
    ],
  },
});

const site = {
  season: { displayName: '2026-27 English Premier League' },
  stats: [
    { name: 'goalsLeaders', leaders: [
      athlete('1', 'Striker One', '10', 14, 12, 1),
      athlete('2', 'Striker Two', '11', 12, 8, 4),
      athlete('3', 'Striker Three', '12', 14, 8, 0),
      athlete('9', 'Nobody Yet', '12', 3, 0, 0),
    ] },
    { name: 'assistsLeaders', leaders: [
      athlete('4', 'Creator Four', '10', 13, 1, 9),
      athlete('2', 'Striker Two', '11', 12, 8, 4),
    ] },
  ],
};

test('parseSiteLeaders: goals sorted, level goals go to fewer appearances, zeros dropped', () => {
  const { goals, season } = parseSiteLeaders(site);
  assert.equal(season, '2026-27 English Premier League');
  assert.deepEqual(goals.map((r) => [r.name, r.value, r.rank, r.tied]), [
    ['Striker One', 12, 1, false],
    ['Striker Two', 8, 2, true],
    ['Striker Three', 8, 2, true],
  ]);
  assert.deepEqual(goals[0].team, { id: '10', name: 'Team 10', abbr: 'T10', logo: '10.png' });
  assert.equal(goals[0].apps, 14);
});

test('parseSiteLeaders: goal contributions count each player once', () => {
  const { contributions, assists } = parseSiteLeaders(site);
  assert.deepEqual(assists.map((r) => [r.name, r.value]), [['Creator Four', 9], ['Striker Two', 4]]);
  assert.deepEqual(contributions.map((r) => [r.name, r.value]), [
    ['Striker One', 13],
    ['Striker Two', 12],
    ['Creator Four', 10],
    ['Striker Three', 8],
  ]);
});

test('parseSiteLeaders: empty or broken response gives empty lists', () => {
  assert.deepEqual(parseSiteLeaders(null), { season: '', goals: [], assists: [], contributions: [] });
});

test('withRanks: shared ranks skip the next places', () => {
  const rows = withRanks([{ value: 5 }, { value: 3 }, { value: 3 }, { value: 1 }]);
  assert.deepEqual(rows.map((r) => r.rank), [1, 2, 2, 4]);
});

test('parseCoreLeaders: ids from links, top N, zero values dropped', () => {
  const ref = (kind, id) => ({ $ref: `http://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.1/seasons/2026/${kind}/${id}?lang=en` });
  const json = {
    categories: [
      { name: 'saves', leaders: [
        { value: 61, athlete: ref('athletes', '284199'), team: ref('teams', '306') },
        { value: 40, athlete: ref('athletes', '5'), team: ref('teams', '7') },
      ] },
      { name: 'redCards', leaders: [{ value: 0, athlete: ref('athletes', '6'), team: ref('teams', '7') }] },
    ],
  };
  const out = parseCoreLeaders(json, 1);
  assert.equal(out.saves.length, 1);
  assert.equal(out.saves[0].athleteId, '284199');
  assert.equal(out.saves[0].teamId, '306');
  assert.equal(out.saves[0].value, 61);
  assert.deepEqual(out.redCards, []);
  assert.deepEqual(out.yellowCards, []);
});

test('perGame: two decimals, blank without appearances', () => {
  assert.equal(perGame(12, 14), '0.86');
  assert.equal(perGame(3, 0), '');
});
