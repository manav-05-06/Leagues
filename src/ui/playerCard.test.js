import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playerCard, pickWikiPhoto, nameKey, metricHeight, birthYear, initials } from './playerCard.js';

const wirtz = {
  id: '303748', displayName: 'Florian Wirtz', firstName: 'Florian', lastName: 'Wirtz', jersey: '7',
  position: { displayName: 'Midfielder', abbreviation: 'M' },
  team: { id: '364', displayName: 'Liverpool', color: 'd11317', alternateColor: 'FFFFFF', logos: [{ href: 'liv.png' }] },
  age: 23, displayDOB: '3/5/2003', displayHeight: '5\' 9"', citizenship: 'Germany', flag: { href: 'ger.png' },
  statsSummary: { displayName: '2026-27 Premier League Stats', statistics: [
    { name: 'starts-subIns', displayValue: '13 (0)' }, { name: 'totalGoals', displayValue: '3' },
    { name: 'goalAssists', displayValue: '5' }, { name: 'totalShots', displayValue: '31' }] },
};

test('playerCard from the profile alone uses ESPN\'s stats summary', () => {
  const c = playerCard(wirtz, null);
  assert.equal(c.posShort, 'MID');
  assert.equal(c.team.color, '#d11317');
  assert.equal(c.height, '1.75 m');
  assert.equal(c.statsTitle, '2026-27 Premier League');
  assert.deepEqual(c.stats.map((s) => [s.label, s.value]), [['Apps', '13'], ['Goals', '3'], ['Assists', '5'], ['Shots', '31']]);
  assert.equal(c.photo, '');
});

test('playerCard prefers roster season stats; keepers get keeper stats', () => {
  const season = { appearances: '13', goals: '3', assists: '5', shots: '31', shotsOnTarget: '10', yellowCards: '1', redCards: '0', saves: '0', goalsConceded: '10', headshot: 'w.png' };
  const c = playerCard(wirtz, season, '2026');
  assert.equal(c.statsTitle, '2026–27 season');
  assert.deepEqual(c.stats.map((s) => s.label), ['Apps', 'Goals', 'Assists', 'Shots', 'On target', 'Yellow cards']);
  assert.equal(c.photo, 'w.png');
  const gk = playerCard({ ...wirtz, position: { displayName: 'Goalkeeper', abbreviation: 'G' } }, season, '2026');
  assert.equal(gk.posShort, 'GK');
  assert.deepEqual(gk.stats.map((s) => s.label), ['Apps', 'Saves', 'Conceded', 'Yellow cards']);
  assert.equal(playerCard(null), null);
});

test('helpers', () => {
  assert.equal(nameKey('Víctor Muñoz'), 'victor munoz');
  assert.equal(nameKey('Rodri (footballer, born 1996)'), 'rodri');
  assert.equal(metricHeight('6\' 2"'), '1.88 m');
  assert.equal(metricHeight(''), '');
  assert.equal(birthYear({ displayDOB: '3/5/2003' }), 2003);
  assert.equal(birthYear({}), null);
  assert.equal(initials('Florian Wirtz'), 'FW');
});

test('pickWikiPhoto takes the matching footballer only', () => {
  const pages = [
    { index: 2, title: 'Mohamed Salah (footballer, born 1956)', description: 'Egyptian football manager', thumbnail: { source: 'old.jpg' } },
    { index: 1, title: 'Mohamed Salah', description: 'Egyptian footballer (born 1992)', thumbnail: { source: 'salah.jpg' } },
  ];
  assert.equal(pickWikiPhoto(pages, 'Mohamed Salah', 1992), 'salah.jpg');
  assert.equal(pickWikiPhoto(pages, 'Mohamed Salah', 1956), '', 'a manager page is not a player photo');
  // Wrong person with the same surname and a different birth year
  assert.equal(pickWikiPhoto([{ index: 1, title: 'Kevin Brobbey', description: 'Dutch footballer (born 1993)', thumbnail: { source: 'k.jpg' } }], 'Brian Brobbey', 2002), '');
  // Accents and no photo
  assert.equal(pickWikiPhoto([{ index: 1, title: 'João Neves', description: 'Portuguese footballer (born 2004)', thumbnail: { source: 'jn.jpg' } }], 'Joao Neves', 2004), 'jn.jpg');
  assert.equal(pickWikiPhoto([{ index: 1, title: 'Trey Nyoni', description: 'English footballer (born 2007)' }], 'Trey Nyoni', 2007), '');
  assert.equal(pickWikiPhoto([], 'X'), '');
  // No birth year: only an exact full-name match counts
  const alex = [{ index: 1, title: 'Alex Pereira (footballer, born 1999)', description: 'Brazilian footballer', thumbnail: { source: 'a.jpg' } }];
  assert.equal(pickWikiPhoto(alex, 'Alex Pereira'), 'a.jpg', 'disambiguated title still matches the name');
  assert.equal(pickWikiPhoto([{ index: 1, title: 'Alexandre Pereira', description: 'Portuguese footballer', thumbnail: { source: 'b.jpg' } }], 'Alex Pereira'), '');
});
