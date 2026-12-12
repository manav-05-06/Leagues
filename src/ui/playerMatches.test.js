import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEventLog, playerMatch, matchHighlights, recentTotals, parseSpells, careerPath } from './playerMatches.js';

const item = (slug, id, teamId, played = true) => ({ event: { $ref: `http://core/v2/sports/soccer/leagues/${slug}/events/${id}?lang=en` }, teamId, played });

test('parseEventLog: newest first, repeats and matches not played left out', () => {
  const json = { events: { items: [item('uefa.nations', '1', '464'), item('uefa.nations', '1', '464'), item('eng.1', '2', '382', false), item('eng.1', '3', '382')] } };
  assert.deepEqual(parseEventLog(json).map((r) => [r.slug, r.eventId, r.teamId]), [['eng.1', '3', '382'], ['uefa.nations', '1', '464']]);
  assert.equal(parseEventLog(json, 1).length, 1);
  assert.deepEqual(parseEventLog(null), []);
});

const event = (state = 'post') => ({
  id: '9', date: '2026-11-17T19:45Z',
  competitions: [{ status: { type: { state, completed: state === 'post' } }, competitors: [
    { id: '479', homeAway: 'home', score: '2', winner: false, team: { id: '479', displayName: 'Denmark' } },
    { id: '464', homeAway: 'away', score: '3', winner: true, team: { id: '464', displayName: 'Norway' } }] }],
});
const stats = (o) => ({ splits: { categories: [{ stats: Object.entries(o).map(([name, value]) => ({ name, value })) }] } });

test('playerMatch: from the player\'s side, with his numbers; only finished matches', () => {
  const ref = { slug: 'uefa.nations', eventId: '9', teamId: '464' };
  const m = playerMatch(ref, event(), stats({ appearances: 1, minutes: 90, totalGoals: 2, goalAssists: 1, totalShots: 5 }));
  assert.deepEqual([m.opponent.name, m.home, m.gf, m.ga, m.outcome, m.competition], ['Denmark', false, 3, 2, 'W', 'Nations League']);
  assert.deepEqual([m.numbers.minutes, m.numbers.goals], [90, 2]);
  assert.equal(playerMatch(ref, event('in'), null), null);
  assert.equal(playerMatch(ref, event(), null).numbers, null);
  assert.equal(playerMatch(ref, event(), stats({ minutes: 0 })).numbers.minutes, null, '0 minutes is no record');
});

test('matchHighlights and recentTotals', () => {
  assert.deepEqual(matchHighlights({ goals: 2, assists: 1, shots: 5, yellow: 1, red: 0 }).map((x) => x.label), ['2 goals', '1 assist', '5 shots', 'Yellow card']);
  assert.deepEqual(matchHighlights({ conceded: 0, saves: 3, minutes: 90 }, true).map((x) => x.label), ['Clean sheet', '3 saves']);
  assert.deepEqual(matchHighlights({ conceded: 0, saves: 0, minutes: 10 }, true).map((x) => x.label), ['0 saves'], 'ten minutes is no clean sheet');
  assert.deepEqual(recentTotals([{ numbers: { goals: 2, assists: null } }, { numbers: null }]), { played: 2, goals: 2, assists: 0 });
});

test('careerPath: runs that touch are one spell, a return is two', () => {
  assert.deepEqual(parseSpells('2014-2015, 2015-2015, 2016-2018, 2021-CURRENT'), [{ from: 2014, to: 2018 }, { from: 2021, to: null }]);
  const p = careerPath({ teamHistory: [
    { id: '464', displayName: 'Norway', slug: 'nor', seasons: '2018-2026' },
    { id: '2715', displayName: 'Molde', slug: 'team.molde', seasons: '2016-2018' },
    { id: '382', displayName: 'Manchester City', slug: 'eng.man_city', seasons: '2022-CURRENT' },
    { id: '19966', displayName: 'Norway U20', slug: 'nor.u20', seasons: '2019-2019' }] });
  assert.deepEqual(p.clubs.map((t) => [t.name, t.years]), [['Manchester City', '2022–now'], ['Molde', '2016–2018']]);
  assert.deepEqual(p.national.map((t) => [t.name, t.years]), [['Norway', '2018–2026'], ['Norway U20', '2019']]);
});
