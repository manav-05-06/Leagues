import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLiveFeed, playKind, phaseOf, momentum, scoreAt, liveStats, minuteOf } from './liveFeed.js';

const competitors = [
  { homeAway: 'home', score: '1', team: { id: '364', displayName: 'Liverpool', abbreviation: 'LIV', color: 'd11317' } },
  { homeAway: 'away', score: '1', team: { id: '366', displayName: 'Sunderland', abbreviation: 'SUN', color: 'EB172B' } },
];

const row = (sequence, minute, play, text = play?.text || '') => ({
  sequence,
  time: { value: (minute - 1) * 60, displayValue: `${minute}'` },
  text,
  play: play && { clock: { value: (minute - 1) * 60, displayValue: `${minute}'` }, period: { number: 1 }, ...play },
});

const summary = (commentary, state = 'in') => ({
  header: { competitions: [{ competitors, status: { type: { state, shortDetail: "34'" } } }] },
  commentary,
});

test('playKind sorts ESPN play types', () => {
  assert.equal(playKind('goal'), 'goal');
  assert.equal(playKind('own-goal'), 'goal');
  assert.equal(playKind('goal-kick'), 'info');
  assert.equal(playKind('goal---free-kick'), 'goal');
  assert.equal(playKind('penalty---scored'), 'goal');
  assert.equal(playKind('shot-hit-woodwork'), 'shot');
  assert.equal(playKind('shot-blocked'), 'shot');
  assert.equal(playKind('penalty---saved'), 'shot');
  assert.equal(playKind('corner-awarded'), 'corner');
  assert.equal(playKind('handball'), 'foul');
  assert.equal(playKind('red-card'), 'red');
  assert.equal(playKind('yellow-card'), 'yellow');
  assert.equal(playKind('start-2nd-half'), 'kickoff');
  assert.equal(playKind('start-delay'), 'info');
  assert.equal(playKind('halftime'), 'break');
});

test('home positions stay as they are, away positions turn 180 degrees', () => {
  const feed = buildLiveFeed(summary([
    row(1, 9, { id: 'g1', type: { type: 'goal' }, team: { displayName: 'Liverpool' }, fieldPositionX: 92.5, fieldPositionY: 36.4, fieldPosition2X: 100, fieldPosition2Y: 53.7 }),
    row(2, 33, { id: 'g2', type: { type: 'goal' }, team: { displayName: 'Sunderland' }, fieldPositionX: 91.4, fieldPositionY: 66.2, fieldPosition2X: 100, fieldPosition2Y: 54.2 }),
  ]));
  const [h, a] = feed.events;
  assert.deepEqual(h.pos, { x: 92.5, y: 36.4 });
  assert.deepEqual(h.end, { x: 100, y: 53.7 });
  assert.equal(a.side, 'away');
  assert.ok(Math.abs(a.pos.x - 8.6) < 1e-9 && Math.abs(a.pos.y - 33.8) < 1e-9);
  assert.deepEqual(a.end, { x: 0, y: 45.8 });
  assert.equal(feed.hasPositions, true);
  assert.deepEqual(scoreAt(feed.events, 0), { home: 1, away: 0 });
  assert.deepEqual(scoreAt(feed.events, 1), { home: 1, away: 1 });
});

test('a foul listed twice becomes one free kick for the other team', () => {
  const foul = { id: 'f1', type: { type: 'foul' }, team: { displayName: 'Sunderland' }, fieldPositionX: 20, fieldPositionY: 50 };
  const feed = buildLiveFeed(summary([
    row(1, 6, foul, 'Foul by Chris Rigg (Sunderland).'),
    row(2, 6, foul, 'Rio Ngumoha (Liverpool) wins a free kick.'),
  ]));
  assert.equal(feed.events.length, 1);
  const e = feed.events[0];
  assert.equal(e.texts.length, 2);
  assert.equal(e.possession, 'home');
  // Sunderland's own x=20 is deep in Liverpool's half: a dangerous free kick.
  assert.deepEqual(e.pos, { x: 80, y: 50 });
  assert.deepEqual(phaseOf(e), { label: 'Dangerous free kick', side: 'home', tone: 'attack' });
});

