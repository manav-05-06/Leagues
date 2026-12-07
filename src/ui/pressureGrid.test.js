import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pressureGrid, describeCell } from './pressureGrid.js';

const ev = (kind, side, x, y, extra = {}) => ({ kind, side, possession: side, pos: { x, y }, ...extra });

test('pressureGrid: weights per zone and team, up to the replay point', () => {
  const events = [
    ev('shot', 'home', 90, 50, { outcome: 'saved' }), // 3
    ev('goal', 'home', 88, 55), // 6, same zone
    ev('corner', 'away', 1, 1), // 1.5
    ev('foul', 'home', 10, 50), // home fouled deep in own half: not pressure
    ev('shot', 'away', 5, 50, { outcome: 'missed' }),
  ];
  const g = pressureGrid(events, 3);
  assert.equal(g.cells.length, 2);
  const home = g.cells.find((c) => c.side === 'home');
  assert.deepEqual([home.col, home.row, home.weight, home.shots, home.goals], [10, 4, 9, 1, 1]);
  const away = g.cells.find((c) => c.side === 'away');
  assert.deepEqual([away.col, away.row, away.corners], [0, 0, 1]);
  assert.equal(g.max, 9);
  assert.equal(pressureGrid(events).cells.length, 3, 'all events by default');
  assert.deepEqual(pressureGrid([], 0), { cells: [], max: 0 });
});

test('pressureGrid: edges stay on the pitch, events with no position are skipped', () => {
  const g = pressureGrid([ev('goal', 'home', 100, 100), { kind: 'goal', side: 'home', pos: null }]);
  assert.deepEqual([g.cells[0].col, g.cells[0].row], [11, 7]);
  assert.equal(g.cells.length, 1);
});

test('describeCell', () => {
  assert.equal(describeCell({ goals: 1, shots: 2, corners: 0, other: 1 }), '1 goal, 2 shots, 1 other attack');
});
