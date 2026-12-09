import test from 'node:test';
import assert from 'node:assert/strict';
import { isChunkLoadError, canAutoReload, reloadForNewVersion, RELOAD_KEY, RELOAD_GUARD_MS } from './errorRecovery.js';

test('isChunkLoadError spots missing code files in every browser', () => {
  assert.ok(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/MatchDetailModal-abc.js')));
  assert.ok(isChunkLoadError(new TypeError('error loading dynamically imported module: https://x/a.js')));
  assert.ok(isChunkLoadError(new TypeError('Importing a module script failed.')));
  assert.ok(isChunkLoadError(new Error('Unable to preload CSS for /assets/TeamPage-x.css')));
  assert.ok(isChunkLoadError({ name: 'ChunkLoadError', message: '' }));
});

test('isChunkLoadError ignores ordinary bugs', () => {
  assert.equal(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'home')")), false);
  assert.equal(isChunkLoadError(null), false);
  assert.equal(isChunkLoadError(undefined), false);
});

test('canAutoReload allows one reload per guard window', () => {
  const now = 1_000_000;
  assert.equal(canAutoReload(now, null), true);
  assert.equal(canAutoReload(now, 'garbage'), true);
  assert.equal(canAutoReload(now, String(now - 1000)), false);
  assert.equal(canAutoReload(now, String(now - RELOAD_GUARD_MS - 1)), true);
});

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, data };
}

test('reloadForNewVersion reloads once, then refuses until the window passes', () => {
  const storage = fakeStorage();
  let reloads = 0;
  const location = { reload: () => { reloads += 1; } };

  assert.equal(reloadForNewVersion(storage, location), true);
  assert.equal(reloads, 1);
  assert.ok(storage.data[RELOAD_KEY]);

  assert.equal(reloadForNewVersion(storage, location), false);
  assert.equal(reloads, 1);
});

test('reloadForNewVersion never reloads when storage is blocked (no loop guard)', () => {
  const storage = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  let reloads = 0;
  assert.equal(reloadForNewVersion(storage, { reload: () => { reloads += 1; } }), false);
  assert.equal(reloads, 0);
});
