import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  competitionName, parseSeasonLog, seasonsFromLog, statNumbers, sumNumbers, playedIn, statTiles, careerSpan,
  isNationalTeam, mergeRecords, overCounted, seasonRows, seasonTotals, teamTotals, nationalRows,
} from './playerCareer.js';

const CORE = 'http://sports.core.api.espn.com/v2/sports/soccer';
// One statisticslog entry, as ESPN sends it: the total of all the player's teams, then this team's own.
const logEntry = (slug, year, team, type = 1, athlete = '11066') => ({
  season: { $ref: `${CORE}/leagues/${slug}/seasons/${year}?lang=en&region=us` },
  statistics: [
    {
      type: 'total',
      team: { $ref: `${CORE}/leagues/${slug}/seasons/${year}/teams/${team}?lang=en&region=us` },
      statistics: { $ref: `${CORE}/leagues/${slug}/seasons/${year}/types/${type}/athletes/${athlete}/statistics/1?lang=en&region=us` },
    },
    {
      type: 'team',
      team: { $ref: `${CORE}/leagues/${slug}/seasons/${year}/teams/${team}?lang=en&region=us` },
      statistics: { $ref: `${CORE}/leagues/${slug}/seasons/${year}/types/${type}/teams/${team}/athletes/${athlete}/statistics/1?lang=en&region=us` },
    },
  ],
});
const url = (slug, year, team, type = 1) => `https://sports.core.api.espn.com/v2/sports/soccer/leagues/${slug}/seasons/${year}/types/${type}/teams/${team}/athletes/11066/statistics/1`;
// ESPN's statistics answer: categories of { name, value }.
const stats = (o) => ({
  splits: { name: 'Total', categories: [{ name: 'all', stats: Object.entries(o).map(([name, value]) => ({ name, value, displayValue: String(value) })) }] },
});

test('competitionName: known ones by name, others from the slug', () => {
  assert.equal(competitionName('eng.1'), 'Premier League');
  assert.equal(competitionName('fifa.world'), 'World Cup');
  assert.equal(competitionName('fifa.worldq.uefa'), 'World Cup qualifying');
  assert.equal(competitionName('caf.nations'), 'Africa Cup of Nations');
  assert.equal(competitionName('esp.joan_gamper'), 'Joan Gamper');
  assert.equal(competitionName('bel.1'), 'BEL.1');
});

test('parseSeasonLog: each team\u2019s own numbers, friendlies and youth football left out', () => {
  const log = { entries: [
    logEntry('fifa.world', '1998', '478'),
    // Moved in January: ESPN lists the league once for each club.
    logEntry('eng.1', '2024', '360'),
    logEntry('eng.1', '2024', '362'),
    logEntry('eng.1', '2024', '362'), // listed twice
    logEntry('club.friendly', '2005', '86'),
    logEntry('friendly.emirates_cup', '2025', '359'),
    logEntry('global.champs_cup', '2018', '360'),
    logEntry('uefa.euro.u19', '2019', '19232'),
    logEntry('uefa.euro_u21', '2017', '4150'),
    logEntry('fifa.olympics', '2020', '202'),
    logEntry('eng.league_cup', '2026', '359', 2),
    { season: {}, statistics: [] },
  ] };
  assert.deepEqual(parseSeasonLog(log), [
    { slug: 'fifa.world', year: '1998', teamId: '478', url: url('fifa.world', '1998', '478') },
    { slug: 'eng.1', year: '2024', teamId: '360', url: url('eng.1', '2024', '360') },
    { slug: 'eng.1', year: '2024', teamId: '362', url: url('eng.1', '2024', '362') },
    { slug: 'eng.league_cup', year: '2026', teamId: '359', url: url('eng.league_cup', '2026', '359', 2) },
  ]);
  assert.deepEqual(parseSeasonLog(null), []);
  // An entry with only the total still counts.
  const [total] = parseSeasonLog({ entries: [{ statistics: [logEntry('esp.1', '2005', '86').statistics[0]] }] });
  assert.deepEqual([total.teamId, total.url.endsWith('/types/1/athletes/11066/statistics/1')], ['86', true]);
});

