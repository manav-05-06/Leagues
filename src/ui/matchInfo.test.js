import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recentForm, formLabel, matchFacts, lineups, headToHead, competitionName, matchTableRows } from './matchInfo.js';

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

test('headToHead: wins, draws and goals from this match\'s two teams', () => {
  const ev = (id, date, h, a, hs, as, extra = {}) => ({
    id, date, status: 'post', statusType: { state: 'post', completed: true }, competitionName: '2025-26 English Premier League',
    competitors: [
      { homeAway: 'home', team: { id: h, displayName: `Team ${h}`, abbreviation: `T${h}` }, score: String(hs), winner: hs > as },
      { homeAway: 'away', team: { id: a, displayName: `Team ${a}`, abbreviation: `T${a}` }, score: String(as), winner: as > hs },
    ],
    ...extra,
  });
  const out = headToHead([{ type: 'head-to-head', events: [
    ev('1', '2025-11-23T16:30:00Z', '359', '367', 4, 1),
    ev('2', '2026-02-22T16:30:00Z', '367', '359', 1, 4),
    ev('3', '2025-07-31T11:30:00Z', '359', '367', 0, 1, { competitionName: '2025 Club Friendly' }),
    ev('4', '2024-09-15T13:00:00Z', '367', '359', 2, 2),
    ev('5', '2027-01-01T13:00:00Z', '367', '359', 0, 0, { status: 'pre', statusType: { state: 'pre', completed: false } }),
  ] }], '367', '359');
  assert.deepEqual(out.games.map((g) => g.id), ['2', '1', '3', '4']);
  assert.deepEqual(out.wins, { 367: 1, 359: 2 });
  assert.equal(out.draws, 1);
  assert.deepEqual(out.goals, { 367: 5, 359: 10 });
  assert.equal(out.games[2].competition, 'Club Friendly');
  assert.equal(out.games[0].winnerId, '359');
});

test('headToHead: nothing to show gives null', () => {
  assert.equal(headToHead(null, '1', '2'), null);
  assert.equal(headToHead([{ type: 'head-to-head', events: [] }], '1', '2'), null);
});

test('competitionName: drops the season', () => {
  assert.equal(competitionName('2024-25 English Premier League'), 'English Premier League');
  assert.equal(competitionName('2025 Club Friendly'), 'Club Friendly');
  assert.equal(competitionName('FA Cup'), 'FA Cup');
});

test('matchTableRows: a run of rows for close teams, two rows for far ones', () => {
  const entries = Array.from({ length: 20 }, (_, i) => ({ rank: i + 1, team: { id: String(100 + i) }, stats: { points: String(40 - i * 2) } }));
  const close = matchTableRows([{ entries }], '103', '105');
  assert.deepEqual(close.rows.map((r) => r.rank), [3, 4, 5, 6, 7]);
  assert.deepEqual(close.rows.map((r) => r.side), [null, 'home', null, 'away', null]);
  assert.equal(close.pointsGap, 4);
  assert.ok(close.rows.every((r) => !r.gapBefore));

  const far = matchTableRows([{ entries }], '119', '100');
  assert.deepEqual(far.rows.map((r) => [r.rank, r.side, r.gapBefore]), [[1, 'away', false], [20, 'home', true]]);
  assert.equal(far.pointsGap, 38);

  // Top of the table: no row above the leader.
  assert.deepEqual(matchTableRows([{ entries }], '100', '101').rows.map((r) => r.rank), [1, 2, 3]);
  // The group holding both teams; null when they are not in one.
  assert.equal(matchTableRows([{ entries: entries.slice(0, 5) }, { entries: entries.slice(5) }], '100', '110'), null);
  assert.equal(matchTableRows(undefined, '1', '2'), null);
});
