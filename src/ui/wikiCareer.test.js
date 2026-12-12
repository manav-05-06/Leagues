import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { parseWikiCareer, isReserveTeam, isYouthTeam, fullDay } from './wikiCareer.js';
import { careerSeasons, matchClubs, linkClubs, clubRows, careerTeams, seasonSums, withOfficial, sameCareer, careerSpells } from './careerRecord.js';
import { sumNumbers } from './playerCareer.js';
import { pickWikiPage } from '../espn/wikiCareer.js';

const doc = (html) => { const d = new Window().document; d.body.innerHTML = html; return d; };
const sup = (id) => `<sup class="reference"><a href="#cite_note-${id}">[a]</a></sup>`;

// Made like the real tables: spanned clubs, dashes over two columns, footnotes, youth caps beside senior ones.
const PAGE = `
<h3>Club</h3><p>As of match played 8 December 2026${sup('x')}</p>
<table class="wikitable"><caption>Appearances and goals by club, season and competition</caption><tbody>
<tr><th rowspan="2">Club</th><th rowspan="2">Season</th><th colspan="3">League</th><th colspan="2">National cup${sup('cups')}</th><th colspan="2">Europe</th><th colspan="2">Total</th></tr>
<tr><th>Division</th><th>Apps</th><th>Goals</th><th>Apps</th><th>Goals</th><th>Apps</th><th>Goals</th><th>Apps</th><th>Goals</th></tr>
<tr><td>Town B</td><td>2002–03</td><td>Segunda</td><td>2</td><td>1</td><td colspan="2">—</td><td colspan="2">—</td><td>2</td><td>1</td></tr>
<tr><td rowspan="3">Town</td><td>2003–04</td><td rowspan="2">La Liga</td><td>30</td><td>10</td><td>4</td><td>2</td><td>6${sup('ucl')}</td><td>1</td><td>40</td><td>13</td></tr>
<tr><td>2004–05</td><td>10</td><td>4</td><td colspan="2">—</td><td colspan="2">—</td><td>10</td><td>4</td></tr>
<tr><th colspan="2">Total</th><th>40</th><th>14</th><th>4</th><th>2</th><th>6</th><th>1</th><th>50</th><th>17</th></tr>
<tr><td>City (loan)</td><td>2004–05</td><td>Premier League</td><td>12</td><td>5</td><td>1</td><td>1</td><td colspan="2">—</td><td>13</td><td>6</td></tr>
<tr><th colspan="3">Career total</th><th>54</th><th>20</th><th>5</th><th>3</th><th>6</th><th>1</th><th>1,065</th><th>24</th></tr>
</tbody></table>
<h3>International</h3><p>As of match played 15 November 2026</p>
<table class="wikitable"><caption>Appearances and goals by national team and year</caption><tbody>
<tr><th>National team</th><th>Year</th><th>Apps</th><th>Goals</th></tr>
<tr><td>Spain U21</td><td>2003</td><td>9</td><td>7</td></tr>
<tr><td rowspan="2">Spain</td><td>2004</td><td>5</td><td>2</td></tr><tr><td>2005</td><td>8</td><td>3</td></tr>
<tr><th colspan="2">Total</th><th>22</th><th>12</th></tr>
</tbody></table>
<ol><li id="cite_note-cups"><span class="reference-text">Includes Copa del Rey, FA Cup</span></li><li id="cite_note-ucl"><span class="reference-text">Appearances in UEFA Champions League</span></li></ol>`;

test('reads every club season and national-team year, youth and reserve sides apart', () => {
  const w = parseWikiCareer(doc(PAGE));
  assert.deepEqual(w.clubs.map((r) => [r.club, r.year, r.label, r.apps, r.goals, r.loan]), [
    ['Town', '2003', '2003–04', 40, 13, false], ['Town', '2004', '2004–05', 10, 4, false], ['City', '2004', '2004–05', 13, 6, true],
  ]);
  assert.deepEqual(w.clubs[0].comps.map((c) => [c.kind, c.name, c.apps, c.goals]), [
    ['league', 'La Liga', 30, 10], ['cup', 'National cup', 4, 2], ['continental', 'Champions League', 6, 1],
  ]);
  assert.ok(w.clubs.every((r) => !r.uneven));
  assert.deepEqual(w.reserves.map((r) => [r.club, r.apps, r.goals]), [['Town B', 2, 1]]);
  assert.deepEqual(w.national, [{ team: 'Spain', year: '2004', apps: 5, goals: 2 }, { team: 'Spain', year: '2005', apps: 8, goals: 3 }]);
  assert.deepEqual(w.stated, { apps: 1065, goals: 24 });
  assert.equal(w.asOf, '2026-12-08');
  assert.equal(w.nationalAsOf, '2026-11-15');
  assert.equal(fullDay(w.asOf), '8 Dec 2026');
  assert.equal(parseWikiCareer(doc('<table class="wikitable"><tr><th>No.</th><th>Date</th></tr><tr><td>1</td><td>2004</td></tr></table>')), null);
});