test('seasonsFromLog: club seasons, newest first; national-team football is kept apart', () => {
  const entries = parseSeasonLog({ entries: [
    logEntry('esp.1', '2005', '86'), logEntry('uefa.champions', '2005', '86'),
    logEntry('fifa.world', '2006', '478'), logEntry('fifa.friendly', '2005', '478'),
    logEntry('esp.1', '2004', '86'), logEntry('fifa.world', '1998', '478'),
  ] });
  const seasons = seasonsFromLog(entries);
  assert.deepEqual(seasons.map((s) => [s.year, s.label, s.entries.map((e) => e.slug)]), [
    ['2005', '2005\u201306', ['esp.1', 'uefa.champions']],
    ['2004', '2004\u201305', ['esp.1']],
  ]);
  assert.deepEqual(careerSpan(entries), { from: 1998, to: 2006 });
  assert.equal(careerSpan([]), null);
  // Only internationals in ESPN's records: they are the seasons.
  assert.deepEqual(seasonsFromLog(parseSeasonLog({ entries: [logEntry('fifa.world', '1998', '478')] })).map((s) => s.label), ['1998']);
});

test('seasonsFromLog: a summer Club World Cup closes a European season, not a calendar one', () => {
  const labels = (entries) => seasonsFromLog(parseSeasonLog({ entries })).map((s) => [s.label, s.entries.map((e) => e.slug)]);
  assert.deepEqual(labels([logEntry('eng.1', '2024', '382'), logEntry('fifa.cwc', '2025', '382'), logEntry('eng.1', '2025', '382')]), [
    ['2025\u201326', ['eng.1']],
    ['2024\u201325', ['eng.1', 'fifa.cwc']],
  ]);
  assert.deepEqual(labels([logEntry('usa.1', '2025', '20232'), logEntry('fifa.cwc', '2025', '20232'), logEntry('concacaf.leagues.cup', '2025', '20232'), logEntry('campeones.cup', '2025', '20232')]), [
    ['2025', ['usa.1', 'fifa.cwc', 'concacaf.leagues.cup', 'campeones.cup']],
  ]);
  // The December tournament stays in the season it is played in.
  assert.deepEqual(labels([logEntry('esp.1', '2015', '86'), logEntry('fifa.cwc', '2016', '86'), logEntry('esp.1', '2016', '86')]), [
    ['2016\u201317', ['fifa.cwc', 'esp.1']],
    ['2015\u201316', ['esp.1']],
  ]);
  assert.equal(isNationalTeam('fifa.cwc'), false);
  assert.equal(isNationalTeam('concacaf.champions'), false);
  assert.equal(isNationalTeam('conmebol.america'), true);
});

test('statNumbers: a recent season, every number ESPN sends', () => {
  const n = statNumbers(stats({ appearances: 32, starts: 26, subIns: 6, totalGoals: 7, goalAssists: 5, totalShots: 71, shotsOnTarget: 27, shotAssists: 40, yellowCards: 2, redCards: 0, saves: 0, goalsConceded: 16, cleanSheet: 8 }));
  assert.deepEqual(
    [n.apps, n.starts, n.goals, n.assists, n.shots, n.onTarget, n.chances, n.yellow, n.red],
    [32, 26, 7, 5, 71, 27, 40, 2, 0],
  );
});

test('statNumbers: an old season with goals from "no shots" leaves shots and assists unknown', () => {
  // Zidane, LaLiga 2003-04: ESPN only kept appearances, goals and cards.
  const n = statNumbers(stats({ appearances: 33, starts: 33, subIns: 0, totalGoals: 6, goalAssists: 0, totalShots: 0, shotsOnTarget: 0, shotAssists: 0, yellowCards: 6, redCards: 1, saves: 0, goalsConceded: 0, cleanSheet: 0 }));
  assert.equal(n.goals, 6);
  assert.equal(n.shots, null);
  assert.equal(n.assists, null);
  assert.equal(n.saves, null);
  // 2005-06: assists and shots were kept, chances created weren't.
  const later = statNumbers(stats({ appearances: 29, totalGoals: 9, goalAssists: 10, totalShots: 36, shotsOnTarget: 9, shotAssists: 0 }));
  assert.equal(later.assists, 10);
  assert.equal(later.chances, null);
});

