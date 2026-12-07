import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tableZones, zoneTone, signed, seasonLabel, gamesPlayed } from './leagueTable.js';

const row = (rank, note, played = '13') => ({ rank, note: note ? { description: note } : null, stats: { played } });

test('tableZones: zones in table order, relegation is bad', () => {
  const groups = [{ entries: [
    row(1, 'Champions League'), row(4, 'Champions League'), row(5, 'Europa League'),
    row(6, 'Conference League qualifiers'), row(10), row(18, 'Relegation'), row(20, 'Relegation'),
  ] }];
  const zones = tableZones(groups);
  assert.deepEqual(zones.map((z) => [z.label, z.tone]), [
    ['Champions League', 'good-1'], ['Europa League', 'good-2'], ['Conference League qualifiers', 'mid'], ['Relegation', 'bad'],
  ]);
  assert.equal(zoneTone(groups[0].entries[5], zones), 'bad');
  assert.equal(zoneTone(groups[0].entries[4], zones), null);
});

test('tableZones merges zones across groups (World Cup)', () => {
  const zones = tableZones([
    { entries: [row(1, 'Advance to Round of 32'), row(3, 'Best 8 advance'), row(4, 'Eliminated')] },
    { entries: [row(1, 'Advance to Round of 32'), row(4, 'Eliminated')] },
  ]);
  assert.deepEqual(zones.map((z) => z.tone), ['good-1', 'good-2', 'bad']);
  assert.deepEqual(tableZones(null), []);
});

test('formatting helpers', () => {
  assert.equal(signed('5'), '+5');
  assert.equal(signed('-3'), '-3');
  assert.equal(signed('0'), '0');
  assert.equal(seasonLabel('2026'), '2026–27');
  assert.equal(gamesPlayed([{ entries: [row(1, null, '12'), row(2, null, '13')] }]), 13);
});

test('seasonGlance: leader with gap, best attack and defence, ties to the higher place', async () => {
  const { seasonGlance } = await import('./leagueTable.js');
  const row = (rank, name, s) => ({ rank, team: { name, shortName: name.slice(0, 3).toUpperCase() }, stats: s });
  const g = seasonGlance([
    row(2, 'City', { played: '14', wins: '8', draws: '3', losses: '3', goalsFor: '27', goalsAgainst: '17', points: '27' }),
    row(1, 'Arsenal', { played: '14', wins: '9', draws: '4', losses: '1', goalsFor: '21', goalsAgainst: '11', points: '31' }),
    row(3, 'Chelsea', { played: '14', wins: '7', draws: '1', losses: '6', goalsFor: '27', goalsAgainst: '24', points: '22' }),
  ]);
  const by = Object.fromEntries(g.map((x) => [x.key, x]));
  assert.equal(by.leader.team.name, 'Arsenal');
  assert.equal(by.leader.detail, '4 pts clear of CIT');
  assert.equal(by.attack.team.name, 'City', 'tie on 27 goes to the higher-placed team');
  assert.equal(by.defence.value, '11 conceded');
  assert.equal(by.wins.team.name, 'Arsenal');
  assert.deepEqual(seasonGlance([]), []);
});
