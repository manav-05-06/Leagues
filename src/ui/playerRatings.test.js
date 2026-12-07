import { test } from 'node:test';
import assert from 'node:assert/strict';
import { minuteNumber, positionGroup, ratePlayer, playerRatings, substitutions, byRating, ratingBand } from './playerRatings.js';

const stat = (o) => Object.entries(o).map(([name, value]) => ({ name, value }));
const athlete = (id, name) => ({ id, displayName: name, shortName: name });

// Summary `rosters` shape: home won 1-0, one sub each side, one away red card.
const rosters = [
  {
    homeAway: 'home',
    roster: [
      { starter: true, jersey: '1', formationPlace: '1', position: { abbreviation: 'G' }, athlete: athlete('1', 'Keeper H'),
        stats: stat({ saves: 1, goalsConceded: 0 }) },
      { starter: true, jersey: '9', formationPlace: '9', position: { abbreviation: 'F' }, athlete: athlete('9', 'Striker H'),
        subbedOut: true, stats: stat({ totalGoals: 1, shotsOnTarget: 2, totalShots: 3 }) },
      { starter: true, jersey: '4', formationPlace: '4', position: { abbreviation: 'CD-L' }, athlete: athlete('4', 'Back H'),
        stats: stat({ goalsConceded: 0, yellowCards: 1 }) },
      { starter: false, subbedIn: true, jersey: '19', formationPlace: '0', position: { abbreviation: 'SUB' }, athlete: athlete('19', 'Sub H'),
        subbedInFor: { athlete: { id: '9', displayName: 'Striker H' } },
        plays: [{ substitution: true, clock: { displayValue: "85'" } }], stats: stat({}) },
      { starter: false, subbedIn: false, jersey: '30', position: { abbreviation: 'SUB' }, athlete: athlete('30', 'Unused H'), stats: stat({}) },
    ],
  },
  {
    homeAway: 'away',
    roster: [
      { starter: true, jersey: '5', formationPlace: '5', position: { abbreviation: 'CD-R' }, athlete: athlete('5', 'Back A'),
        stats: stat({ goalsConceded: 1, redCards: 1 }), plays: [{ redCard: true, clock: { displayValue: "45'+2'" } }] },
      { starter: true, jersey: '8', formationPlace: '8', position: { abbreviation: 'CM' }, athlete: athlete('8', 'Mid A'),
        stats: stat({ goalsConceded: 1 }) },
      { starter: false, subbedIn: true, jersey: '14', position: { abbreviation: 'SUB' }, athlete: athlete('14', 'Sub A'),
        subbedInFor: { athlete: { id: '8', displayName: 'Mid A' } },
        plays: [{ substitution: true, clock: { displayValue: "60'" } }], stats: stat({}) },
    ],
  },
];

test('minuteNumber adds stoppage time', () => {
  assert.equal(minuteNumber("45'+2'"), 47);
  assert.equal(minuteNumber("67'"), 67);
  assert.equal(minuteNumber(''), null);
});

test('positionGroup', () => {
  assert.equal(positionGroup('G'), 'G');
  assert.equal(positionGroup('CD-L'), 'D');
  assert.equal(positionGroup('RB'), 'D');
  assert.equal(positionGroup('DM'), 'M');
  assert.equal(positionGroup('AM-R'), 'M');
  assert.equal(positionGroup('F'), 'F');
  assert.equal(positionGroup('CF-L'), 'F');
  assert.equal(positionGroup('SUB'), null);
});

test('ratePlayer: a quiet 90 minutes in a draw is the base', () => {
  const zero = { goals: 0, assists: 0, shots: 0, onTarget: 0, saves: 0, conceded: 1, foulsCommitted: 0, foulsWon: 0, offsides: 0, yellow: 0, red: 0, ownGoals: 0 };
  assert.equal(ratePlayer(zero, { group: 'M', minutes: 90, result: 'draw' }), 6.4);
  assert.ok(ratePlayer({ ...zero, goals: 2, onTarget: 2 }, { group: 'F', minutes: 90, result: 'win' }) > 8.5);
  assert.equal(ratePlayer({ ...zero, red: 3, ownGoals: 3 }, { group: 'D', minutes: 90, result: 'loss' }), 3);
});

test('playerRatings: who played, minutes, order and best', () => {
  const r = playerRatings(rosters, { endMinute: 90, score: { home: 1, away: 0 } });
  assert.deepEqual(r.home.map((p) => p.name), ['Keeper H', 'Back H', 'Striker H', 'Sub H']);
  const striker = r.home.find((p) => p.id === '9');
  assert.equal(striker.minutes, 85);
  assert.equal(striker.offAt, "85'");
  assert.equal(striker.offFor, 'Sub H');
  const sub = r.home.find((p) => p.id === '19');
  assert.equal(sub.onAt, "85'");
  assert.equal(sub.group, 'F', 'sub takes the group of the player replaced');
  assert.equal(sub.rating, null, 'under 10 minutes with nothing done is not rated');
  const sent = r.away.find((p) => p.id === '5');
  assert.equal(sent.minutes, 47, 'red card ends the minutes');
  assert.ok(sent.rating < 5);
  assert.equal(r.best.name, 'Striker H');
  assert.deepEqual(byRating(r.home).map((p) => p.id)[0], '9');
});

test('playerRatings tolerates missing data', () => {
  assert.deepEqual(playerRatings(undefined), { home: [], away: [], best: null });
  assert.deepEqual(playerRatings([{ homeAway: 'home' }]).home, []);
});

test('substitutions from rosters, in time order', () => {
  const s = substitutions(rosters);
  assert.deepEqual(s.map((x) => [x.minute, x.side, x.on.name, x.off.name]), [
    ["60'", 'away', 'Sub A', 'Mid A'],
    ["85'", 'home', 'Sub H', 'Striker H'],
  ]);
});

test('substitutions fall back to keyEvents', () => {
  const ev = [{ id: '7', type: { type: 'substitution' }, clock: { displayValue: "45'" }, team: { id: '359' },
    participants: [{ athlete: { id: '1', displayName: 'On' } }, { athlete: { id: '2', displayName: 'Off' } }] }];
  const s = substitutions([], ev, '359', '382');
  assert.deepEqual(s.map((x) => [x.minute, x.side, x.on.name, x.off.name]), [["45'", 'home', 'On', 'Off']]);
});

test('ratingBand', () => {
  assert.equal(ratingBand(8.4), 'great');
  assert.equal(ratingBand(7.1), 'good');
  assert.equal(ratingBand(6.0), 'ok');
  assert.equal(ratingBand(5.2), 'poor');
  assert.equal(ratingBand(null), 'none');
});
