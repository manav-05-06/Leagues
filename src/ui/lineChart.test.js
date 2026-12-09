import test from 'node:test';
import assert from 'node:assert/strict';
import { linearScale, niceTicks, minuteTicks, linePath, nearestIndex } from './lineChart.js';

test('linearScale maps domain to range, including inverted ranges for SVG y', () => {
  const y = linearScale([0, 100], [150, 10]);
  assert.equal(y(0), 150);
  assert.equal(y(100), 10);
  assert.equal(y(50), 80);
  // A flat domain must not divide by zero.
  assert.ok(Number.isFinite(linearScale([3, 3], [0, 10])(3)));
});

test('niceTicks gives round steps', () => {
  assert.deepEqual(niceTicks(0, 100, 4), [0, 25, 50, 75, 100]);
  assert.deepEqual(niceTicks(0, 2.3, 4), [0, 1, 2]);
  assert.deepEqual(niceTicks(0, 1.4, 4), [0, 0.5, 1]);
  assert.deepEqual(niceTicks(5, 5), [5]);
  assert.deepEqual(niceTicks(NaN, 1), []);
});

test('minuteTicks follows the match clock', () => {
  assert.deepEqual(minuteTicks(0, 90), [0, 15, 30, 45, 60, 75, 90]);
  assert.deepEqual(minuteTicks(0, 120), [0, 30, 60, 90, 120]);
  assert.deepEqual(minuteTicks(1, 20), [5, 10, 15, 20]);
});

test('linePath draws linear, step and monotone lines', () => {
  const pts = [{ x: 0, y: 10 }, { x: 10, y: 20 }, { x: 20, y: 20 }];
  assert.equal(linePath(pts, 'linear'), 'M0,10L10,20L20,20');
  assert.equal(linePath(pts, 'step'), 'M0,10H10V20H20V20');
  const smooth = linePath(pts, 'monotone');
  assert.match(smooth, /^M0,10C/);
  assert.ok(smooth.endsWith(',20,20'));
  assert.equal(linePath([], 'monotone'), '');
  assert.equal(linePath([{ x: 1, y: 2 }]), 'M1,2');
  // Bad values are skipped rather than producing "NaN" in the path.
  assert.equal(linePath([{ x: 0, y: 0 }, { x: 5, y: NaN }, { x: 10, y: 0 }]), 'M0,0L10,0');
});

test('monotone curve never overshoots a flat stretch', () => {
  const pts = [{ x: 0, y: 0 }, { x: 10, y: 50 }, { x: 20, y: 50 }, { x: 30, y: 100 }];
  const nums = linePath(pts, 'monotone').match(/-?\d+(\.\d+)?/g).map(Number);
  const ys = nums.filter((_, i) => i % 2 === 1);
  assert.ok(ys.every((v) => v >= 0 && v <= 100));
});

test('nearestIndex finds the closest minute', () => {
  const rows = [{ minute: 0 }, { minute: 10 }, { minute: 30 }];
  assert.equal(nearestIndex(rows, 'minute', 4), 0);
  assert.equal(nearestIndex(rows, 'minute', 6), 1);
  assert.equal(nearestIndex(rows, 'minute', 99), 2);
  assert.equal(nearestIndex([], 'minute', 1), -1);
});