test('events without a team or position still come through', () => {
  const feed = buildLiveFeed(summary([
    row(0, 1, null, 'Lineups are announced.'),
    row(1, 1, { id: 'k', type: { type: 'kickoff', text: 'Kickoff' } }),
    row(2, 21, { id: 'y', type: { type: 'yellow-card' }, team: { displayName: 'Liverpool' } }),
  ]));
  assert.deepEqual(feed.events.map((e) => e.kind), ['info', 'kickoff', 'yellow']);
  assert.equal(feed.events[2].pos, null);
  assert.equal(feed.hasPositions, false);
  assert.equal(phaseOf(feed.events[2]).label, 'Yellow card');
});

test('rows without a play: half and match ends become breaks', () => {
  const feed = buildLiveFeed(summary([
    row(1, 46, { id: 'x', type: { type: 'foul' }, team: { displayName: 'Liverpool' } }),
    { sequence: 2, time: { value: 2760, displayValue: "45'+1'" }, text: 'First Half ends, Liverpool 1, Sunderland 1.' },
    { sequence: 3, time: { value: 0, displayValue: '' }, text: 'Match ends, Liverpool 2, Sunderland 1.' },
  ]));
  assert.deepEqual(feed.events.slice(1).map((e) => [e.kind, e.typeText]), [['break', 'Half-time'], ['break', 'Full time']]);
  assert.equal(feed.events[2].minute, 47);
  assert.equal(phaseOf(feed.events[2]).label, 'Full time');
});

test('team is matched by id when the name differs', () => {
  const feed = buildLiveFeed(summary([
    row(1, 3, { id: 'c', type: { type: 'corner-awarded' }, team: { id: '366', displayName: 'Sunderland AFC' }, fieldPositionX: 100, fieldPositionY: 0 }),
  ]));
  assert.equal(feed.events[0].side, 'away');
  assert.deepEqual(feed.events[0].pos, { x: 0, y: 100 });
});

test('momentum buckets weight goals over shots over corners', () => {
  const t = (id, minute, type, team) => row(id, minute, { id: `p${id}`, type: { type }, team: { displayName: team }, fieldPositionX: 90, fieldPositionY: 50 });
  const feed = buildLiveFeed(summary([
    t(1, 2, 'goal', 'Liverpool'),
    t(2, 4, 'corner-awarded', 'Liverpool'),
    t(3, 7, 'shot-off-target', 'Sunderland'),
  ]));
  const m = momentum(feed.events);
  assert.equal(m.length, 18);
  assert.deepEqual(m[0], { start: 0, home: 7.5, away: 0 });
  assert.deepEqual(m[1], { start: 5, home: 0, away: 2 });
  assert.deepEqual(momentum(feed.events, 0)[0], { start: 0, home: 6, away: 0 });
});

test('minuteOf counts stoppage time', () => {
  assert.equal(minuteOf({ value: 5640 }), 95);
  assert.equal(minuteOf({ displayValue: "90'+5'" }), 95);
  assert.equal(minuteOf({}), 0);
});

test('liveStats reads the boxscore home first and skips missing stats', () => {
  const stats = liveStats({
    boxscore: {
      teams: [
        { homeAway: 'away', statistics: [{ name: 'possessionPct', displayValue: '30.7' }, { name: 'totalShots', displayValue: '10' }] },
        { homeAway: 'home', statistics: [{ name: 'possessionPct', displayValue: '69.3' }, { name: 'totalShots', displayValue: '27' }] },
      ],
    },
  });
  assert.deepEqual(stats.map((s) => [s.label, s.home, s.away]), [['Possession', 69.3, 30.7], ['Shots', 27, 10]]);
  assert.deepEqual(liveStats({}), []);
});
