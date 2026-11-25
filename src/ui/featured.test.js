import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickFeatured, liveSections, COVERED_LEAGUE_IDS } from './matchFormat.js';

const NOW = new Date('2026-11-29T14:00:00Z');
const at = (h, m = 0) => new Date(Date.UTC(2026, 10, 29, h, m)).toISOString();
const mk = (id, status, leagueSlug, kickoff) => ({ id, status, leagueSlug, kickoff });

test('pickFeatured: covered live match wins, earliest kick-off first', () => {
  const list = [
    mk('a', 'live', 'ksa.1', at(12)),
    mk('b', 'live', 'eng.1', at(13)),
    mk('c', 'live', 'esp.1', at(12, 30)),
    mk('d', 'upcoming', 'eng.1', at(15)),
  ];
  assert.equal(pickFeatured(list, NOW).id, 'c');
});

test('pickFeatured: any live match when no covered league is live', () => {
  const list = [mk('a', 'live', 'ksa.1', at(13)), mk('b', 'live', 'usa.1', at(12)), mk('d', 'upcoming', 'eng.1', at(15))];
  assert.equal(pickFeatured(list, NOW).id, 'b');
});

test('pickFeatured: soonest covered upcoming within 24 hours', () => {
  const list = [
    mk('far', 'upcoming', 'eng.1', new Date(Date.UTC(2026, 10, 30, 15)).toISOString()),
    mk('soon', 'upcoming', 'ita.1', at(17)),
    mk('sooner-uncovered', 'upcoming', 'ksa.1', at(15)),
    mk('done', 'finished', 'eng.1', at(12)),
  ];
  assert.equal(pickFeatured(list, NOW).id, 'soon');
});

test('pickFeatured: null when nothing qualifies or list empty', () => {
  assert.equal(pickFeatured([], NOW), null);
  assert.equal(pickFeatured(undefined, NOW), null);
  assert.equal(pickFeatured([mk('a', 'finished', 'eng.1', at(12)), mk('b', 'upcoming', 'ksa.1', at(15))], NOW), null);
  const past = mk('p', 'upcoming', 'eng.1', at(13));
  assert.equal(pickFeatured([past], NOW), null);
});

test('COVERED_LEAGUE_IDS lists the six analytics leagues', () => {
  assert.deepEqual(COVERED_LEAGUE_IDS, ['eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1', 'uefa.champions']);
});

test('liveSections: live, next two hours, last four hours, and next kick-off', () => {
  const list = [
    mk('live', 'live', 'eng.1', at(13)),
    mk('soon', 'upcoming', 'eng.1', at(15, 30)),
    mk('later', 'upcoming', 'eng.1', at(19)),
    mk('recent', 'finished', 'eng.1', at(11)),
    mk('recent2', 'finished', 'eng.1', at(12)),
    mk('old', 'finished', 'eng.1', at(8)),
  ];
  const s = liveSections(list, NOW);
  assert.deepEqual(s.live.map((m) => m.id), ['live']);
  assert.deepEqual(s.soon.map((m) => m.id), ['soon']);
  assert.deepEqual(s.finished.map((m) => m.id), ['recent2', 'recent']);
  assert.equal(s.next.id, 'soon');
});
