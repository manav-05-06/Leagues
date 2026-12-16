import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyRows, summarize, shortDay, longDay, formatCount, sourceItems, featureSummary, sharePct } from './siteStats.js';

// As /api/visits returns it: newest day first.
const data = {
  devicesAllTime: 120,
  today: { day: '2026-12-14', active: 9, new: 4 },
  days: [
    { day: '2026-12-14', active: 9, new: 4 },
    { day: '2026-12-13', active: 12, new: 5 },
    { day: '2026-12-12', active: 0, new: 0 },
    { day: '2026-12-11', active: 6, new: 6 },
  ],
};

test('rows run oldest first and split active into new and returning', () => {
  assert.deepEqual(dailyRows(data, 3), [
    { day: '2026-12-12', active: 0, new: 0, returning: 0 },
    { day: '2026-12-13', active: 12, new: 5, returning: 7 },
    { day: '2026-12-14', active: 9, new: 4, returning: 5 },
  ]);
});

test('bad or inconsistent numbers never make negative bars', () => {
  const rows = dailyRows({ days: [{ day: '2026-12-14', active: 2, new: 5 }, { day: '2026-12-13', active: 'x', new: -1 }] }, 2);
  assert.deepEqual(rows, [
    { day: '2026-12-13', active: 0, new: 0, returning: 0 },
    { day: '2026-12-14', active: 2, new: 2, returning: 0 },
  ]);
});

test('summary: new devices add up, active devices are averaged', () => {
  const s = summarize(data, 4);
  assert.equal(s.allTime, 120);
  assert.equal(s.today.active, 9);
  assert.equal(s.newInRange, 15);
  assert.equal(s.avgActive, 27 / 4);
  assert.equal(s.busiest.day, '2026-12-13');
  assert.equal(s.returningShare, 12 / 27);
  assert.equal(s.empty, false);
});

test('nothing counted yet', () => {
  const s = summarize({ devicesAllTime: 0, today: { day: '2026-12-14', active: 0, new: 0 }, days: [{ day: '2026-12-14', active: 0, new: 0 }] }, 7);
  assert.equal(s.empty, true);
  assert.equal(s.busiest, null);
  assert.equal(s.returningShare, null);
  assert.equal(summarize(undefined, 7).allTime, 0);
});

test('dates and numbers read naturally', () => {
  assert.equal(shortDay('2026-12-14'), '14 Dec');
  assert.equal(longDay('2026-12-14'), 'Mon 14 Dec 2026');
  assert.equal(shortDay('oops'), 'oops');
  assert.equal(formatCount(1234), '1,234');
  assert.equal(formatCount(2.46), '2.5');
  assert.equal(formatCount(12.4), '12');
});

test('sources: biggest first, empty ones left out, unknown ones ignored', () => {
  assert.deepEqual(sourceItems({ whatsapp: 3, google: 6, reddit: 0, nonsense: 9 }).map((i) => [i.label, i.value]), [['Google', 6], ['WhatsApp', 3]]);
  assert.deepEqual(sourceItems(undefined), []);
});

test('feature summary: shares, installs, follows and tabs', () => {
  const f = featureSummary({ 'share:match': 4, 'share:prediction': 6, 'arrive:share': 9, 'install:shown': 10, 'install:accepted': 3, 'follow:team': 2, 'tab:analytics': 5, 'beat:pick': 7, 'guess:player': 3, 'guess:team': 2 });
  assert.equal(f.picks, 7);
  assert.equal(f.guessGames, 5);
  assert.equal(f.sharesTotal, 10);
  assert.equal(f.shares[0].label, 'Prediction');
  assert.equal(f.arrivedFromShares, 9);
  assert.equal(f.install.rate, 0.3);
  assert.equal(f.followsTotal, 2);
  assert.equal(f.tabs.find((t) => t.key === 'tab:analytics').value, 5);
  // Installs from the top bar's button too: never shown above 100%.
  assert.equal(featureSummary({ 'install:shown': 1, 'install:accepted': 4 }).install.rate, 1);
  assert.equal(featureSummary({}).install.rate, null);
});

test('shares of a total', () => {
  assert.equal(sharePct(42, 100), '42%');
  assert.equal(sharePct(12, 2438), '<1%');
  assert.equal(sharePct(0, 10), '0%');
});
