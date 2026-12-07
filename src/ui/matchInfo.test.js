import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recentForm, formLabel, matchFacts, lineups } from './matchInfo.js';

const lastFiveGames = [{
  team: { id: '359' },
  events: [
    { id: '2', gameDate: '2026-11-21T15:00Z', homeTeamId: '361', awayTeamId: '359', homeTeamScore: '2', awayTeamScore: '2', gameResult: 'D',
      opponent: { displayName: 'Newcastle United', abbreviation: 'NEW' } },
    { id: '1', gameDate: '2026-11-01T16:30Z', homeTeamId: '364', awayTeamId: '359', homeTeamScore: '0', awayTeamScore: '1', gameResult: 'W',
      opponent: { displayName: 'Liverpool', abbreviation: 'LIV' } },
    { id: '3', gameDate: '2026-11-24T20:00Z', homeTeamId: '359', awayTeamId: '124', homeTeamScore: '0', awayTeamScore: '1', gameResult: 'L',
      opponent: { displayName: 'Dortmund', abbreviation: 'DOR' } },
  ],
}];

test('recentForm: oldest first, score from the team side', () => {
  const f = recentForm(lastFiveGames)['359'];
  assert.deepEqual(f.map((g) => [g.result, g.score, g.venue, g.opponentShort]), [
    ['W', '1–0', 'A', 'LIV'],
    ['D', '2–2', 'A', 'NEW'],
    ['L', '0–1', 'H', 'DOR'],
  ]);
  assert.match(formLabel(f[0]), /^Won 1–0 at Liverpool, /);
  assert.match(formLabel(f[2]), /^Lost 0–1 v Dortmund/);
  assert.deepEqual(recentForm(undefined), {});
});

test('matchFacts: venue, attendance and TV without repeats', () => {
  const f = matchFacts({
    gameInfo: { venue: { fullName: 'Emirates Stadium', address: { city: 'London', country: 'England' } }, attendance: 60243 },
    broadcasts: [
      { media: { name: 'USA Network', shortName: 'USA Net' }, region: 'us' },
      { media: { name: 'USA Network', shortName: 'USA Net' }, region: 'us' },
      { media: { name: 'Telemundo', shortName: 'Tele' }, region: 'us' },
    ],
  });
  assert.deepEqual(f, {
    venue: 'Emirates Stadium', city: 'London, England', attendance: 60243,
    tv: [{ name: 'USA Network', region: 'US' }, { name: 'Telemundo', region: 'US' }],
  });
  assert.equal(matchFacts({ gameInfo: { venue: { fullName: 'Anfield' } } }).attendance, null);
  assert.deepEqual(matchFacts(undefined).tv, []);
});

test('lineups: grouped by position in formation order, with bench', () => {
  const p = (id, place, pos, starter = true, extra = {}) => ({
    starter, formationPlace: String(place), position: { abbreviation: pos }, jersey: id,
    athlete: { id, displayName: `P${id}`, shortName: `P${id}` }, ...extra,
  });
  const l = lineups([
    { homeAway: 'home', formation: '4-2-3-1', roster: [
      p('9', 11, 'F'), p('1', 1, 'G'), p('6', 6, 'CD-L'), p('8', 8, 'DM'), p('2', 2, 'RB'),
      p('19', 0, 'SUB', false, { subbedIn: true }), p('30', 0, 'SUB', false),
    ] },
    { homeAway: 'away', roster: [p('5', 0, 'SUB', false)] },
  ]);
  assert.equal(l.home.formation, '4-2-3-1');
  assert.deepEqual(l.home.groups.map((g) => [g.key, g.players.map((x) => x.id)]), [
    ['G', ['1']], ['D', ['2', '6']], ['M', ['8']], ['F', ['9']],
  ]);
  assert.deepEqual(l.home.bench.map((b) => [b.id, b.subbedIn]), [['19', true], ['30', false]]);
  assert.equal(l.away, null, 'no starters yet means no line-up');
});