test('reserve and youth sides by name', () => {
  for (const n of ['Sporting CP B', 'Bayern Munich II', 'Bryne 2', 'Krasnodar-2', 'Real Madrid Castilla', 'Arsenal U21', 'Jong Ajax', 'Barcelona Atlètic']) assert.ok(isReserveTeam(n), n);
  for (const n of ['Real Madrid', 'Atlético Madrid', 'Willem II', 'Schalke 04', 'Mainz 05', 'Paris FC']) assert.ok(!isReserveTeam(n), n);
  assert.ok(isYouthTeam('Portugal U21') && isYouthTeam('Argentina Olympic') && !isYouthTeam('Portugal'));
});

const n = (o) => ({ apps: null, goals: null, assists: null, shots: null, floor: [], ...o });
const log = [
  { slug: 'esp.1', year: '2003', teamId: '1', url: 'a' }, { slug: 'esp.1', year: '2004', teamId: '1', url: 'b' },
  { slug: 'eng.1', year: '2004', teamId: '2', url: 'c' }, { slug: 'fifa.world', year: '2005', teamId: '9', url: 'd' },
];
const records = [
  { ...log[0], name: 'LaLiga', numbers: n({ apps: 30, goals: 10, assists: 4 }) },
  { ...log[1], name: 'LaLiga', numbers: n({ apps: 10, goals: 4, assists: 0 }) },
  { ...log[2], name: 'Premier League', numbers: n({ apps: 14, goals: 6, assists: 3 }) },
  { ...log[3], name: 'World Cup', numbers: n({ apps: 3, goals: 1, assists: 1 }) },
];

test('the full record: Wikipedia apps and goals, ESPN assists marked short where it has fewer games', () => {
  const wiki = parseWikiCareer(doc(PAGE));
  const seasons = careerSeasons(log, wiki);
  assert.deepEqual(seasons.map((s) => s.label), ['2004–05', '2003–04']);
  const ids = matchClubs(seasons);
  assert.deepEqual([...ids], [['Town', '1'], ['City', '2']]);
  const rows = clubRows(seasons, records, ids, wiki.asOf);
  const town = rows.find((r) => r.year === '2003');
  assert.equal(town.numbers.apps, 40);
  assert.equal(town.numbers.goals, 13);
  assert.equal(town.numbers.assists, 4);
  assert.deepEqual(town.numbers.floor, ['assists']);
  assert.equal(town.numbers.seen.assists, 30);
  assert.deepEqual(town.comps.map((c) => [c.name, c.numbers.apps, c.numbers.assists]), [['La Liga', 30, 4], ['Copa del Rey', 4, null], ['Champions League', 6, null]]);
  // Over for good: ESPN having one more game than Wikipedia changes nothing.
  assert.equal(rows.find((r) => r.club === 'City').numbers.apps, 13);
  // Still being played when Wikipedia was last updated: ESPN's newer numbers.
  assert.equal(clubRows(seasons, records, ids, '2005-01-10').find((r) => r.club === 'City').numbers.apps, 14);

  const teams = careerTeams(rows, records, wiki);
  assert.deepEqual(teams.map((t) => [t.name, t.teamId, t.numbers.apps, t.numbers.goals, t.from, t.to]), [['City', '2', 13, 6, 2004, 2005], ['Town', '1', 50, 17, 2003, 2005], ['Spain', '9', 13, 5, 2004, 2005]]);
  const all = sumNumbers(teams.map((t) => t.numbers));
  assert.equal(all.apps, 76);
  assert.equal(all.goals, 28);
  assert.deepEqual(seasonSums(rows).map((s) => [s.year, s.numbers.goals]), [['2003', 13], ['2004', 10]]);
  assert.deepEqual(careerSpells(rows, wiki, null, '1').clubs.map((c) => [c.name, c.years]), [['Town', '2003–now'], ['City', '2004–2005']]);
});

test('without ESPN, or without Wikipedia, the other stands alone', () => {
  const wiki = parseWikiCareer(doc(PAGE));
  const rows = clubRows(careerSeasons([], wiki), [], new Map());
  assert.equal(sumNumbers(rows.map((r) => r.numbers)).goals, 23);
  const seasons = careerSeasons(log, null);
  const espn = clubRows(seasons, records);
  assert.equal(sumNumbers(careerTeams(espn, records, null).map((t) => t.numbers)).goals, 21);
  assert.deepEqual(withOfficial(null, { apps: 2, goals: 1 }).floor, []);
});

