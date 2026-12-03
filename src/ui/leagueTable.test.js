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