test('statNumbers: saves ESPN lost are unknown, not a small number', () => {
  const keeper = (o) => statNumbers(stats({ goalsConceded: 23, cleanSheet: 20, ...o })).saves;
  assert.equal(keeper({ appearances: 36, saves: 4 }), null);
  assert.equal(keeper({ appearances: 34, saves: 24 }), null);
  assert.equal(keeper({ appearances: 13, saves: 0 }), null);
  assert.equal(keeper({ appearances: 34, saves: 96 }), 96);
  // A few games can go by with little to do.
  assert.equal(keeper({ appearances: 4, saves: 3 }), 3);
});

test('statNumbers: all-time totals have no assists or shots; starts come from appearances less sub appearances', () => {
  const n = statNumbers(stats({ appearances: 333, subIns: 52, totalGoals: 97, yellowCards: 33, redCards: 0, shotAssists: 522 }));
  assert.equal(n.assists, null);
  assert.equal(n.shots, null);
  assert.equal(n.starts, 281);
  assert.equal(n.chances, 522);
  // Zidane's all-time numbers: chances created weren't kept back then.
  assert.equal(statNumbers(stats({ appearances: 234, totalGoals: 59, shotAssists: 0 })).chances, null);
});

test('sumNumbers adds a season’s competitions; unknown stays unknown', () => {
  const total = sumNumbers([
    { apps: 7, goals: 3, assists: 0, shots: null },
    { apps: 2, goals: 1, assists: 1, shots: null },
  ]);
  assert.equal(total.apps, 9);
  assert.equal(total.goals, 4);
  assert.equal(total.assists, 1);
  assert.equal(total.shots, null);
  assert.deepEqual(total.floor, []);
  // Zidane 2003-04: LaLiga has no assists on record, his friendlies send 0.
  const old = sumNumbers([{ apps: 33, goals: 6, assists: null }, { apps: 6, goals: 0, assists: 0 }]);
  assert.equal(old.assists, null, 'a 0 from the friendlies says nothing');
  const some = sumNumbers([{ apps: 29, assists: 10 }, { apps: 1, assists: null }]);
  assert.equal(some.assists, 10);
  assert.deepEqual(some.floor, ['assists']);
  assert.deepEqual(statTiles(some).map((t) => `${t.label} ${t.value}`), ['Apps 30', 'Assists 10+']);
  // Added up again (a career's seasons): still "at least".
  assert.deepEqual(sumNumbers([some, { apps: 5, assists: 2 }]).floor, ['assists']);
  assert.equal(playedIn({ apps: 0, goals: 0 }), false);
  assert.equal(playedIn({ apps: 1 }), true);
});

test('statTiles: season and all-time tiles, outfield and goalkeeper', () => {
  const season = { apps: 32, goals: 7, assists: 5, shots: 71, onTarget: 27, yellow: 2, red: 0 };
  assert.deepEqual(statTiles(season).map((t) => `${t.label} ${t.value}`), ['Apps 32', 'Goals 7', 'Assists 5', 'Shots 71', 'On target 27', 'Yellow cards 2']);
  const career = { apps: 234, starts: 225, goals: 59, assists: null, chances: null, yellow: 32, red: 4 };
  assert.deepEqual(statTiles(career, { view: 'career' }).map((t) => `${t.label} ${t.value}`), ['Apps 234', 'Starts 225', 'Goals 59', 'Goals a game 0.25', 'Yellow cards 32', 'Red cards 4']);
  const keeper = { apps: 37, cleanSheets: 19, saves: 60, conceded: 26, yellow: 1, red: 0 };
  assert.deepEqual(statTiles(keeper, { isKeeper: true }).map((t) => t.label), ['Apps', 'Clean sheets', 'Saves', 'Conceded', 'Yellow cards']);
  assert.deepEqual(statTiles(null), []);
});

const record = (slug, year, teamId, numbers) => ({ slug, year, teamId, numbers: { floor: [], ...numbers } });

