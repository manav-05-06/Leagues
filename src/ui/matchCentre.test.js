import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatMinute, keyMoments, scorersBySide, redCards, matchStats, homeShare, topPerformer, sentenceCase } from './matchCentre.js';

test('formatMinute', () => {
  assert.equal(formatMinute("90'+5'"), "90+5'");
  assert.equal(formatMinute("45'+2'"), "45+2'");
  assert.equal(formatMinute("9'"), "9'");
  assert.equal(formatMinute('67'), "67'");
  assert.equal(formatMinute('Halftime'), 'HT');
  assert.equal(formatMinute(''), '');
});

// Summary keyEvents shape (participants + type.type)
const keyEvents = [
  { id: '1', type: { type: 'goal' }, clock: { value: 519, displayValue: "9'" }, team: { id: '364' },
    participants: [{ athlete: { id: '303748', displayName: 'Florian Wirtz' } }, { athlete: { id: '397545', displayName: 'Víctor Muñoz' } }] },
  { id: '2', type: { type: 'yellow-card' }, clock: { value: 1200, displayValue: "21'" }, team: { id: '364' },
    participants: [{ athlete: { id: '9', displayName: 'Trey Nyoni' } }] },
  { id: '3', type: { type: 'substitution' }, clock: { value: 3700, displayValue: "62'" }, team: { id: '366' } },
  { id: '4', type: { type: 'goal' }, clock: { value: 1980, displayValue: "33'" }, team: { id: '366' },
    participants: [{ athlete: { id: '7', displayName: 'Brian Brobbey' } }] },
  { id: '5', type: { type: 'goal' }, clock: { value: 5640, displayValue: "90'+5'" }, team: { id: '364' },
    participants: [{ athlete: { id: '303748', displayName: 'Florian Wirtz' } }] },
];

test('keyMoments reads summary keyEvents: goals and cards only, with names', () => {
  const m = keyMoments(keyEvents, '364', '366');
  assert.deepEqual(m.map((x) => [x.minute, x.side, x.kind, x.player.name]), [
    ["9'", 'home', 'goal', 'Florian Wirtz'],
    ["21'", 'home', 'yellow', 'Trey Nyoni'],
    ["33'", 'away', 'goal', 'Brian Brobbey'],
    ["90+5'", 'home', 'goal', 'Florian Wirtz'],
  ]);
  assert.equal(m[0].assist.name, 'Víctor Muñoz');
});

test('keyMoments reads scoreboard details: flags and shortName', () => {
  const details = [
    { clock: { value: 600, displayValue: "10'" }, team: { id: '1' }, scoringPlay: true, penaltyKick: true,
      participants: [{ athlete: { id: '5', displayName: 'Bukayo Saka', shortName: 'B. Saka' } }] },
    { clock: { value: 700, displayValue: "12'" }, team: { id: '2' }, redCard: true,
      athletesInvolved: [{ id: '6', displayName: 'Old Shape' }] },
    { clock: { value: 900, displayValue: "15'" }, team: { id: '2' }, scoringPlay: true, ownGoal: true,
      participants: [{ athlete: { id: '8', displayName: 'Own Goaler' } }] },
  ];
  const m = keyMoments(details, '1', '2');
  assert.deepEqual(m.map((x) => [x.kind, x.side, x.player.short]), [['pen', 'home', 'B. Saka'], ['red', 'away', 'Old Shape'], ['og', 'away', 'Own Goaler']]);
  assert.equal(m[2].assist, null);
  assert.deepEqual(redCards(m), { home: 0, away: 1 });
  assert.deepEqual(scorersBySide(m), { home: [{ name: 'B. Saka', minutes: ["10' pen"] }], away: [{ name: 'Own Goaler', minutes: ["15' og"] }] });
});

