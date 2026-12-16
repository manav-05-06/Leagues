// Builds src/data/guess.js for the daily guessing game (/guess): every squad
// player in the top five leagues, and who can be a day's answer. From ESPN's
// squad lists.
//
//   node scripts/build-guess-data.mjs
//
// Run it after each transfer window, and a few weeks into a new season (it goes
// by who has been playing). It asks ESPN for about a hundred squads, one at a
// time, so it takes a minute.
import fs from 'node:fs';
import ballonDor from '../src/data/ballonDor.js';
import { COMPETITION_WEIGHT, teamTier } from '../src/ui/importance.js';

const OUT = new URL('../src/data/guess.js', import.meta.url);
const LEAGUES = ['eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1'];
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const POSITIONS = { G: 'GK', D: 'DEF', M: 'MID', F: 'FWD' };
const NOMINEE_YEARS = 4; // Ballon d'Or rankings that still make a player well known
const PLAYER_ANSWERS = 200;

// Where a country is, for "right continent" clues. A squad with a country that isn't here stops the script: add it.
const CONTINENTS = {
  Europe: 'Albania Andorra Armenia Austria Azerbaijan Belarus Belgium Bosnia_and_Herzegovina Bulgaria Croatia Cyprus Czechia Denmark England Estonia Faroe_Islands Finland France Georgia Germany Greece Hungary Iceland Israel Italy Kazakhstan Kosovo Latvia Liechtenstein Lithuania Luxembourg Malta Moldova Montenegro Netherlands North_Macedonia Northern_Ireland Norway Poland Portugal Republic_of_Ireland Romania Russia Scotland Serbia Slovakia Slovenia Spain Sweden Switzerland Türkiye Ukraine Wales',
  Africa: 'Algeria Angola Benin Burkina_Faso Burundi Cameroon Cape_Verde_Islands Central_African_Republic Chad Comoros Congo Congo_DR Egypt Equatorial_Guinea Gabon Gambia Ghana Guinea Guinea-Bissau Ivory_Coast Kenya Liberia Libya Madagascar Malawi Mali Mauritania Morocco Mozambique Namibia Niger Nigeria Rwanda Senegal Sierra_Leone South_Africa Sudan Tanzania Togo Tunisia Uganda Zambia Zimbabwe',
  'South America': 'Argentina Bolivia Brazil Chile Colombia Ecuador Guyana Paraguay Peru Suriname Uruguay Venezuela',
  'North America': 'Canada Costa_Rica Cuba Curaçao Curacao Dominican_Republic El_Salvador Guadeloupe Guatemala Haiti Honduras Jamaica Martinique Mexico Nicaragua Panama Trinidad_and_Tobago USA',
  Asia: 'China Indonesia Iran Iraq Japan Jordan Lebanon Malaysia Palestine Philippines Saudi_Arabia South_Korea Syria Thailand Uzbekistan',
  Oceania: 'Australia New_Zealand',
};
const CONTINENT = new Map(Object.entries(CONTINENTS).flatMap(([c, list]) => list.split(' ').map((n) => [n.replaceAll('_', ' '), c])));

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function getJson(url, tries = 4) {
  for (let i = 1; ; i++) {
    const res = await fetch(url);
    if (res.ok) return res.json();
    if (i === tries) throw new Error(`${res.status} ${url}`);
    await wait(2000 * i);
  }
}

const teamsOf = async (slug) => (await getJson(`${SITE}/${slug}/teams`)).sports[0].leagues[0].teams.map((t) => t.team);
const stat = (athlete, name) => {
  for (const c of athlete.statistics?.splits?.categories || []) {
    const s = (c.stats || []).find((x) => x.name === name);
    if (s) return Number(s.value) || 0;
  }
  return 0;
};

// Points for a place in a recent Ballon d'Or ranking, by ESPN id.
const nominee = new Map();
for (const { rows } of [...ballonDor.years].sort((x, y) => y.year - x.year).slice(0, NOMINEE_YEARS)) {
  for (const [rank, index] of rows) {
    const id = ballonDor.players[index]?.[2];
    if (id) nominee.set(String(id), (nominee.get(String(id)) || 0) + Math.max(20, 45 - rank));
  }
}

