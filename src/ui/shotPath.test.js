import test from 'node:test';
import assert from 'node:assert/strict';
import { formatOutcome, GOAL, isOnTarget, shotPath } from './shotPath.js';

// Real shots from Villarreal v Rayo Vallecano.
const GOAL_TOP = { outcome: 'goal', x: 91.3, y: 33, end_x: 100, end_y: 54.4, goal_y: 54.4, height: 'top', body_part: 'left_foot' };
const SAVED = { outcome: 'saved', x: 84.6, y: 33.9, end_x: 98.1, end_y: 48.4, goal_y: 48.2, height: 'middle', body_part: 'right_foot' };
const BLOCKED = { outcome: 'blocked', x: 85.1, y: 34.6, end_x: 88.8, end_y: 37.7, goal_y: 47.3, height: null, body_part: 'right_foot' };
const OVER = { outcome: 'off_target', x: 75.5, y: 56.7, end_x: 100, end_y: 48.6, goal_y: 48.6, height: null, body_part: 'header' };

test('only goals and saves are on target', () => {
  assert.deepEqual([GOAL_TOP, SAVED, BLOCKED, OVER, { outcome: 'woodwork' }, {}].map(isOnTarget), [true, true, false, false, false, false]);
});

test('outcomes read as words', () => {
  assert.equal(formatOutcome('off_target'), 'Missed');
  assert.equal(formatOutcome('woodwork'), 'Hit woodwork');
  assert.equal(formatOutcome(null), 'Shot');
});

test('a goal ends on the line, inside the frame', () => {
  const { from, mid, to } = shotPath(GOAL_TOP);
  assert.ok(from[0] > 0, 'y below 50 is the right of the pitch, facing the goal');
  assert.ok(to[0] < 0 && to[0] > -GOAL.width / 2);
  assert.ok(to[1] > 1.2 && to[1] < GOAL.height);
  assert.equal(to[2], 0);
  assert.ok(mid[1] > to[1]);
});

test('a goal just outside the posts by rounding is pulled inside', () => {
  assert.ok(Math.abs(shotPath({ ...GOAL_TOP, goal_y: 56 }).to[0]) < GOAL.width / 2);
});

test('a save stops at the keeper, or carries on to the goal line', () => {
  assert.ok(shotPath(SAVED).to[2] > 1);
  assert.equal(shotPath(SAVED, { toGoalLine: true }).to[2], 0);
});

test('a block stops where it was blocked', () => {
  const { from, to } = shotPath(BLOCKED, { toGoalLine: true });
  assert.ok(to[2] > 11 && to[2] < from[2]);
});

test('a miss between the posts went over, and headers start high', () => {
  const { from, to } = shotPath(OVER);
  assert.ok(to[1] > GOAL.height);
  assert.ok(from[1] > 1.5);
});

test('missing end positions still give a path', () => {
  const { to } = shotPath({ outcome: 'saved', x: 90, y: 50 });
  assert.ok(to.every(Number.isFinite));
});
