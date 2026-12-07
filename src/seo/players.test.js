import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playerFromEspn } from './normalize.js';
import { buildHead, isIndexable } from './meta.js';
import { leadersHtml, playerPageHtml, squadHtml, siteLinksHtml } from './shell.js';
import { paths } from '../routes.js';

const athlete = {
  athlete: {
    id: '280555', displayName: 'Bukayo Saka', jersey: '7', age: 25, displayDOB: '5/9/2001', citizenship: 'England',
    position: { abbreviation: 'F', displayName: 'Forward' },
    team: { id: '359', displayName: 'Arsenal' },
    statsSummary: {
      displayName: '2026-27 Premier League Stats',
      statistics: [
        { name: 'starts-subIns', displayValue: '7 (1)' },
        { name: 'totalGoals', displayValue: '3' },
        { name: 'goalAssists', displayValue: '1' },
        { name: 'totalShots', displayValue: '17' },
      ],
    },
  },
};

test('paths: stats and player pages', () => {
  assert.equal(paths.stats('eng.1'), '/league/premier-league/stats');
  assert.equal(paths.player({ id: '280555', name: 'Bukayo Saka' }), '/player/280555/bukayo-saka');
  assert.equal(paths.player({ id: '1', name: 'Vinícius Júnior' }), '/player/1/vinicius-junior');
});

test('playerFromEspn: profile, season label and numbers', () => {
  const p = playerFromEspn(athlete);
  assert.equal(p.name, 'Bukayo Saka');
  assert.equal(p.birthDate, '2001-05-09');
  assert.equal(p.statsLabel, '2026-27 Premier League');
  assert.deepEqual([p.stats.apps, p.stats.goals, p.stats.assists, p.stats.shots], [8, 3, 1, 17]);
  assert.deepEqual(p.team, { id: '359', name: 'Arsenal', logo: '' });
  assert.equal(playerFromEspn(null), null);
});

test('buildHead: player title, description, Person data; indexable only with a club', () => {
  const p = playerFromEspn(athlete);
  const head = buildHead(p, 'https://example.com');
  assert.equal(head.title, 'Bukayo Saka: 2026-27 Premier League stats, goals and assists | Matchday Arena');
  assert.match(head.description, /3 goals and 1 assist in 8 appearances, 17 shots/);
  assert.equal(head.canonical, 'https://example.com/player/280555/bukayo-saka');
  const person = head.jsonLd.find((j) => j['@type'] === 'Person');
  assert.equal(person.birthDate, '2001-05-09');
  assert.equal(person.affiliation.name, 'Arsenal');
  assert.equal(isIndexable(p), true);
  assert.equal(isIndexable({ ...p, team: null }), false);
});

test('buildHead: league stats page', () => {
  const head = buildHead({ kind: 'stats', espnSlug: 'eng.1', name: 'Premier League', season: '2026', leader: { name: 'Erling Haaland', value: 12 } }, 'https://example.com');
  assert.equal(head.title, 'Premier League top scorers and stats 2026-27 | Matchday Arena');
  assert.match(head.description, /Erling Haaland leads the Premier League 2026-27 scoring charts with 12 goals/);
  assert.equal(head.canonical, 'https://example.com/league/premier-league/stats');
  assert.match(head.robots, /^index/);
});

test('leadersHtml, playerPageHtml, squadHtml: linked players and clubs', () => {
  const row = (id, name, value, rank) => ({ id, name, value, rank, apps: 14, team: { id: '382', name: 'Manchester City' } });
  const html = leadersHtml({ goals: [row('253989', 'Erling Haaland', 12, 1)], assists: [], contributions: [] }, 'Premier League');
  assert.match(html, /<a href="\/player\/253989\/erling-haaland">Erling Haaland<\/a> \(<a href="\/team\/382\/manchester-city">Manchester City<\/a>\) leads the Premier League with 12 goals in 14 appearances/);
  assert.doesNotMatch(html, /Most assists/);

  const page = playerPageHtml(playerFromEspn(athlete));
  assert.match(page, /<h1>Bukayo Saka<\/h1>/);
  assert.match(page, /href="\/players\/compare\?a=280555"/);
  assert.match(page, /href="\/team\/359\/arsenal"/);

  const squad = squadHtml([{ id: '1', name: 'David Raya', pos: 'G', jersey: '1' }, { id: '2', name: 'Bukayo Saka', pos: 'F', jersey: '7' }], 'Arsenal');
  assert.ok(squad.indexOf('Goalkeepers') < squad.indexOf('Forwards'));
  assert.match(squad, /7 <a href="\/player\/2\/bukayo-saka">/);
  assert.equal(squadHtml([], 'Arsenal'), '');

  assert.match(siteLinksHtml(), /href="\/league\/premier-league\/stats"/);
});
