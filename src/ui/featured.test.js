import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickFeatured, countdownParts, liveSections, groupByLeague, COVERED_LEAGUE_IDS, carriedOver, mergeMatches, withFreshDayCopies, leagueTableMoving } from './matchFormat.js';
import { teamTier, matchImportance, stageBonus, buildRankIndex, tableBonus } from './importance.js';

const NOW = new Date('2026-11-29T14:00:00Z');
const at = (h, m = 0) => new Date(Date.UTC(2026, 10, 29, h, m)).toISOString();
const mk = (id, status, leagueSlug, kickoff) => ({ id, status, leagueSlug, kickoff });

test('pickFeatured: covered live match wins, earliest kick-off first', () => {
  const list = [
    mk('a', 'live', 'ksa.1', at(12)),
    mk('b', 'live', 'eng.1', at(13)),
    mk('c', 'live', 'esp.1', at(12, 30)),
    mk('d', 'upcoming', 'eng.1', at(15)),
  ];
  assert.equal(pickFeatured(list, NOW).id, 'c');
});

test('pickFeatured: any live match when no covered league is live; bigger competition wins', () => {
  const list = [mk('a', 'live', 'ksa.1', at(13)), mk('b', 'live', 'bra.1', at(12)), mk('d', 'upcoming', 'eng.1', at(15))];
  assert.equal(pickFeatured(list, NOW).id, 'a');
  const sameWeight = [mk('a', 'live', 'bra.1', at(13)), mk('b', 'live', 'mex.1', at(12))];
  assert.equal(pickFeatured(sameWeight, NOW).id, 'b');
});

test('pickFeatured: soonest covered upcoming within 24 hours', () => {
  const list = [
    mk('far', 'upcoming', 'eng.1', new Date(Date.UTC(2026, 10, 30, 15)).toISOString()),
    mk('soon', 'upcoming', 'ita.1', at(17)),
    mk('sooner-uncovered', 'upcoming', 'ksa.1', at(15)),
    mk('done', 'finished', 'eng.1', at(12)),
  ];
  assert.equal(pickFeatured(list, NOW).id, 'soon');
});

test('pickFeatured: every day leads with a match: days ahead, then smaller leagues', () => {
  const later = (id, league, h) => mk(id, 'upcoming', league, new Date(Date.UTC(2026, 11, 2, h)).toISOString());
  assert.equal(pickFeatured([later('small', 'ksa.1', 12), later('fra', 'fra.1', 13), later('ucl', 'uefa.champions', 20)], NOW).id, 'ucl');
  assert.equal(pickFeatured([mk('a', 'finished', 'ksa.1', at(12)), mk('b', 'upcoming', 'ksa.1', at(15))], NOW).id, 'b');
  assert.equal(pickFeatured([mk('a', 'finished', 'ksa.1', at(12))], NOW).id, 'a');
  // With no big league on: a big club's finished game beats a small one to come.
  const barca = { ...mk('barca', 'finished', 'esp.copa_del_rey', at(12)), awayTeam: { name: 'Barcelona' } };
  assert.equal(pickFeatured([barca, mk('b', 'upcoming', 'esp.copa_del_rey', at(15))], NOW).id, 'barca');
  // A finished day still leads with its biggest result.
  assert.equal(pickFeatured([mk('done', 'finished', 'eng.1', at(12)), mk('b', 'upcoming', 'ksa.1', at(15))], NOW).id, 'done');
});

test('countdownParts: two units at most, none once it has started', () => {
  const text = (iso) => countdownParts(iso, NOW).map((p) => `${p.n} ${p.unit}`).join(' ');
  assert.equal(text(new Date(Date.UTC(2026, 11, 1, 18)).toISOString()), '2 days 4 hrs');
  assert.equal(text(at(15, 5)), '1 hr 5 min');
  assert.equal(text(at(14, 45)), '45 min');
  assert.equal(text(at(13)), '');
  assert.equal(text(undefined), '');
});

test('pickFeatured: null when nothing is left to show', () => {
  assert.equal(pickFeatured([], NOW), null);
  assert.equal(pickFeatured(undefined, NOW), null);
  assert.equal(pickFeatured([mk('x', 'postponed', 'eng.1', at(15))], NOW), null);
  const past = mk('p', 'upcoming', 'eng.1', at(13));
  assert.equal(pickFeatured([past], NOW), null);
});

test('COVERED_LEAGUE_IDS lists the six analytics leagues', () => {
  assert.deepEqual(COVERED_LEAGUE_IDS, ['eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1', 'uefa.champions']);
});

