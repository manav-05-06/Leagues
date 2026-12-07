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

test('teamLeaders: attack, defence, clean sheets and form', async () => {
  const { teamLeaders } = await import('./leagueStats.js');
  const entry = (id, name, played, gf, ga, form = '') => ({
    team: { id, name, logo: `${id}.png` },
    stats: { played: String(played), goalsFor: String(gf), goalsAgainst: String(ga), form },
  });
  const entries = [
    entry('1', 'Reds', 3, 7, 1),
    entry('2', 'Blues', 3, 3, 0),
    entry('3', 'Greens', 3, 1, 10),
    entry('4', 'Not started', 0, 0, 0),
  ];
  const m = (day, home, away, h, a) => ({
    status: 'finished', kickoff: `2026-09-0${day}T15:00Z`, homeTeamId: home, awayTeamId: away, score: { home: String(h), away: String(a) },
  });
  const matches = [
    m(1, '1', '3', 4, 0),
    m(2, '2', '3', 2, 0),
    m(3, '1', '2', 0, 0),
    m(4, '3', '1', 1, 3),
    m(5, '2', '3', 1, 0),
    { status: 'upcoming', kickoff: '2026-09-09T15:00Z', homeTeamId: '1', awayTeamId: '2', score: null },
  ];
  const t = teamLeaders(entries, matches);

  assert.deepEqual(t.attack.map((r) => [r.name, r.value]), [['Reds', 7], ['Blues', 3], ['Greens', 1]]);
  assert.equal(t.attack[0].detail, '2.33 a game');
  assert.deepEqual(t.defence.map((r) => [r.name, r.value]), [['Blues', 0], ['Reds', 1], ['Greens', 10]]);
  assert.deepEqual(t.cleanSheets.map((r) => [r.name, r.value, r.detail]), [['Blues', 3, 'in 3 games'], ['Reds', 2, 'in 3 games']]);
  assert.deepEqual(t.form.map((r) => [r.name, r.value, r.results.join('')]), [['Blues', 7, 'WDW'], ['Reds', 7, 'WDW'], ['Greens', 0, 'LLLL']]);
  assert.equal(t.form[0].rank, 1);
  assert.equal(t.form[1].rank, 1);
});

test('teamLeaders: form falls back to the table when there are no matches', async () => {
  const { teamLeaders } = await import('./leagueStats.js');
  const t = teamLeaders([{ team: { id: '1', name: 'Reds' }, stats: { played: '5', goalsFor: '5', goalsAgainst: '2', form: 'WLDWW' } }], []);
  // Newest first in ESPN's string: shown oldest first.
  assert.deepEqual(t.form[0].results, ['W', 'W', 'D', 'L', 'W']);
  assert.equal(t.form[0].value, 10);
  assert.deepEqual(t.cleanSheets, []);
});
