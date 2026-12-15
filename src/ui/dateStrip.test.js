import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  toIsoDateKey,
  getTodayIsoKey,
  shiftDate,
  stripDays,
  diffInDays,
  dayLabel,
  shiftMonth,
  monthWeeks,
  quickDays,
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

test('shiftMonth keeps the day, or stops at a shorter month\'s end', () => {
  assert.equal(shiftMonth('2026-12-15', 1), '2027-01-15');
  assert.equal(shiftMonth('2026-01-31', 1), '2026-02-28');
  assert.equal(shiftMonth('2028-03-31', -1), '2028-02-29');
  assert.equal(shiftMonth('2026-12-15', -12), '2025-12-15');
});

test('monthWeeks is six Monday-first weeks around the month', () => {
  const weeks = monthWeeks('2026-12-15');
  assert.equal(weeks.length, 6);
  assert.ok(weeks.every((w) => w.length === 7));
  assert.deepEqual(weeks[0][0], { key: '2026-11-30', day: 30, inMonth: false, weekend: false });
  assert.deepEqual(weeks[0][5], { key: '2026-12-05', day: 5, inMonth: true, weekend: true });
  assert.equal(weeks.flat().filter((d) => d.inMonth).length, 31);
  // A month that starts on a Monday, and one that starts on a Sunday.
  assert.equal(monthWeeks('2027-02-10')[0][0].key, '2027-02-01');
  assert.equal(monthWeeks('2026-11-10')[0][6].key, '2026-11-01');
});

test('quickDays never repeats a day', () => {
  assert.deepEqual(quickDays('2026-12-15').map((d) => d.label), ['Today', 'Tomorrow', 'Sat 19 Dec']);
  assert.equal(quickDays('2026-12-18')[2].key, '2026-12-26'); // Friday: tomorrow is Saturday
  assert.equal(quickDays('2026-12-19')[2].key, '2026-12-26'); // Saturday
});
