import test from 'node:test';
import assert from 'node:assert/strict';
import { missingKeyPlayers } from './missingPlayers.js';

const player = (id, apps, { subIns = 0, goals = 0, assists = 0 } = {}) => ({
  id: String(id), name: `P${id}`, stats: { apps, subIns, goals, assists },
});
const ids = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => ({ id: String(from + i) }));
const lineup = (bench = ids(12, 20)) => ({ groups: [{ players: ids(1, 1) }, { players: ids(2, 11) }], bench });
const regulars = ids(1, 11).map((p) => player(p.id, 15));

test('flags regulars and top contributors who are not starting, left out before benched', () => {
  const squad = [
    ...regulars,
    player(12, 14), // regular, benched
    player(30, 15, { goals: 12, assists: 11 }), // star, left out
    player(31, 6, { goals: 5, assists: 3 }), // few starts, but a top contributor
    player(32, 14, { subIns: 10 }), // usually a sub
    player(33, 10), // 67% of starts: not quite a regular
  ];
  assert.deepEqual(missingKeyPlayers(lineup(), squad), [
    { id: '30', name: 'P30', status: 'out', text: '15 starts, 12 goals, 11 assists' },
    { id: '31', name: 'P31', status: 'out', text: '6 starts, 5 goals, 3 assists' },
    { id: '12', name: 'P12', status: 'bench', text: '14 starts' },
  ]);
});

test('an empty list means every key player starts', () => {
  assert.deepEqual(missingKeyPlayers(lineup(), regulars), []);
});

test('does not claim a player is left out when the bench is not listed', () => {
  const [p] = missingKeyPlayers(lineup([]), [...regulars, player(30, 15)]);
  assert.equal(p.status, 'unknown');
});

test('null when it cannot be judged', () => {
  assert.equal(missingKeyPlayers(null, regulars), null, 'no line-up yet');
  assert.equal(missingKeyPlayers({ groups: [{ players: ids(1, 10) }], bench: [] }, regulars), null, 'part of a line-up');
  assert.equal(missingKeyPlayers(lineup(), []), null, 'no squad');
  assert.equal(missingKeyPlayers(lineup(), [player(1, 4), player(30, 4)]), null, 'too early in the season');
});
