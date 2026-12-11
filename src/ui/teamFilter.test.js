import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foldText, teamsInMatches, filterByTeam } from './teamFilter.js';

const team = (id, name, extra = {}) => ({ id, name, logo: `https://x/${id}.png`, ...extra });
const ARS = team('359', 'Arsenal', { shortName: 'Arsenal', abbr: 'ARS' });
const CHE = team('363', 'Chelsea', { abbr: 'CHE' });
const ATM = team('1068', 'Atlético Madrid', { shortName: 'Atlético', abbr: 'ATM' });
const BAR = team('83', 'Barcelona', { abbr: 'BAR' });

const matches = [
  { id: 'm1', homeTeam: ARS, awayTeam: CHE },
  { id: 'm2', homeTeam: ATM, awayTeam: BAR },
  { id: 'm3', homeTeam: CHE, awayTeam: BAR },
];

test('foldText drops accents and case', () => {
  assert.equal(foldText('  Atlético MADRID '), 'atletico madrid');
  assert.equal(foldText(null), '');
});

test('teamsInMatches: each team once, sorted by name', () => {
  const teams = teamsInMatches(matches);
  assert.deepEqual(teams.map((t) => t.name), ['Arsenal', 'Atlético Madrid', 'Barcelona', 'Chelsea']);
  assert.equal(teams[0].id, '359');
  assert.equal(teams[0].logo, 'https://x/359.png');
});

test('teamsInMatches skips teams with no name and tolerates no list', () => {
  assert.deepEqual(teamsInMatches([{ id: 'x', homeTeam: { id: '1' }, awayTeam: null }]), []);
  assert.deepEqual(teamsInMatches(undefined), []);
});

test('filterByTeam: a picked team keeps its home and away matches', () => {
  assert.deepEqual(filterByTeam(matches, { teamId: '363' }).map((m) => m.id), ['m1', 'm3']);
  assert.deepEqual(filterByTeam(matches, { teamId: 363 }).map((m) => m.id), ['m1', 'm3']);
});

test('filterByTeam: typed text matches name, short name or code, without accents', () => {
  assert.deepEqual(filterByTeam(matches, { query: 'atletico' }).map((m) => m.id), ['m2']);
  assert.deepEqual(filterByTeam(matches, { query: 'ars' }).map((m) => m.id), ['m1']);
  assert.deepEqual(filterByTeam(matches, { query: 'BAR' }).map((m) => m.id), ['m2', 'm3']);
  assert.deepEqual(filterByTeam(matches, { query: 'nobody' }), []);
});

test('filterByTeam: team and text together must both match', () => {
  assert.deepEqual(filterByTeam(matches, { teamId: '83', query: 'chel' }).map((m) => m.id), ['m3']);
});

test('filterByTeam: no filter returns the same list', () => {
  assert.equal(filterByTeam(matches, {}), matches);
  assert.equal(filterByTeam(matches, { teamId: null, query: '   ' }), matches);
});