test('mergeRecords: a cup\u2019s stages become one record', () => {
  const merged = mergeRecords([
    record('eng.fa', '2016', '367', { apps: 3, goals: 4 }),
    record('eng.fa', '2016', '367', { apps: 1, goals: 0 }),
    record('eng.1', '2016', '367', { apps: 30, goals: 29 }),
  ]);
  assert.deepEqual(merged.map((r) => [r.slug, r.numbers.apps, r.numbers.goals]), [['eng.fa', 4, 4], ['eng.1', 30, 29]]);
});

// One match in ESPN's match list.
const item = (slug, event, teamId, played = true) => ({
  event: { $ref: `${CORE}/leagues/${slug}/events/${event}?lang=en` },
  teamId,
  played,
  statistics: { $ref: `${CORE}/leagues/${slug}/events/${event}/competitions/${event}/competitors/${teamId}/roster/1/statistics/0?lang=en` },
});

test('overCounted: only cup records two or more games over the matches listed', () => {
  const copa = record('conmebol.america', '2019', '202', { apps: 4, goals: 2 });
  const league = record('esp.1', '2019', '83', { apps: 33, goals: 25 });
  const offByOne = record('uefa.champions', '2019', '83', { apps: 3, goals: 0 });
  const unlisted = record('esp.super_cup', '2019', '83', { apps: 4, goals: 0 });
  const items = [
    item('conmebol.america', 1, '202'), item('conmebol.america', 2, '202'), item('conmebol.america', 3, '202', false),
    item('esp.1', 4, '83'), item('uefa.champions', 5, '83'), item('uefa.champions', 6, '83'),
  ];
  const [only, ...rest] = overCounted([copa, league, offByOne, unlisted], items);
  assert.equal(rest.length, 0);
  assert.equal(only.record, copa);
  assert.deepEqual(only.urls.map((u) => u.match(/events\/(\d+)/)[1]), ['1', '2']);
  assert.ok(only.urls[0].startsWith('https://') && !only.urls[0].includes('?'));
  assert.deepEqual(overCounted([copa], undefined), []);
});

const career = [
  record('esp.1', '2005', '86', { apps: 29, goals: 9, assists: 10 }),
  record('uefa.champions', '2005', '86', { apps: 4, goals: 0, assists: null }),
  record('eng.1', '2024', '360', { apps: 15, goals: 4, assists: 1 }),
  record('eng.1', '2024', '362', { apps: 17, goals: 2, assists: 2 }),
  record('fifa.world', '2006', '478', { apps: 6, goals: 3, assists: 1 }),
  record('fifa.world', '1998', '478', { apps: 5, goals: 2, assists: null }),
];

test('seasonRows: a row for each team in each season', () => {
  const rows = seasonRows(seasonsFromLog(career), career);
  assert.deepEqual(rows.map((r) => `${r.label} ${r.teamId} ${r.numbers.apps}/${r.numbers.goals}`), [
    '2024\u201325 362 17/2',
    '2024\u201325 360 15/4',
    '2005\u201306 86 33/9',
  ]);
  assert.deepEqual(rows[2].numbers.floor, ['assists']);
});

test('seasonTotals: a season over all its teams, oldest first', () => {
  assert.deepEqual(seasonTotals(seasonsFromLog(career), career).map((s) => `${s.label} ${s.numbers.apps}/${s.numbers.goals}`), [
    '2005\u201306 33/9',
    '2024\u201325 32/6',
  ]);
  assert.deepEqual(seasonTotals(seasonsFromLog(career), []), []);
});

test('teamTotals: clubs first, latest first, with their years; then the national team', () => {
  assert.deepEqual(teamTotals(career).map((t) => [t.teamId, t.national, t.from, t.to, t.numbers.apps]), [
    ['360', false, 2024, 2025, 15],
    ['362', false, 2024, 2025, 17],
    ['86', false, 2005, 2006, 33],
    ['478', true, 1998, 2006, 11],
  ]);
  assert.deepEqual(teamTotals([]), []);
});

test('nationalRows: tournament by tournament, newest first', () => {
  assert.deepEqual(nationalRows(career).map((r) => `${r.slug} ${r.year}`), ['fifa.world 2006', 'fifa.world 1998']);
});
