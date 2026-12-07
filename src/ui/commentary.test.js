import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commentaryPlays, ratingEvents, recentChange, momentum } from './commentary.js';
import { playerRatings } from './playerRatings.js';

const row = (seq, id, type, clock, team, names, period = 1) => ({
  sequence: seq,
  play: { id, type: { type }, clock: { displayValue: clock }, period: { number: period }, team: { displayName: team },
    participants: names.map((n) => ({ athlete: { displayName: n } })) },
});

const commentary = [
  row(1, 'a', 'foul', "3'", 'Arsenal', ['Jurriën Timber', 'Jérémy Doku']),
  row(2, 'a', 'foul', "3'", 'Arsenal', ['Jurriën Timber', 'Jérémy Doku']), // ESPN repeats fouls
  row(3, 'b', 'shot-on-target', "15'", 'Arsenal', ['Jurrien Timber']),
  row(4, 'c', 'goal---header', "45'+2'", 'Manchester City', ['Erling Haaland', 'Jérémy Doku']),
  row(5, 'd', 'corner-awarded', "50'", 'Arsenal', ['Jurriën Timber'], 2),
  row(6, 'e', 'shot-blocked', "90'+3'", 'Manchester City', ['Erling Haaland'], 2),
  { sequence: 7, text: 'Match ends.' },
];

const stat = (o) => Object.entries(o).map(([name, value]) => ({ name, value }));
const person = (id, name, pos, extra = {}) => ({ starter: true, formationPlace: '1', position: { abbreviation: pos },
  athlete: { id, displayName: name }, stats: stat({}), ...extra });
const rosters = [
  { homeAway: 'home', roster: [person('1', 'David Raya', 'G'), person('2', 'Jurriën Timber', 'RB')] },
  { homeAway: 'away', roster: [person('31', 'Gianluigi Donnarumma', 'G'), person('9', 'Erling Haaland', 'F'), person('7', 'Jérémy Doku', 'AM-L')] },
];

test('commentaryPlays: one per play, stoppage time on one timeline', () => {
  const p = commentaryPlays(commentary);
  assert.deepEqual(p.map((x) => [x.kind, x.label, x.minute, x.chartMinute]), [
    ['foul', "3'", 3, 3],
    ['onTarget', "15'", 15, 15],
    ['goal', "45+2'", 44.9, 44.9],
    ['corner', "50'", 50, 50],
    ['offTarget', "90+3'", 93, 89.9],
  ]);
});

test('ratingEvents: by name (accents ignored), with saves and goals conceded', () => {
  const r = playerRatings(rosters, { endMinute: 90, score: { home: 0, away: 1 } });
  const ev = ratingEvents(commentaryPlays(commentary), r);
  const keys = (id) => (ev.get(id) || []).map((e) => `${e.key}@${e.label}`);
  assert.deepEqual(keys('2'), ["foul@3'", "onTarget@15'", "conceded@45+2'"]);
  assert.deepEqual(keys('1'), ["conceded@45+2'"], 'home keeper concedes the away goal');
  assert.deepEqual(keys('31'), ["save@15'"], 'away keeper saves the home shot');
  assert.deepEqual(keys('9'), ["goal@45+2'", "offTarget@90+3'"]);
  assert.deepEqual(keys('7'), ["fouled@3'", "assist@45+2'"]);
  assert.equal(recentChange(ev.get('9'), 40), 1.3);
  assert.equal(recentChange(ev.get('9'), 91), 0.1);
  assert.equal(recentChange(undefined, 0), 0);
});

test('momentum: 5-minute blocks, shots weighted, goals marked', () => {
  const m = momentum(commentaryPlays(commentary), 'Arsenal', 'Manchester City');
  assert.equal(m.length, 18);
  assert.deepEqual([m[3].home, m[3].homeShots], [2, 1]);
  assert.deepEqual([m[8].away, m[8].awayGoals], [2, 1], 'first-half stoppage joins 40-45');
  assert.equal(m[10].home, 0.5, 'corner');
  assert.deepEqual([m[17].away, m[17].awayShots], [1, 1], 'second-half stoppage joins 85-90');
  assert.equal(m[0].home + m[0].away, 0, 'fouls are not pressure');
});