test('a namesake is refused', () => {
  const wiki = parseWikiCareer(doc(PAGE));
  assert.ok(sameCareer(log, wiki));
  assert.ok(!sameCareer([{ slug: 'eng.1', year: '2020', teamId: '5' }, { slug: 'eng.1', year: '2021', teamId: '5' }], wiki));
  const pages = [
    { title: 'Pedro Gil', description: 'Spanish politician (born 1990)' },
    { title: 'Pedro Gil (footballer, born 1985)', description: 'Spanish footballer (born 1985)' },
    { title: 'Pedro Gil (footballer, born 1990)', description: 'Spanish footballer (born 1990)' },
  ];
  assert.equal(pickWikiPage(pages, { name: 'Pedro Gil', born: 1990 }), 'Pedro Gil (footballer, born 1990)');
  assert.equal(pickWikiPage(pages, { name: 'Pedro Gil', born: 1991 }), '');
  assert.equal(pickWikiPage(pages, { name: 'Pedro Gil', born: null }), '');
  // No year in the description: the births category says it.
  const plain = { title: 'Wes Burns', description: 'Welsh footballer' };
  assert.equal(pickWikiPage([{ ...plain, categories: [{ title: 'Category:1994 births' }] }], { name: 'Wes Burns', born: 1994 }), 'Wes Burns');
  assert.equal(pickWikiPage([plain], { name: 'Wes Burns', born: 1994 }), '');
});

test('a club missing from the Wikipedia table comes from ESPN; reserve sides and renamed clubs do not', () => {
  const wiki = parseWikiCareer(doc(PAGE));
  const more = [...log, { slug: 'arg.1', year: '2002', teamId: '5', url: 'e' }, { slug: 'arg.1', year: '2003', teamId: '5', url: 'f' }, { slug: 'esp.2', year: '2003', teamId: '6', url: 'g' }];
  const teams = [{ id: '1', name: 'Town' }, { id: '2', name: 'City' }, { id: '5', name: 'Godoy Cruz' }, { id: '6', name: 'Town B' }];
  const { seasons, ids, extra } = linkClubs(more, wiki, teams);
  assert.deepEqual([...extra], [['5', 'Godoy Cruz']]);
  assert.deepEqual(seasons.map((s) => s.year), ['2004', '2003', '2002']);
  const recs = [...records, { ...more[4], name: 'Liga', numbers: n({ apps: 20, goals: 3 }) }, { ...more[5], name: 'Liga', numbers: n({ apps: 37, goals: 10 }) }, { ...more[6], name: 'LaLiga 2', numbers: n({ apps: 2, goals: 1 }) }];
  const rows = clubRows(seasons, recs, ids, wiki.asOf, extra);
  assert.deepEqual(rows.filter((r) => r.club === 'Godoy Cruz').map((r) => [r.year, r.numbers.apps, r.numbers.goals]), [['2003', 37, 10], ['2002', 20, 3]]);
  assert.equal(sumNumbers(rows.map((r) => r.numbers)).apps, 63 + 57);
  // Town unlinked under ESPN's other name for it: not a second club.
  const odd = linkClubs([{ slug: 'esp.1', year: '2004', teamId: '1', url: 'b' }, log[2]], wiki, [{ id: '1', name: 'København' }, { id: '2', name: 'Stad' }]);
  assert.equal(odd.extra.size, 0);
});

test('CONCACAF is not CAF, and a heading that lists two cups names neither', () => {
  const page = (head, note) => doc(`<table class="wikitable"><tr><th rowspan="2">Club</th><th rowspan="2">Season</th><th colspan="3">League</th><th colspan="2">National cup<sup><a href="#cite_note-h">[a]</a></sup></th><th colspan="2">Continental</th><th colspan="2">Total</th></tr><tr><th>Division</th><th>Apps</th><th>Goals</th><th>Apps</th><th>Goals</th><th>Apps</th><th>Goals</th><th>Apps</th><th>Goals</th></tr><tr><td>Racing</td><td>2016</td><td>Argentine Primera División</td><td>3</td><td>0</td><td>2</td><td>0</td><td>7<sup><a href="#cite_note-c">[b]</a></sup></td><td>1</td><td>12</td><td>1</td></tr></table><ol><li id="cite_note-h"><span class="reference-text">${head}</span></li><li id="cite_note-c"><span class="reference-text">${note}</span></li></ol>`);
  const names = (h, c) => parseWikiCareer(page(h, c)).clubs[0].comps.map((x) => x.name);
  assert.deepEqual(names('Includes Copa Argentina, Coppa Italia', 'Appearances in CONCACAF Champions Cup'), ['Argentine Primera División', 'National cup', 'Concacaf Champions Cup']);
  assert.deepEqual(names('Includes Copa Argentina', 'Appearances in CAF Champions League').slice(1), ['Copa Argentina', 'CAF Champions League']);
});
