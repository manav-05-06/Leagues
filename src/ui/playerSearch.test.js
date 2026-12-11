import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankPlayers, leagueLabel, recentEntry, addRecent, STARS, LEGENDS } from './playerSearch.js';

const p = (id, name, leagueSlug = 'eng.1', league = 'Premier League') => ({ id, name, leagueSlug, league });

test('rankPlayers: names that match first, else ESPN order, one per id', () => {
  const espn = [p('257007', 'Catraio'), p('11066', 'Zinedine Zidane'), p('225561', 'Luca Zidane'), p('11066', 'Zinedine Zidane'), p('378653', 'Zidane Yañez')];
  assert.deepEqual(rankPlayers(espn, 'zidane').map((x) => x.name), ['Zinedine Zidane', 'Luca Zidane', 'Zidane Yañez', 'Catraio']);
  // Exact full name first, accents ignored
  assert.deepEqual(rankPlayers([p('1', 'Kylian Mbappé Jr'), p('2', 'Kylian Mbappé')], 'kylian mbappe').map((x) => x.id), ['2', '1']);
  // Both words beat one
  assert.deepEqual(rankPlayers([p('1', 'Harry Maguire'), p('2', 'Harry Kane')], 'harry ka').map((x) => x.id), ['2', '1']);
  assert.deepEqual(rankPlayers(null, 'x'), []);
});

test('leagueLabel: a domestic league or World Cup, never a cup or friendly', () => {
  assert.equal(leagueLabel(p('1', 'a', 'esp.1', 'LALIGA')), 'LALIGA');
  assert.equal(leagueLabel(p('1', 'a', 'esp.super_cup', 'Spanish Supercopa')), '');
  assert.equal(leagueLabel(p('1', 'a', 'club.friendly', 'Club Friendly')), '');
  assert.equal(leagueLabel(p('1', 'a', 'fifa.world', 'FIFA World Cup')), 'FIFA World Cup');
  assert.equal(leagueLabel(p('1', 'a', 'usa.1', 'MLS')), 'MLS');
});

test('recently viewed: newest first, no repeats, capped', () => {
  const card = { id: '11066', name: 'Zinedine Zidane', team: { name: 'Real Madrid', logo: 'rm.png' }, posShort: 'MID', retired: true };
  const e = recentEntry(card, 'esp.1');
  assert.deepEqual(e, { id: '11066', name: 'Zinedine Zidane', team: 'Real Madrid', teamLogo: 'rm.png', pos: 'MID', retired: true, leagueSlug: 'esp.1' });
  assert.equal(recentEntry(null), null);
  let list = addRecent([], e);
  list = addRecent(list, { ...e, id: '1' });
  list = addRecent(list, e);
  assert.deepEqual(list.map((x) => x.id), ['11066', '1']);
  const many = Array.from({ length: 12 }, (_, i) => ({ id: String(i) })).reduce((l, x) => addRecent(l, x), []);
  assert.equal(many.length, 8);
  assert.equal(many[0].id, '11');
});

test('featured players have unique ESPN ids', () => {
  const ids = [...STARS, ...LEGENDS].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every((id) => /^\d+$/.test(id)));
});
