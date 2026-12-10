import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tableZones, zoneTone, signed, seasonLabel, gamesPlayed, liveStandings, recordLiveBaseline, pruneLiveBaseline, liveMovements } from './leagueTable.js';

const row = (rank, note, played = '13') => ({ rank, note: note ? { description: note } : null, stats: { played } });

test('tableZones: zones in table order, relegation is bad', () => {
  const groups = [{ entries: [
    row(1, 'Champions League'), row(4, 'Champions League'), row(5, 'Europa League'),
    row(6, 'Conference League qualifiers'), row(10), row(18, 'Relegation'), row(20, 'Relegation'),
  ] }];
  const zones = tableZones(groups);
  assert.deepEqual(zones.map((z) => [z.label, z.tone]), [
    ['Champions League', 'good-1'], ['Europa League', 'good-2'], ['Conference League qualifiers', 'mid'], ['Relegation', 'bad'],
  ]);
  assert.equal(zoneTone(groups[0].entries[5], zones), 'bad');
  assert.equal(zoneTone(groups[0].entries[4], zones), null);
});

test('tableZones merges zones across groups (World Cup)', () => {
  const zones = tableZones([
    { entries: [row(1, 'Advance to Round of 32'), row(3, 'Best 8 advance'), row(4, 'Eliminated')] },
    { entries: [row(1, 'Advance to Round of 32'), row(4, 'Eliminated')] },
  ]);
  assert.deepEqual(zones.map((z) => z.tone), ['good-1', 'good-2', 'bad']);
  assert.deepEqual(tableZones(null), []);
});

test('formatting helpers', () => {
  assert.equal(signed('5'), '+5');
  assert.equal(signed('-3'), '-3');
  assert.equal(signed('0'), '0');
  assert.equal(seasonLabel('2026'), '2026–27');
  assert.equal(gamesPlayed([{ entries: [row(1, null, '12'), row(2, null, '13')] }]), 13);
});

test('seasonGlance: leader with gap, best attack and defence, ties to the higher place', async () => {
  const { seasonGlance } = await import('./leagueTable.js');
  const row = (rank, name, s) => ({ rank, team: { name, shortName: name.slice(0, 3).toUpperCase() }, stats: s });
  const g = seasonGlance([
    row(2, 'City', { played: '14', wins: '8', draws: '3', losses: '3', goalsFor: '27', goalsAgainst: '17', points: '27' }),
    row(1, 'Arsenal', { played: '14', wins: '9', draws: '4', losses: '1', goalsFor: '21', goalsAgainst: '11', points: '31' }),
    row(3, 'Chelsea', { played: '14', wins: '7', draws: '1', losses: '6', goalsFor: '27', goalsAgainst: '24', points: '22' }),
  ]);
  const by = Object.fromEntries(g.map((x) => [x.key, x]));
  assert.equal(by.leader.team.name, 'Arsenal');
  assert.equal(by.leader.detail, '4 pts clear of CIT');
  assert.equal(by.attack.team.name, 'City', 'tie on 27 goes to the higher-placed team');
  assert.equal(by.defence.value, '11 conceded');
  assert.equal(by.wins.team.name, 'Arsenal');
  assert.deepEqual(seasonGlance([]), []);
});


const NOW_LT = new Date('2026-12-09T23:30:00Z');
const team = (id, rank, pts, gf, ga, played = 15, note = null) => ({
  id, rank, team: { id, name: `Team ${id}` }, note: note ? { description: note } : null,
  stats: { played: String(played), wins: '0', draws: '0', losses: '0', goalsFor: String(gf), goalsAgainst: String(ga), goalDiff: String(gf - ga), points: String(pts) },
});
const table = () => [{ groupName: 'L', entries: [
  team('A', 1, 30, 30, 10, 15, 'Champions League'),
  team('B', 2, 29, 25, 12, 15, 'Champions League'),
  team('C', 3, 20, 18, 18),
  team('D', 4, 10, 8, 25, 15, 'Relegation'),
] }];
const game = (id, home, away, hs, as, status = 'live', extra = {}) => ({
  id, leagueSlug: 'esp.1', seasonYear: 2026, status, statusDetail: status === 'live' ? "61'" : 'FT',
  kickoff: '2026-12-09T22:15:00Z', homeTeamId: home, awayTeamId: away,
  homeTeam: { name: `Team ${home}` }, awayTeam: { name: `Team ${away}` }, score: { home: String(hs), away: String(as) }, ...extra,
});
const opts = { slug: 'esp.1', season: '2026', now: NOW_LT };