test('liveSections: live, next two hours, last four hours, and next kick-off', () => {
  const list = [
    mk('live', 'live', 'eng.1', at(13)),
    mk('soon', 'upcoming', 'eng.1', at(15, 30)),
    mk('later', 'upcoming', 'eng.1', at(19)),
    mk('recent', 'finished', 'eng.1', at(11)),
    mk('recent2', 'finished', 'eng.1', at(12)),
    mk('old', 'finished', 'eng.1', at(8)),
  ];
  const s = liveSections(list, NOW);
  assert.deepEqual(s.live.map((m) => m.id), ['live']);
  assert.deepEqual(s.soon.map((m) => m.id), ['soon']);
  assert.deepEqual(s.finished.map((m) => m.id), ['recent2', 'recent']);
  assert.equal(s.next.id, 'soon');
});

test('pickFeatured: finished day features the covered big result (most goals, then latest)', () => {
  const fin = (id, league, h, a, kick) => ({ ...mk(id, 'finished', league, kick), score: { home: String(h), away: String(a) } });
  const list = [
    fin('psg-roma', 'uefa.champions', 2, 2, at(20)),
    fin('sabah-barca', 'uefa.champions', 1, 4, at(17, 45)),
    fin('lille-bayern', 'uefa.champions', 2, 1, at(20)),
    fin('saudi', 'ksa.1', 5, 3, at(18)),
  ];
  assert.equal(pickFeatured(list, NOW).id, 'sabah-barca');
  const tie = [fin('early', 'eng.1', 1, 1, at(12)), fin('late', 'eng.1', 2, 0, at(17))];
  assert.equal(pickFeatured(tie, NOW).id, 'late');
});

test('scarfColor: known leagues get their colour, unknown get neutral', async () => {
  const { scarfColor, NEUTRAL_SCARF } = await import('./leagueColors.js');
  assert.equal(scarfColor('uefa.champions'), '#2346c4');
  assert.equal(scarfColor('nope'), NEUTRAL_SCARF);
  assert.equal(scarfColor(undefined), NEUTRAL_SCARF);
});

const team = (id, name) => ({ id: String(id), name });
const mkT = (id, status, leagueSlug, kickoff, home, away, extra = {}) => ({
  id, status, leagueSlug, kickoff, homeTeam: home, awayTeam: away, homeTeamId: home.id, awayTeamId: away.id, ...extra,
});
const BARCA = team(83, 'Barcelona');
const CITY = team(382, 'Manchester City');
const VIKING = team(510, 'Viking FK');
const FEYENOORD = team(142, 'Feyenoord Rotterdam');

test('pickFeatured: big upcoming match beats an earlier small one in the same competition', () => {
  const list = [
    mkT('small', 'upcoming', 'uefa.champions', at(17, 45), VIKING, FEYENOORD),
    mkT('big', 'upcoming', 'uefa.champions', at(20), BARCA, CITY),
  ];
  assert.equal(pickFeatured(list, NOW).id, 'big');
});

test('pickFeatured: a followed team lifts its match, even outside covered leagues', () => {
  const list = [
    mkT('big', 'upcoming', 'uefa.champions', at(20), BARCA, CITY),
    mkT('mine', 'upcoming', 'nor.1', at(18), VIKING, team(999, 'Brann')),
  ];
  assert.equal(pickFeatured(list, NOW, { followedIds: ['510'] }).id, 'mine');
});

test('pickFeatured: live match beats an equal upcoming one', () => {
  const list = [
    mkT('up', 'upcoming', 'eng.1', at(15), team(1, 'A'), team(2, 'B')),
    mkT('live', 'live', 'eng.1', at(13), team(3, 'C'), team(4, 'D')),
  ];
  assert.equal(pickFeatured(list, NOW).id, 'live');
});

test('teamTier: by id, by name fallback, untiered', () => {
  assert.equal(teamTier(BARCA), 1);
  assert.equal(teamTier({ id: 'x', name: 'Atletico Madrid' }), 2);
  assert.equal(teamTier(VIKING), 0);
  assert.equal(teamTier(null), 0);
});

test('matchImportance: live and tight-finish bonuses', () => {
  const base = mkT('m', 'upcoming', 'eng.1', at(15), team(1, 'A'), team(2, 'B'));
  assert.equal(matchImportance(base), 25);
  assert.equal(matchImportance({ ...base, status: 'live', statusDetail: "30'", score: { home: '0', away: '3' } }), 55);
  assert.equal(matchImportance({ ...base, status: 'live', statusDetail: "81'", score: { home: '1', away: '1' } }), 65);
});