test('scorersBySide groups a player\'s goals', () => {
  const s = scorersBySide(keyMoments(keyEvents, '364', '366'));
  assert.deepEqual(s.home, [{ name: 'Florian Wirtz', minutes: ["9'", "90+5'"] }]);
  assert.deepEqual(s.away, [{ name: 'Brian Brobbey', minutes: ["33'"] }]);
});

test('keyMoments copes with missing data', () => {
  assert.deepEqual(keyMoments(null, '1', '2'), []);
  assert.deepEqual(keyMoments([{ type: { type: 'kickoff' } }], '1', '2'), []);
});

const stat = (name, displayValue) => ({ name, displayValue });
const boxscore = {
  teams: [
    { homeAway: 'away', statistics: [stat('possessionPct', '30.7'), stat('totalShots', '10'), stat('accuratePasses', '163'), stat('totalPasses', '254'), stat('passPct', '0.6')] },
    { homeAway: 'home', statistics: [stat('possessionPct', '69.3'), stat('totalShots', '27'), stat('accuratePasses', '473'), stat('totalPasses', '561'), stat('passPct', '0.8')] },
  ],
};

test('matchStats: key stats first, home first, percentages exact', () => {
  const { key, more } = matchStats(boxscore);
  assert.deepEqual(key.map((r) => [r.label, r.homeText, r.awayText]), [['Possession', '69%', '31%'], ['Shots', '27', '10']]);
  const pass = more.find((r) => r.name === 'passPct');
  assert.deepEqual([pass.label, pass.homeText, pass.awayText], ['Pass accuracy', '84%', '64%']);
  assert.equal(Math.round(homeShare(key[0])), 69);
  assert.equal(Math.round(homeShare(key[1])), 73);
  assert.deepEqual(matchStats({}), { key: [], more: [] });
});

test('homeShare is even when both are zero', () => {
  assert.equal(homeShare({ name: 'redCards', home: 0, away: 0 }), 50);
});

test('topPerformer: the winning side\'s scorer, latest goal breaks ties', () => {
  const moments = keyMoments(keyEvents.filter((e) => e.id !== '1'), '364', '366'); // Wirtz 90+5', Brobbey 33'
  const top = topPerformer({ moments, home: { id: '364', name: 'Liverpool' }, away: { id: '366', name: 'Sunderland' }, score: { home: 1, away: 1 } });
  assert.equal(top.name, 'Florian Wirtz');
  assert.equal(top.reason, "Goal 90+5'");
  const win = topPerformer({ moments, home: { id: '364', name: 'Liverpool' }, away: { id: '366', name: 'Sunderland' }, score: { home: 0, away: 1 } });
  assert.equal(win.name, 'Brian Brobbey');
  const two = topPerformer({ moments: keyMoments(keyEvents, '364', '366'), home: { id: '364', name: 'Liverpool' }, away: { id: '366' }, score: { home: 2, away: 1 } });
  assert.deepEqual([two.name, two.reason, two.rating], ['Florian Wirtz', '2 goals', '9.6']);
});

test('topPerformer falls back to ESPN leaders when nobody scored', () => {
  const leaders = [{ team: { id: '366', displayName: 'Sunderland' }, leaders: [{ name: 'saves', displayName: 'Saves', leaders: [{ displayValue: '3', athlete: { id: '1', displayName: 'Robin Roefs' } }] }] }];
  const top = topPerformer({ moments: [], leaders });
  assert.deepEqual([top.name, top.reason, top.team], ['Robin Roefs', '3 saves', 'Sunderland']);
  assert.equal(topPerformer({ moments: [], leaders: [] }), null);
});

test('sentenceCase', () => {
  assert.equal(sentenceCase('Total Shots'), 'Total shots');
  assert.equal(sentenceCase(''), '');
});

test('leaderValue shortens season leader text', async () => {
  const { leaderValue } = await import('./matchCentre.js');
  assert.equal(leaderValue('Matches: 12, Goals: 6'), '6 in 12');
  assert.equal(leaderValue('39'), '39');
});
