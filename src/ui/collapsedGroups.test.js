import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCollapsedGroups, isGroupCollapsed, toggleGroupCollapsed } from './collapsedGroups.js';

test('collapsedGroups safely handles environment without localStorage', () => {
  // In node environment without window, should return [] without throwing
  assert.deepEqual(getCollapsedGroups(), []);
  assert.equal(isGroupCollapsed('eng.1', []), false);
  assert.equal(isGroupCollapsed('eng.1', ['eng.1']), true);
  assert.deepEqual(toggleGroupCollapsed('eng.1'), []);
});