test('groupByLeague: league with the biggest match comes first', () => {
  const list = [
    mkT('e', 'upcoming', 'eng.1', at(15), team(1, 'A'), team(2, 'B')),
    mkT('u', 'upcoming', 'uefa.champions', at(20), BARCA, CITY),
    mkT('s', 'upcoming', 'ksa.1', at(16), team(5, 'E'), team(6, 'F')),
  ];
  assert.deepEqual(groupByLeague(list).map((g) => g.id), ['uefa.champions', 'eng.1', 'ksa.1']);
  assert.deepEqual(groupByLeague(list, { followedIds: ['5'] }).map((g) => g.id), ['ksa.1', 'uefa.champions', 'eng.1']);
});

test('stageBonus: knockout rounds from ESPN season slugs; league phase and leagues get 0', () => {
  assert.equal(stageBonus({ stage: 'league-phase' }), 0);
  assert.equal(stageBonus({ stage: '2026-27-english-premier-league' }), 0);
  assert.equal(stageBonus({ stage: 'knockout-round-playoffs' }), 10);
  assert.equal(stageBonus({ stage: 'round-of-16' }), 15);
  assert.equal(stageBonus({ stage: 'quarterfinals', leg: 2 }), 27);
  assert.equal(stageBonus({ stage: 'semifinals' }), 30);
  assert.equal(stageBonus({ stage: 'final' }), 40);
  assert.equal(stageBonus({}), 0);
});

const table = (ids) => ({ groups: [{ entries: ids.map((id, i) => ({ id: String(id), rank: i + 1, team: { id: String(id) } })) }] });

test('buildRankIndex: single tables only', () => {
  const idx = buildRankIndex({ 'eng.1': table([1, 2, 3]), 'xyz.1': { groups: [table([1]).groups[0], table([2]).groups[0]] } });
  assert.equal(idx.get('eng.1').get('3'), 3);
  assert.equal(idx.has('xyz.1'), false);
});

test('tableBonus: top-4 and top-6 clashes; none in knockouts or without ranks', () => {
  const ranks = buildRankIndex({ 'eng.1': table([1, 2, 3, 4, 5, 6, 7]) });
  const g = (h, a, extra = {}) => mkT('m', 'upcoming', 'eng.1', at(15), team(h, 'H'), team(a, 'A'), extra);
  assert.equal(tableBonus(g(1, 4), { ranks }), 15);
  assert.equal(tableBonus(g(2, 6), { ranks }), 8);
  assert.equal(tableBonus(g(1, 7), { ranks }), 0);
  assert.equal(tableBonus(g(1, 2, { stage: 'final' }), { ranks }), 0);
  assert.equal(tableBonus(g(1, 2), {}), 0);
});

test('pickFeatured: a knockout tie and a top-of-table clash lift untiered teams', () => {
  const ranks = buildRankIndex({ 'eng.1': table([11, 12, 13, 14]) });
  const list = [
    mkT('plain', 'upcoming', 'eng.1', at(15), team(13, 'C'), team(99, 'Z')),
    mkT('clash', 'upcoming', 'eng.1', at(17), team(11, 'A'), team(12, 'B')),
  ];
  assert.equal(pickFeatured(list, NOW, { ranks }).id, 'clash');
  const ko = [
    mkT('big-league', 'upcoming', 'uefa.champions', at(15), BARCA, team(1, 'X'), { stage: 'league-phase' }),
    mkT('semi', 'upcoming', 'uefa.champions', at(17), team(2, 'Y'), team(3, 'Z'), { stage: 'semifinals' }),
  ];
  assert.equal(pickFeatured(ko, NOW).id, 'semi');
});

test('darkCrest: ESPN soccer crests move to the dark-background folder; others untouched', async () => {
  const { darkCrest, lightCrest } = await import('./crest.js');
  const url = 'https://a.espncdn.com/i/teamlogos/soccer/500/111.png';
  assert.equal(darkCrest(url), 'https://a.espncdn.com/i/teamlogos/soccer/500-dark/111.png');
  assert.equal(darkCrest(darkCrest(url)), darkCrest(url));
  assert.equal(lightCrest(darkCrest(url)), url);
  assert.equal(darkCrest('https://example.com/500/1.png'), 'https://example.com/500/1.png');
  assert.equal(darkCrest(null), null);
  assert.equal(darkCrest(''), '');
});

