import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scorerLines, winPercents, predictionHeadline, playerStatTiles, playerImageVersion, surestPicks } from './ogData.js';

const GOALS = [
  { player: 'Kylian Mbappé', minute: "23'", side: 'home' },
  { player: 'Bernardo Silva', minute: "51'", side: 'home' },
  { player: 'Kylian Mbappé', minute: "60'", side: 'home' },
  { player: 'Ante Budimir', minute: "70'", side: 'away' },
  { player: 'Dani Carvajal', minute: "80'", side: 'away', ownGoal: true },
];

test('scorerLines groups a player’s goals and marks own goals', () => {
  assert.deepEqual(scorerLines(GOALS, 'home'), ["Kylian Mbappé 23', 60'", "Bernardo Silva 51'"]);
  assert.deepEqual(scorerLines(GOALS, 'away'), ["Ante Budimir 70'", "Dani Carvajal 80' (OG)"]);
  assert.deepEqual(scorerLines([], 'home'), []);
});

test('scorerLines keeps to the limit and counts the rest', () => {
  const five = ['A', 'B', 'C', 'D', 'E'].map((p, i) => ({ player: p, minute: `${i + 10}'`, side: 'home' }));
  assert.deepEqual(scorerLines(five, 'home', 3), ["A 10'", "B 11'", '+3 more']);
  assert.equal(scorerLines(five.slice(0, 3), 'home', 3).length, 3);
});

test('winPercents rounds to whole numbers that add up to 100', () => {
  assert.deepEqual(winPercents({ home: 0.7734, draw: 0.1475, away: 0.0791 }), { home: 77, draw: 15, away: 8 });
  const even = winPercents({ home: 1 / 3, draw: 1 / 3, away: 1 / 3 });
  assert.equal(even.home + even.draw + even.away, 100);
  assert.equal(winPercents(null), null);
  assert.equal(winPercents({ home: 0.5, draw: Number.NaN, away: 0.2 }), null);
  assert.equal(winPercents({ home: 0, draw: 0, away: 0 }), null);
});

test('predictionHeadline names the favourite or says it is close', () => {
  assert.equal(predictionHeadline({ home: 77, draw: 15, away: 8 }, 'Real Madrid', 'Osasuna'), 'Real Madrid favourites');
  assert.equal(predictionHeadline({ home: 20, draw: 30, away: 50 }, 'A', 'B'), 'B favourites');
  assert.equal(predictionHeadline({ home: 36, draw: 30, away: 34 }, 'A', 'B'), 'Too close to call');
  assert.equal(predictionHeadline({ home: 30, draw: 42, away: 28 }, 'A', 'B'), 'Draw most likely');
  assert.equal(predictionHeadline(null, 'A', 'B'), '');
});

test('playerStatTiles picks outfield or keeper numbers and skips missing ones', () => {
  assert.deepEqual(
    playerStatTiles({ stats: { apps: 17, goals: 14, assists: 3, shots: null } }),
    [{ label: 'Apps', value: '17' }, { label: 'Goals', value: '14' }, { label: 'Assists', value: '3' }],
  );
  assert.deepEqual(
    playerStatTiles({ isKeeper: true, stats: { apps: 16, saves: 40, conceded: 12, goals: 0 } }).map((t) => t.label),
    ['Apps', 'Saves', 'Conceded', 'Goals'],
  );
  assert.deepEqual(playerStatTiles({}), []);
});

test('playerImageVersion changes with the numbers', () => {
  assert.equal(playerImageVersion({ stats: { apps: 17, goals: 14, assists: 3, shots: 50 } }), '17-14-3-50');
  assert.equal(playerImageVersion({}), '0');
});

test('surestPicks takes the highest win chances and leaves out draws', () => {
  const m = (pick, wp, home, away, kickoff = '2026-12-15T20:00Z') => ({ pick, win_probability: wp, home: { name: home }, away: { name: away }, kickoff });
  const picks = surestPicks([
    m('home', { home: 0.77, draw: 0.15, away: 0.08 }, 'Real Madrid', 'Osasuna'),
    m('draw', { home: 0.3, draw: 0.9, away: 0.3 }, 'A', 'B'),
    m('away', { home: 0.1, draw: 0.1, away: 0.8 }, 'Burnley', 'Arsenal', '2026-12-19T15:00Z'),
    m('home', { home: 0.5, draw: 0.3, away: 0.2 }, 'C', 'D'),
  ], 2);
  assert.deepEqual(picks, [
    { pct: 80, label: 'Arsenal', match: 'at Burnley \u00B7 Sat' },
    { pct: 77, label: 'Real Madrid', match: 'v Osasuna \u00B7 Tue' },
  ]);
});
