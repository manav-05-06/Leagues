import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  toIsoDateKey,
  getTodayIsoKey,
  shiftDate,
  stripDays,
  diffInDays,
  dayLabel,
} from './dateStrip.js';

test('toIsoDateKey formats correctly', () => {
  assert.equal(toIsoDateKey('2026-11-23'), '2026-11-23');
  assert.equal(toIsoDateKey('20261123'), '2026-11-23');
  assert.equal(toIsoDateKey(new Date(2026, 10, 23)), '2026-11-23');
  assert.match(getTodayIsoKey(), /^\d{4}-\d{2}-\d{2}$/);
});

test('shiftDate shifts by offset days', () => {
  assert.equal(shiftDate('2026-11-23', 1), '2026-11-24');
  assert.equal(shiftDate('2026-11-23', -1), '2026-11-22');
  assert.equal(shiftDate('2026-11-23', 7), '2026-11-30');
  assert.equal(shiftDate('2026-11-23', 8), '2026-12-01');
});

test('stripDays returns exactly 15 date keys from -7 to +7', () => {
  const days = stripDays('2026-11-23');
  assert.equal(days.length, 15);
  assert.equal(days[0], '2026-11-16');
  assert.equal(days[7], '2026-11-23');
  assert.equal(days[14], '2026-11-30');
});

test('diffInDays calculates day difference', () => {
  assert.equal(diffInDays('2026-11-23', '2026-11-23'), 0);
  assert.equal(diffInDays('2026-11-22', '2026-11-23'), -1);
  assert.equal(diffInDays('2026-11-24', '2026-11-23'), 1);
  assert.equal(diffInDays('2026-11-30', '2026-11-23'), 7);
});

test('dayLabel produces correct relative and absolute labels', () => {
  assert.equal(dayLabel('2026-11-23', '2026-11-23'), 'Today');
  assert.equal(dayLabel('2026-11-22', '2026-11-23'), 'Yesterday');
  assert.equal(dayLabel('2026-11-24', '2026-11-23'), 'Tomorrow');
  assert.equal(dayLabel('2026-11-29', '2026-11-23'), 'Sun 29');
  assert.equal(dayLabel('2026-11-29', '2026-11-23', { includeMonth: true }), 'Sun 29 Nov');
});

test('dayParts: TODAY block, weekday blocks and friendly aria labels', async () => {
  const { dayParts } = await import('./dateStrip.js');
  assert.deepEqual(dayParts('2026-11-26', '2026-11-26'), { top: 'TODAY', num: '26', aria: 'Today, Thu 26 Nov' });
  assert.deepEqual(dayParts('2026-11-25', '2026-11-26'), { top: 'WED', num: '25', aria: 'Yesterday, Wed 25 Nov' });
  assert.deepEqual(dayParts('2026-11-29', '2026-11-26'), { top: 'SUN', num: '29', aria: 'Sun 29 Nov' });
  assert.deepEqual(dayParts('2027-01-01', '2026-12-31'), { top: 'FRI', num: '1', aria: 'Tomorrow, Fri 1 Jan' });
});