test('isBigMatch and importanceReason', async () => {
  const { isBigMatch, importanceReason } = await import('./importance.js');
  const big = mkT('b', 'upcoming', 'uefa.champions', at(20), BARCA, CITY);
  const small = mkT('s', 'upcoming', 'uefa.champions', at(18), VIKING, FEYENOORD);
  assert.equal(isBigMatch(big), true);
  assert.equal(isBigMatch(small), false);
  assert.equal(isBigMatch(small, { followedIds: ['510'] }), false, 'following does not make a match BIG');
  assert.equal(importanceReason(big), 'Heavyweight clash');
  assert.equal(importanceReason(small), null);
  assert.equal(importanceReason(small, { followedIds: ['510'] }), 'Your team');
  assert.equal(importanceReason({ ...small, stage: 'quarterfinals', leg: 2 }), 'Quarter-final · 2nd leg');
  assert.equal(importanceReason({ ...small, stage: 'final' }), 'Final');
  const ranks = buildRankIndex({ 'eng.1': table([1, 2, 3, 4]) });
  assert.equal(importanceReason(mkT('t', 'upcoming', 'eng.1', at(15), team(1, 'A'), team(4, 'D')), { ranks }), 'Top-4 clash');
});

test('topMatches: biggest first, excludes the featured match and small games, keeps followed ones', async () => {
  const { topMatches } = await import('./matchFormat.js');
  const list = [
    mkT('feat', 'upcoming', 'uefa.champions', at(20), BARCA, CITY),
    mkT('villa-psg', 'upcoming', 'uefa.champions', at(20), team(362, 'Aston Villa'), team(160, 'Paris Saint-Germain')),
    mkT('bayern', 'upcoming', 'uefa.champions', at(20), team(132, 'Bayern Munich'), team(494, 'Slavia Prague')),
    mkT('small', 'upcoming', 'uefa.champions', at(18), VIKING, FEYENOORD),
  ];
  const ids = (r) => r.map((m) => m.id);
  assert.deepEqual(ids(topMatches(list, {}, { exclude: list[0] })), ['villa-psg', 'bayern']);
  assert.deepEqual(ids(topMatches(list, { followedIds: ['510'] }, { exclude: list[0] })), ['small', 'villa-psg', 'bayern']);
  assert.deepEqual(ids(topMatches(list, {}, { limit: 1 })), ['feat']);
});

test('derbies: bonus, label, either order, and they can earn the BIG tag', async () => {
  const { derbyOf, derbyBonus, isBigMatch, importanceReason } = await import('./importance.js');
  const SPURS = team(367, 'Tottenham Hotspur');
  const ARSENAL = team(359, 'Arsenal');
  const nld = mkT('nld', 'finished', 'eng.1', at(12), SPURS, ARSENAL);
  assert.deepEqual(derbyOf(nld), { name: 'North London derby', kind: 'classic' });
  assert.equal(derbyBonus(mkT('r', 'upcoming', 'eng.1', at(15), ARSENAL, SPURS)), 20);
  assert.equal(derbyBonus(mkT('t', 'upcoming', 'eng.1', at(15), team(361, 'Newcastle'), team(366, 'Sunderland'))), 12);
  assert.equal(derbyBonus(mkT('x', 'upcoming', 'eng.1', at(15), SPURS, team(368, 'Everton'))), 0);
  assert.equal(isBigMatch(nld), true, '25 + 20 + 10 + 20 = 75');
  assert.equal(importanceReason(nld), 'North London derby');
  assert.equal(importanceReason({ ...nld, stage: 'final' }), 'Final', 'stage beats derby name');
});

test('masonryColumns: ranks 1..n make the top row; later groups fill the shortest column', async () => {
  const { masonryColumns, groupSize } = await import('./masonry.js');
  const g = (id, n) => ({ id, matches: Array(n).fill(0) });
  const groups = [g('epl', 3), g('bund', 2), g('liga', 4), g('mls', 3), g('seriea', 4)];
  const cols = masonryColumns(groups, 3, (x) => groupSize(x));
  assert.deepEqual(cols.map((c) => c.map((x) => x.id)), [['epl', 'seriea'], ['bund', 'mls'], ['liga']]);
  assert.deepEqual(masonryColumns(groups, 1).map((c) => c.length), [5]);
  assert.equal(groupSize(g('x', 4), true), 1.3);
});

test('stage bonus scales with the competition: MLS conference semis < UCL semis', async () => {
  const { baseImportance } = await import('./importance.js');
  const m = (leagueSlug, stage) => mkT('m', 'upcoming', leagueSlug, at(15), team(1, 'A'), team(2, 'B'), { stage });
  assert.equal(baseImportance(m('uefa.champions', 'semifinals')), 60);
  assert.equal(baseImportance(m('usa.1', 'western-conference-playoffs---semifinals')), 18);
  assert.ok(baseImportance(m('usa.1', 'final')) < baseImportance(m('esp.1', '2026-27-laliga')) + 5);
});

