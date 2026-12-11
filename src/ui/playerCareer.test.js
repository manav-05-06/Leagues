import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  competitionName, parseSeasonLog, seasonsFromLog, statNumbers, sumNumbers, playedIn, statTiles, careerSpan, seasonTeams, historyTotals,
} from './playerCareer.js';

const CORE = 'http://sports.core.api.espn.com/v2/sports/soccer';
// One statisticslog entry, as ESPN sends it (its links point at the "home" split, /statistics/1).
const logEntry = (slug, year, team, type = 1, athlete = '11066') => ({
  season: { $ref: `${CORE}/leagues/${slug}/seasons/${year}?lang=en&region=us` },
  statistics: [
    {
      type: 'total',
      team: { $ref: `${CORE}/leagues/${slug}/seasons/${year}/teams/${team}?lang=en&region=us` },
      statistics: { $ref: `${CORE}/leagues/${slug}/seasons/${year}/types/${type}/athletes/${athlete}/statistics/1?lang=en&region=us` },
    },
    { type: 'team', team: { $ref: `${CORE}/leagues/${slug}/seasons/${year}/teams/${team}` } },
  ],
});
// ESPN's statistics answer: categories of { name, value }.
const stats = (o) => ({
  splits: { name: 'Total', categories: [{ name: 'all', stats: Object.entries(o).map(([name, value]) => ({ name, value, displayValue: String(value) })) }] },
});

test('competitionName: known ones by name, others from the slug', () => {
  assert.equal(competitionName('eng.1'), 'Premier League');
  assert.equal(competitionName('fifa.world'), 'World Cup');
  assert.equal(competitionName('fifa.worldq.uefa'), 'World Cup qualifying');
  assert.equal(competitionName('esp.joan_gamper'), 'Joan Gamper');
  assert.equal(competitionName('bel.1'), 'BEL.1');
});

test('parseSeasonLog: the season totals of every competition, club friendlies left out', () => {
  const log = { entries: [
    logEntry('fifa.world', '1998', '478'),
    logEntry('esp.1', '2005', '86'),
    logEntry('esp.1', '2005', '86'), // listed twice
    logEntry('club.friendly', '2005', '86'),
    logEntry('friendly.emirates_cup', '2025', '359'),
    logEntry('eng.league_cup', '2026', '359', 2),
    { season: {}, statistics: [] },
  ] };
  assert.deepEqual(parseSeasonLog(log), [
    { slug: 'fifa.world', year: '1998', teamId: '478', url: 'https://sports.core.api.espn.com/v2/sports/soccer/leagues/fifa.world/seasons/1998/types/1/athletes/11066/statistics' },
    { slug: 'esp.1', year: '2005', teamId: '86', url: 'https://sports.core.api.espn.com/v2/sports/soccer/leagues/esp.1/seasons/2005/types/1/athletes/11066/statistics' },
    { slug: 'eng.league_cup', year: '2026', teamId: '359', url: 'https://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.league_cup/seasons/2026/types/2/athletes/11066/statistics' },
  ]);
  assert.deepEqual(parseSeasonLog(null), []);
});

test('seasonsFromLog: newest first; a summer tournament joins the season it ends', () => {
  // Zidane: Real Madrid 2005-06, then the 2006 World Cup and the friendlies before it.
  const entries = parseSeasonLog({ entries: [
    logEntry('esp.1', '2005', '86'), logEntry('fifa.friendly', '2005', '478'),
    logEntry('fifa.world', '2006', '478'), logEntry('fifa.friendly', '2006', '478'),
    logEntry('fifa.world', '1998', '478'),
  ] });
  const seasons = seasonsFromLog(entries);
  assert.deepEqual(seasons.map((s) => [s.year, s.label, s.entries.map((e) => `${e.slug} ${e.year}`)]), [
    ['2005', '2005–06', ['esp.1 2005', 'fifa.friendly 2005', 'fifa.world 2006', 'fifa.friendly 2006']],
    ['1998', '1998', ['fifa.world 1998']],
  ]);
  assert.deepEqual(careerSpan(seasons), { from: 1998, to: 2006 });
  assert.equal(careerSpan([]), null);

  // Still playing: the World Cup goes to 2025-26, the year's friendlies stay with 2026-27.
  const active = seasonsFromLog(parseSeasonLog({ entries: [
    logEntry('eng.1', '2025', '359'), logEntry('fifa.world', '2026', '448'),
    logEntry('fifa.friendly', '2026', '448'), logEntry('eng.1', '2026', '359'),
  ] }));
  assert.deepEqual(active.map((s) => [s.label, s.entries.map((e) => e.slug)]), [
    ['2026–27', ['fifa.friendly', 'eng.1']],
    ['2025–26', ['eng.1', 'fifa.world']],
  ]);
  // A calendar-year league keeps the year: MLS 2026 and that summer's World Cup.
  const mls = seasonsFromLog(parseSeasonLog({ entries: [logEntry('usa.1', '2025', '1'), logEntry('fifa.world', '2026', '2'), logEntry('usa.1', '2026', '1')] }));
  assert.deepEqual(mls.map((s) => [s.label, s.entries.length]), [['2026', 2], ['2025', 1]]);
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
  assert.equal(historyTotals([some, { apps: 5, assists: 2 }]).assists.plus, true);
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

test('seasonTeams: the clubs in a season, else the national team', () => {
  const e = (slug, teamId) => ({ slug, year: '2005', teamId });
  assert.deepEqual(seasonTeams({ entries: [e('esp.1', '86'), e('uefa.champions', '86'), e('fifa.world', '478'), e('fifa.friendly', '478')] }).map((t) => t.teamId), ['86']);
  assert.deepEqual(seasonTeams({ entries: [e('usa.1', '9'), e('fifa.world', '660')] }).map((t) => t.teamId), ['9'], 'MLS is a club');
  assert.deepEqual(seasonTeams({ entries: [e('fifa.world', '478')] }).map((t) => t.teamId), ['478']);
  assert.deepEqual(seasonTeams({ entries: [e('eng.1', '359'), e('eng.1', '360')] }).map((t) => t.teamId), ['359', '360'], 'moved mid-season');
});

test('historyTotals: adds the seasons up; a plus where some seasons have no record', () => {
  const t = historyTotals([{ apps: 30, goals: 9, assists: 10 }, { apps: 20, goals: 5, assists: null }]);
  assert.deepEqual(t.apps, { value: 50, plus: false });
  assert.deepEqual(t.assists, { value: 10, plus: true });
  assert.deepEqual(t.saves, { value: null, plus: false });
});
