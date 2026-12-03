import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getVisibleChips, DEFAULT_CHIP_IDS } from './leagueOrder.js';

test('getVisibleChips returns default chips when selectedLeague is all', () => {
  const chips = getVisibleChips('all');
  assert.equal(chips.length, 8);
  assert.equal(chips[0].id, 'all');
  assert.deepEqual(chips.slice(1).map((c) => c.id), DEFAULT_CHIP_IDS);
});

test('getVisibleChips returns default chips when selectedLeague is in default list', () => {
  const chips = getVisibleChips('eng.1');
  assert.equal(chips.length, 8);
  assert.equal(chips[0].id, 'all');
  assert.deepEqual(chips.slice(1).map((c) => c.id), DEFAULT_CHIP_IDS);
});

test('getVisibleChips inserts active league right after All when not in default list', () => {
  const chips = getVisibleChips('ned.1');
  assert.equal(chips.length, 9);
  assert.equal(chips[0].id, 'all');
  assert.equal(chips[1].id, 'ned.1');
  assert.deepEqual(chips.slice(2).map((c) => c.id), DEFAULT_CHIP_IDS);
});