test('appUpdate: reload only right after resuming, never on the tactics board; checks are throttled', async () => {
  const { shouldReloadNow, shouldCheck, RESUME_WINDOW_MS, CHECK_EVERY_MS } = await import('./appUpdate.js');
  assert.equal(shouldReloadNow({ msSinceResume: 2000, pathname: '/' }), true);
  assert.equal(shouldReloadNow({ msSinceResume: RESUME_WINDOW_MS + 1, pathname: '/' }), false, 'mid-use: wait');
  assert.equal(shouldReloadNow({ msSinceResume: 500, pathname: '/tactics' }), false);
  assert.equal(shouldReloadNow({ msSinceResume: 500, pathname: '/tactics/board' }), false);
  assert.equal(shouldReloadNow({ msSinceResume: 500, pathname: '/tactics-guide' }), true);
  assert.equal(shouldCheck({ now: 1000, lastCheck: 0 }), true);
  assert.equal(shouldCheck({ now: 1000 + CHECK_EVERY_MS - 1, lastCheck: 1000 }), false);
  assert.equal(shouldCheck({ now: 1000 + CHECK_EVERY_MS, lastCheck: 1000 }), true);
});

test('carriedOver: yesterday’s live and just-finished matches carry into today after midnight', () => {
  const list = [
    mk('live', 'live', 'esp.1', at(13)),
    mk('justDone', 'finished', 'uefa.champions', at(12)),
    mk('longDone', 'finished', 'uefa.champions', at(8)),
    mk('postponed', 'postponed', 'eng.1', at(13)),
  ];
  assert.deepEqual(carriedOver(list, NOW).map((m) => m.id), ['live', 'justDone']);
  assert.deepEqual(carriedOver(undefined, NOW), []);
});

test('mergeMatches: keeps the first copy of each id, in order', () => {
  const a = [mk('1', 'live', 'esp.1', at(13)), mk('2', 'upcoming', 'esp.1', at(15))];
  const b = [{ ...mk('2', 'live', 'esp.1', at(15)) }, mk('3', 'finished', 'esp.1', at(9))];
  const out = mergeMatches(a, b, null);
  assert.deepEqual(out.map((m) => m.id), ['1', '2', '3']);
  assert.equal(out[1].status, 'upcoming');
});

test('withFreshDayCopies: the day scoreboard’s copy wins, order and ids kept', () => {
  const season = [mk('a', 'upcoming', 'esp.1', at(20)), mk('b', 'finished', 'esp.1', at(9)), mk('c', 'upcoming', 'esp.1', at(22))];
  const day = [{ ...mk('a', 'live', 'esp.1', at(20)), statusDetail: "61'" }, mk('zzz', 'live', 'eng.1', at(20))];
  const out = withFreshDayCopies(season, day);
  assert.deepEqual(out.map((m) => [m.id, m.status]), [['a', 'live'], ['b', 'finished'], ['c', 'upcoming']]);
  assert.equal(withFreshDayCopies(season, []), season);
  assert.equal(withFreshDayCopies(season, [mk('zzz', 'live', 'eng.1', at(20))]), season);
});

test('leagueTableMoving: a live or just-finished match this season keeps the table refreshing', () => {
  const g = (id, status, slug, kick, seasonYear = 2026) => ({ ...mk(id, status, slug, kick), seasonYear });
  assert.equal(leagueTableMoving([g('a', 'live', 'esp.1', at(13))], 'esp.1', '2026', NOW), true);
  assert.equal(leagueTableMoving([g('a', 'finished', 'esp.1', at(12))], 'esp.1', '2026', NOW), true);
  assert.equal(leagueTableMoving([g('a', 'finished', 'esp.1', at(9))], 'esp.1', '2026', NOW), false);
  assert.equal(leagueTableMoving([g('a', 'upcoming', 'esp.1', at(15))], 'esp.1', '2026', NOW), false);
  assert.equal(leagueTableMoving([g('a', 'live', 'eng.1', at(13))], 'esp.1', '2026', NOW), false);
  assert.equal(leagueTableMoving([g('a', 'live', 'esp.1', at(13))], 'esp.1', '2024', NOW), false);
  assert.equal(leagueTableMoving(undefined, 'esp.1', '2026', NOW), false);
});
