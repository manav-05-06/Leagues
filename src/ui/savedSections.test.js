import { test } from 'node:test';
import assert from 'node:assert/strict';
import { savedSections } from './matchFormat.js';

test('savedSections: live, then upcoming soonest first, then finished newest first', () => {
  const s = savedSections([
    { id: 'a', status: 'finished', kickoff: '2026-11-01T15:00Z' },
    { id: 'b', status: 'upcoming', kickoff: '2026-12-12T15:00Z' },
    { id: 'c', status: 'live', kickoff: '2026-12-03T15:00Z' },
    { id: 'd', status: 'finished', kickoff: '2026-11-20T15:00Z' },
    { id: 'e', status: 'upcoming', kickoff: '2026-12-05T15:00Z' },
    { id: 'f', status: 'postponed', kickoff: '2026-12-08T15:00Z' },
  ]);
  assert.deepEqual(s.live.map((m) => m.id), ['c']);
  assert.deepEqual(s.upcoming.map((m) => m.id), ['e', 'f', 'b']);
  assert.deepEqual(s.finished.map((m) => m.id), ['d', 'a']);
  assert.deepEqual(savedSections(null), { live: [], upcoming: [], finished: [] });
});