test('liveStandings: live scores move teams, zones stay with the positions', () => {
  // B beating A 0-2 away: B goes top, A drops to 2nd.
  const { groups, live } = liveStandings(table(), [game('m1', 'A', 'B', 0, 2)], opts);
  assert.equal(live, true);
  const rows = groups[0].entries;
  assert.deepEqual(rows.map((e) => [e.team.id, e.rank, e.prevRank, e.stats.points]), [
    ['B', 1, 2, '32'], ['A', 2, 1, '30'], ['C', 3, 3, '20'], ['D', 4, 4, '10'],
  ]);
  assert.deepEqual(rows.map((e) => e.note?.description ?? null), ['Champions League', 'Champions League', null, 'Relegation']);
  assert.deepEqual([rows[0].stats.played, rows[0].stats.wins, rows[0].stats.goalDiff], ['16', '1', '15']);
  assert.deepEqual([rows[0].live.gf, rows[0].live.ga, rows[0].live.home, rows[0].live.minute], [2, 0, false, "61'"]);
  assert.equal(rows[1].stats.losses, '1');
  assert.equal(rows[2].live, undefined);
});

test('liveStandings: other leagues, other seasons, upcoming or old games change nothing', () => {
  const t = table();
  assert.equal(liveStandings(t, [game('m1', 'A', 'B', 0, 2, 'live', { leagueSlug: 'eng.1' })], opts).groups, t);
  assert.equal(liveStandings(t, [game('m1', 'A', 'B', 0, 2, 'live', { seasonYear: 2025 })], opts).groups, t);
  assert.equal(liveStandings(t, [game('m1', 'A', 'B', 0, 0, 'upcoming')], opts).groups, t);
  assert.equal(liveStandings(t, [game('m1', 'A', 'B', 0, 2, 'finished', { kickoff: '2026-12-09T12:00:00Z' })], opts).groups, t);
});

test('liveStandings: a finished game stays in until the official table counts it', () => {
  const live = [game('m1', 'C', 'D', 1, 1)];
  const baseline = recordLiveBaseline({}, table(), live, opts);
  assert.deepEqual(baseline, { m1: { C: 15, D: 15 } });
  assert.equal(recordLiveBaseline(baseline, table(), live, opts), baseline, 'unchanged when already recorded');
  const ft = [game('m1', 'C', 'D', 1, 1, 'finished')];
  // Official table not updated yet: still counted.
  const pending = liveStandings(table(), ft, { ...opts, baseline });
  assert.equal(pending.live, true);
  assert.equal(pending.groups[0].entries.find((e) => e.team.id === 'C').stats.points, '21');
  // Official table now has it (played 16): not counted twice.
  const updated = table();
  updated[0].entries[2] = team('C', 3, 21, 19, 19, 16);
  updated[0].entries[3] = team('D', 4, 11, 9, 26, 16, 'Relegation');
  assert.equal(liveStandings(updated, ft, { ...opts, baseline }).live, false);
  // Without a baseline (page opened after full time) a finished game isn't guessed at.
  assert.equal(liveStandings(table(), ft, opts).live, false);
  // Old matches drop out of the baseline.
  assert.deepEqual(pruneLiveBaseline(baseline, [], opts), {});
});

test('pruneLiveBaseline keeps other leagues’ live matches', () => {
  const b = { m1: { A: 1 }, m2: { X: 1 } };
  const kept = pruneLiveBaseline(b, [game('m1', 'A', 'B', 0, 0), game('m2', 'X', 'Y', 0, 0, 'live', { leagueSlug: 'eng.1' })], opts);
  assert.equal(kept, b);
});

test('liveMovements: only teams a live score has moved', () => {
  const moves = liveMovements(table(), [game('m1', 'A', 'B', 0, 2), game('m2', 'C', 'D', 1, 0)], opts);
  assert.deepEqual([...moves.entries()], [['B', { rank: 1, prevRank: 2 }], ['A', { rank: 2, prevRank: 1 }]]);
  assert.equal(liveMovements(table(), [game('m1', 'A', 'B', 0, 2, 'finished')], opts).size, 0);
  assert.equal(liveMovements([], [game('m1', 'A', 'B', 0, 2)], opts).size, 0);
});