const inEurope = new Set();
for (const cup of ['uefa.champions', 'uefa.europa']) {
  for (const t of await teamsOf(cup)) inEurope.add(String(t.id));
}

const teams = [];
const players = [];
for (const league of LEAGUES) {
  for (const t of await teamsOf(league)) {
    const { athletes = [] } = await getJson(`${SITE}/${league}/teams/${t.id}/roster`);
    const tier = teamTier({ id: t.id, name: t.displayName });
    const big = { 1: 25, 2: 15 }[tier] || (inEurope.has(String(t.id)) ? 6 : 0);
    const squad = athletes
      .filter((a) => a.id && a.displayName && a.dateOfBirth && a.citizenship && POSITIONS[a.position?.abbreviation])
      .map((a) => ({
        id: String(a.id),
        name: a.displayName,
        country: a.citizenship,
        code: (a.flag?.href || '').match(/countries\/500\/(\w+)\.png/)?.[1] || '',
        pos: POSITIONS[a.position.abbreviation],
        born: a.dateOfBirth.slice(0, 10),
        number: Number(a.jersey) || 0,
        team: teams.length,
        apps: stat(a, 'appearances'),
        // How well known: a regular at a big club, goals and assists, Ballon d'Or rankings.
        fame: big + Math.min(stat(a, 'appearances'), 15) + 2 * stat(a, 'totalGoals') + 1.5 * stat(a, 'goalAssists')
          + (nominee.get(String(a.id)) || 0) + (COMPETITION_WEIGHT[league] - 18),
      }));
    const most = Math.max(0, ...squad.map((p) => p.apps));
    for (const p of squad) p.regular = p.apps > 0 && p.apps >= most / 2;
    // The team puzzle's clues: five of the squad's regulars, the least known first.
    const known = squad.filter((p) => p.regular && p.number).sort((a, b) => b.fame - a.fame);
    const clues = [10, 7, 4, 2, 0].map((i) => known[i]?.id).filter(Boolean);
    teams.push({
      id: String(t.id), name: t.displayName, short: t.shortDisplayName || t.displayName, league,
      color: t.color || '', alt: t.alternateColor || '', clues,
      answer: clues.length === 5 && (['eng.1', 'esp.1'].includes(league) || tier > 0 || inEurope.has(String(t.id))),
    });
    players.push(...squad);
    process.stdout.write(`${t.displayName} ${squad.length}/${athletes.length}  `);
    await wait(250);
  }
}

// One entry per player (a loan can list him twice: keep where he plays).
const byId = new Map();
for (const p of players) if (!byId.has(p.id) || byId.get(p.id).apps < p.apps) byId.set(p.id, p);
const all = [...byId.values()].sort((a, b) => b.fame - a.fame);
const answers = all.filter((p) => p.regular || nominee.has(p.id)).slice(0, PLAYER_ANSWERS);

const countries = [...new Map(all.map((p) => [p.country, p.code])).entries()].sort((a, b) => a[0].localeCompare(b[0]));
const unplaced = countries.filter(([name]) => !CONTINENT.has(name)).map(([name]) => name);
if (unplaced.length) throw new Error(`Add to CONTINENTS: ${unplaced.join(', ')}`);
const countryIndex = new Map(countries.map(([name], i) => [name, i]));

fs.writeFileSync(OUT, `// Made by scripts/build-guess-data.mjs; don't edit by hand.
// From ESPN's squad lists. players: [ESPN id, name, country's index, position,
// born, shirt number (0: none), team's index], best known first: the first
// \`answers\` of them can be a day's answer. countries: [name, flag code, continent].
export default {
"built": ${JSON.stringify(new Date().toISOString().slice(0, 10))},
"answers": ${answers.length},
"countries": ${JSON.stringify(countries.map(([name, code]) => [name, code, CONTINENT.get(name)]))},
"teams": [
${teams.map((t) => JSON.stringify(t)).join(',\n')}
],
"players": [
${[...answers, ...all.filter((p) => !answers.includes(p))]
    .map((p) => JSON.stringify([p.id, p.name, countryIndex.get(p.country), p.pos, p.born, p.number, p.team])).join(',\n')}
]
};
`);
console.log(`\n${teams.length} teams (${teams.filter((t) => t.answer).length} can be an answer), ${all.length} players (${answers.length} can be an answer)`);
