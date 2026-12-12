import { test } from 'node:test';
import assert from 'node:assert/strict';
import data from '../data/ballonDor.js';
import { ballonDorYears, ballonDorYear, mostWins, ballonDorRecord, pointsText } from './ballonDor.js';
import { ballonDorHtml } from '../seo/shell.js';

test('the data: every year from 1956 has a winner, except 2020', () => {
  const years = ballonDorYears(data);
  assert.equal(years.length, years[0].year - 1956 + 1);
  for (const y of years) {
    assert.equal(y.cancelled, y.year === 2020);
    if (y.cancelled) continue;
    assert.equal(y.top.filter((p) => p.rank === 1).length, 1, `${y.year} has one winner`);
    for (const r of ballonDorYear(data, y.year).rows) assert.ok(r.name && r.club && r.country && !/^(player|name)$/i.test(r.name), `${y.year} ${r.name}`);
  }
  const ids = data.players.map((p) => p[2]).filter(Boolean);
  assert.equal(new Set(ids).size, ids.length, 'no ESPN id twice');
});

test('winners: a few checked by hand', () => {
  const won = (y) => ballonDorYears(data).find((x) => x.year === y).top[0].name;
  assert.deepEqual([1956, 1963, 1995, 2007, 2018, 2024, 2025].map(won), ['Stanley Matthews', 'Lev Yashin', 'George Weah', 'Kaká', 'Luka Modrić', 'Rodri', 'Ousmane Dembélé']);
  const top = mostWins(data);
  assert.deepEqual(top.slice(0, 2).map((p) => [p.name, p.years.length]), [['Lionel Messi', 8], ['Cristiano Ronaldo', 5]]);
  assert.ok(top.every((p) => p.years.length > 1));
});

test('ballonDorRecord: by ESPN id, else full name and birth year, never a name alone', () => {
  const messi = ballonDorRecord(data, { id: '45843', name: 'Lionel Messi', born: 1987 });
  assert.equal(messi.wins.length, 8);
  assert.equal(messi.best, 1);
  assert.equal(ballonDorRecord(data, { id: '1', name: 'Ronaldo', born: 1976 }).wins.length, 2);
  assert.equal(ballonDorRecord(data, { id: '1', name: 'Ronaldo', born: 1990 }), null);
  assert.equal(ballonDorRecord(data, { id: '1', name: 'Ronaldo' }), null);
  assert.equal(ballonDorRecord(null, { id: '45843' }), null);
});

test('pointsText: the FIFA years are shares of the vote', () => {
  assert.equal(pointsText('41.33%', 2015), '41.33%');
  assert.equal(pointsText('22.65', 2010), '22.65%');
  assert.equal(pointsText('1380', 2025), '1380');
  assert.equal(pointsText('', 2025), '');
});

test('ballonDorHtml: the table and one year, for search engines', () => {
  assert.match(ballonDorHtml(data), /href="\/ballon-dor\/1956"/);
  const one = ballonDorHtml(data, 2025);
  assert.match(one, /<h1>Ballon d(&#39;|&#x27;|')Or 2025<\/h1>/);
  assert.match(one, /Ousmane Dembélé/);
  assert.match(ballonDorHtml(data, 2020), /not awarded/);
});
