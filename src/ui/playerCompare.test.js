import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playerNumbers, compareRows, shareOf, playerParam, parsePlayerParam } from './playerCompare.js';

const season = (o) => ({ appearances: '14', goals: '0', assists: '0', shots: '0', shotsOnTarget: '0', yellowCards: '0', redCards: '0', saves: '0', goalsConceded: '0', ...o });

test('playerNumbers: season stats first, profile summary as fallback', () => {
  const n = playerNumbers({}, season({ goals: '12', shots: '40', shotsOnTarget: '20' }));
  assert.equal(n.apps, 14);
  assert.equal(n.goals, 12);
  const f = playerNumbers({ statsSummary: { statistics: [{ name: 'starts-subIns', displayValue: '10 (3)' }, { name: 'totalGoals', displayValue: '5' }] } }, null);
  assert.equal(f.apps, 13);
  assert.equal(f.goals, 5);
  assert.equal(f.assists, null);
});

test('compareRows: better side, lower is better for cards, rates', () => {
  const a = playerNumbers({}, season({ goals: '12', assists: '1', shots: '40', shotsOnTarget: '20', yellowCards: '3' }));
  const b = playerNumbers({}, season({ appearances: '12', goals: '8', assists: '4', shots: '20', shotsOnTarget: '12', yellowCards: '1' }));
  const rows = Object.fromEntries(compareRows(a, b).map((r) => [r.key, r]));
  assert.equal(rows.apps.better, null);
  assert.equal(rows.goals.better, 'a');
  assert.equal(rows.ga.aText, '13');
  assert.equal(rows.ga.better, 'a');
  assert.equal(rows.goalsPg.aText, '0.86');
  assert.equal(rows.goalsPg.bText, '0.67');
  assert.equal(rows.accuracy.aText, '50%');
  assert.equal(rows.accuracy.better, 'b');
  assert.equal(rows.yellow.better, 'b');
  assert.equal(rows.red.better, null);
  assert.equal(rows.saves, undefined);
});

test('compareRows: keepers get saves and conceded; one empty side', () => {
  const a = playerNumbers({}, season({ saves: '40', goalsConceded: '10' }));
  const rows = compareRows(a, null, { keepers: true });
  assert.deepEqual(rows.map((r) => r.key), ['apps', 'saves', 'savesPg', 'conceded', 'concededPg', 'yellow', 'red']);
  assert.equal(rows[1].bText, '–');
  assert.equal(rows[1].better, null);
});

test('shareOf and player params', () => {
  assert.equal(shareOf({ a: 3, b: 1 }), 75);
  assert.equal(shareOf({ a: 0, b: null }), 50);
  assert.equal(playerParam({ id: '1', teamId: '359', leagueSlug: 'eng.1' }), '1~359~eng.1');
  assert.equal(playerParam({ id: '1' }), '1');
  assert.equal(playerParam({ id: '1', leagueSlug: 'esp.1' }), '1~~esp.1');
  assert.deepEqual(parsePlayerParam('1~~esp.1'), { id: '1', teamId: null, leagueSlug: 'esp.1' });
  assert.equal(parsePlayerParam('abc'), null);
});
