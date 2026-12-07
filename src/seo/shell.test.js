import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteLinksHtml, homeShellHtml, matchDetailsHtml, standingsTableHtml, staticPageHtml } from './shell.js';

test('siteLinksHtml: every competition with its table, plus the tools', () => {
  const html = siteLinksHtml();
  assert.match(html, /href="\/league\/premier-league"/);
  assert.match(html, /href="\/league\/premier-league\/table"/);
  assert.match(html, /href="\/league\/copa-libertadores\/table"/);
  assert.match(html, /href="\/tactics"/);
  assert.match(html, /href="\/players\/compare"/);
});

test('homeShellHtml: one h1 and the site links', () => {
  const html = homeShellHtml();
  assert.equal((html.match(/<h1>/g) || []).length, 1);
  assert.match(html, /href="\/league\/la-liga\/table"/);
});

test('matchDetailsHtml: result sentence, stats, head-to-head links, team and table links', () => {
  const m = {
    status: 'finished', kickoff: '2026-12-06T16:30Z',
    league: { espnSlug: 'eng.1', name: 'EPL', timeZone: 'Europe/London' },
    venue: { name: 'Tottenham Hotspur Stadium', city: 'London' },
    home: { id: '367', name: 'Tottenham Hotspur', score: 1 },
    away: { id: '359', name: 'Arsenal', score: 1 },
  };
  const side = (homeAway, id, name, value) => ({
    homeAway, team: { id, displayName: name },
    statistics: [{ name: 'possessionPct', displayValue: value, label: 'Possession' }, { name: 'totalShots', displayValue: '10', label: 'Shots' }],
  });
  const summary = {
    boxscore: { teams: [side('home', '367', 'Tottenham Hotspur', '40'), side('away', '359', 'Arsenal', '60')] },
    seasonseries: [{ type: 'head-to-head', events: [{
      id: '740865', date: '2026-02-22T16:30:00Z', status: 'post', statusType: { state: 'post', completed: true },
      competitionName: '2025-26 English Premier League',
      competitors: [
        { homeAway: 'home', team: { id: '367', displayName: 'Tottenham Hotspur' }, score: '1', winner: false },
        { homeAway: 'away', team: { id: '359', displayName: 'Arsenal' }, score: '4', winner: true },
      ],
    }] }],
  };
  const html = matchDetailsHtml(summary, m);
  assert.match(html, /Tottenham Hotspur and Arsenal drew 1-1 in the Premier League on Sun, 6 Dec 2026 at Tottenham Hotspur Stadium, London\./);
  assert.match(html, /<h2>Match stats<\/h2>/);
  assert.match(html, /href="\/match\/740865\/tottenham-hotspur-vs-arsenal"/);
  assert.match(html, /Last meeting: Tottenham Hotspur 0 wins, 0 draws, Arsenal 1 win\./);
  assert.match(html, /href="\/team\/359\/arsenal"/);
  assert.match(html, /href="\/league\/premier-league\/table"/);
});

test('standingsTableHtml: rows in rank order with team links', () => {
  const entry = (id, name, rank, pts) => ({
    team: { id, displayName: name },
    stats: [{ name: 'rank', displayValue: String(rank) }, { name: 'points', displayValue: String(pts) }, { name: 'gamesPlayed', displayValue: '15' }],
  });
  const html = standingsTableHtml({ children: [{ name: 'Premier League', standings: { entries: [entry('364', 'Liverpool', 2, 30), entry('359', 'Arsenal', 1, 33)] } }] });
  assert.ok(html.indexOf('Arsenal') < html.indexOf('Liverpool'));
  assert.match(html, /<a href="\/team\/359\/arsenal">Arsenal<\/a>/);
  assert.equal(standingsTableHtml(null), '');
});

test('staticPageHtml: real text for each tool page, safe fallback', () => {
  assert.match(staticPageHtml('tactics'), /4-3-3/);
  assert.match(staticPageHtml('nope'), /<h1>Matchday Arena<\/h1>/);
});
