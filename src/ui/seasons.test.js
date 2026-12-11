import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCalendarYear, currentSeason, seasonName, seasonOptions } from './seasons.js';
import { seasonLabel } from './leagueTable.js';

const DEC_2026 = new Date(2026, 11, 11);
const MAR_2027 = new Date(2027, 2, 1);
const JUL_2027 = new Date(2027, 6, 1);

test('isCalendarYear: MLS, South America and international tournaments; not Europe’s leagues and cups', () => {
  for (const s of ['usa.1', 'conmebol.libertadores', 'bra.1', 'fifa.world', 'fifa.friendly', 'uefa.euro', 'uefa.euroq']) {
    assert.equal(isCalendarYear(s), true, s);
  }
  for (const s of ['eng.1', 'esp.1', 'uefa.champions', 'uefa.europa.conf', 'uefa.nations', 'ksa.1', 'all', '', undefined]) {
    assert.equal(isCalendarYear(s), false, String(s));
  }
});

test('currentSeason: Europe turns over in July, the calendar ones in January', () => {
  assert.equal(currentSeason('eng.1', DEC_2026), '2026');
  assert.equal(currentSeason('eng.1', MAR_2027), '2026');
  assert.equal(currentSeason('eng.1', JUL_2027), '2027');
  assert.equal(currentSeason('usa.1', DEC_2026), '2026');
  assert.equal(currentSeason('usa.1', MAR_2027), '2027');
  assert.equal(currentSeason('all', MAR_2027), '2026');
});

test('seasonName and seasonLabel: "2026–27", or "2026" for the calendar ones', () => {
  assert.equal(seasonName('2026', 'eng.1'), '2026–27');
  assert.equal(seasonName(2009, 'esp.1'), '2009–10');
  assert.equal(seasonName('2026', 'usa.1'), '2026');
  assert.equal(seasonLabel('2026'), '2026–27');
  assert.equal(seasonLabel('2027', 'usa.1'), '2027');
  assert.equal(seasonName('soon'), 'soon');
});

test('seasonOptions: the current season and nine before it, newest first', () => {
  const opts = seasonOptions('eng.1', { now: MAR_2027 });
  assert.equal(opts.length, 10);
  assert.deepEqual(opts[0], { value: '2026', label: '2026–27' });
  assert.deepEqual(opts[9], { value: '2017', label: '2017–18' });
  assert.deepEqual(seasonOptions('usa.1', { now: MAR_2027, count: 2 }), [
    { value: '2027', label: '2027' },
    { value: '2026', label: '2026' },
  ]);
});

test('seasonOptions keeps a season from further back (a shared link) in the menu', () => {
  const opts = seasonOptions('eng.1', { now: DEC_2026, count: 3, selected: '2004' });
  assert.deepEqual(opts.map((o) => o.value), ['2026', '2025', '2024', '2004']);
  assert.equal(seasonOptions('eng.1', { now: DEC_2026, count: 3, selected: '2025' }).length, 3);
});
