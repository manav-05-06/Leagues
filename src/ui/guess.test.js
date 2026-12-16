import { test } from 'node:test';
import assert from 'node:assert/strict';
import raw from '../data/guess.js';
import {
  ageOn, answerFor, cheerFor, cleanGuess, comparePlayers, currentStreak, findByName, guessShareText, knownSoFar, lineUp, newGame, nextPuzzleAt, NO_STATS, play, puzzleNumber,
  randomAnswer, readGuessData,
} from './guess.js';

const data = readGuessData(raw);
const named = (name) => data.players.find((p) => p.name === name);

test('the data file: every answer can be found and every team puzzle has five clues from its own squad', () => {
  assert.ok(data.players.length > 2000);
  assert.equal(data.playerById.size, data.players.length);
  assert.equal(data.answers.player.length, raw.answers);
  for (const p of data.players) {
    assert.ok(p.team && p.country && p.continent, p.name);
    assert.match(p.born, /^\d{4}-\d\d-\d\d$/);
    assert.ok(['GK', 'DEF', 'MID', 'FWD'].includes(p.pos), p.name);
  }
  for (const id of data.answers.team) {
    const t = data.teamById.get(id);
    assert.equal(t.clues.length, 5, t.name);
    for (const c of t.clues) assert.equal(data.playerById.get(c)?.team.id, id, t.name);
  }
});

test('one puzzle a day, in the visitor’s own time zone', () => {
  assert.equal(puzzleNumber(new Date(2026, 11, 16, 0, 0, 1)), 1);
  assert.equal(puzzleNumber(new Date(2026, 11, 16, 23, 59)), 1);
  assert.equal(puzzleNumber(new Date(2026, 11, 17, 0, 0, 1)), 2);
  assert.equal(puzzleNumber(new Date(2027, 6, 1, 12)), 198); // past a clock change
  assert.equal(puzzleNumber(new Date(2020, 0, 1)), 1);
  assert.equal(new Date(nextPuzzleAt(new Date(2026, 11, 31, 15))).getTime(), new Date(2027, 0, 1).getTime());
});

test('answers: the same for everyone, none twice until all are used', () => {
  const ids = data.answers.player;
  const round = Array.from({ length: ids.length }, (_, i) => answerFor('player', i + 1, ids));
  assert.equal(new Set(round).size, ids.length);
  assert.deepEqual(round.slice(0, 9), Array.from({ length: 9 }, (_, i) => answerFor('player', i + 1, [...ids].reverse())));
  assert.notDeepEqual(round.slice(0, 9), Array.from({ length: 9 }, (_, i) => answerFor('player', ids.length + i + 1, ids)));
});

test('comparePlayers: right, close and wrong', () => {
  const now = new Date(2026, 11, 16);
  const answer = { id: '1', country: 'Spain', continent: 'Europe', pos: 'MID', born: '2000-12-16', number: 8, team: { id: 'a', league: 'esp.1' } };
  const guess = { id: '2', country: 'France', continent: 'Europe', pos: 'MID', born: '2002-12-17', number: 20, team: { id: 'b', league: 'esp.1' } };
  const clues = Object.fromEntries(comparePlayers(guess, answer, now).map((c) => [c.key, `${c.result} ${c.dir || ''}`.trim()]));
  // 23 (24 tomorrow) against 26: not close, and the answer is older.
  assert.deepEqual(clues, { country: 'near', league: 'yes', club: 'no', pos: 'yes', age: 'no up', number: 'no down' });
  assert.equal(comparePlayers({ ...guess, born: '2002-12-16' }, answer, now)[4].result, 'near');
  assert.ok(comparePlayers(answer, answer, now).every((c) => c.result === 'yes' && !c.dir));
  assert.equal(comparePlayers({ ...guess, number: 0 }, answer, now)[5].value, '–');
});

test('knownSoFar: only what the tiles say, and it always fits the answer', () => {
  const now = new Date(2026, 11, 16);
  const answer = named('Declan Rice');
  assert.deepEqual(knownSoFar([], answer, now), { country: null, continent: null, league: null, club: null, pos: null, age: null, number: null, numberExact: null });
  const range = (text) => {
    if (text === null) return [-Infinity, Infinity];
    const [a, b] = text.match(/\d+/g).map(Number);
    return text.endsWith('+') ? [a, Infinity] : text.endsWith('less') ? [-Infinity, a] : [a, b ?? a];
  };
  // Many random-ish sets of guesses: the true age and number are never ruled out.
  for (let i = 0; i < 400; i++) {
    const a = data.players[(i * 37) % 600];
    const guessed = [0, 1, 2, 3].map((k) => data.players[(i * 101 + k * 211) % data.players.length]);
    const known = knownSoFar(guessed, a, now);
    const [from, to] = range(known.age);
    assert.ok(from <= ageOn(a.born, now) && ageOn(a.born, now) <= to, `${a.name}: ${known.age}`);
    if (a.number) {
      const [lo, hi] = range(known.number);
      assert.ok(lo <= a.number && a.number <= hi, `${a.name} ${a.number}: ${known.number}`);
    }
    if (known.club) assert.equal(known.club.id, a.team.id);
  }
  const all = knownSoFar([answer], answer, now);
  assert.equal(all.club.name, 'Arsenal');
  assert.equal(all.numberExact, answer.number);
});

test('practice: random, but never today’s answer', () => {
  assert.equal(randomAnswer(['a', 'b', 'c'], ['a', 'b'], () => 0.99), 'c');
  assert.equal(randomAnswer(['a', 'b', 'c'], ['b'], () => 0.5), 'c');
});

test('lineUp: rows by position, spread evenly; cheers by number of guesses', () => {
  const spots = lineUp([{ pos: 'DEF' }, { pos: 'DEF' }, { pos: 'GK' }]);
  assert.deepEqual(spots.map((s) => s.across), [0.25, 0.75, 0.5]);
  assert.ok(spots[2].along < spots[0].along);
  assert.equal(cheerFor({ done: 'won', guesses: ['a'] }), 'Worldie!');
  assert.equal(cheerFor({ done: 'lost', guesses: [] }), 'Full-time');
});

test('ageOn counts birthdays', () => {
  assert.equal(ageOn('2000-12-16', new Date(2026, 11, 15)), 25);
  assert.equal(ageOn('2000-12-16', new Date(2026, 11, 16)), 26);
});

test('play: wins, losses and streaks', () => {
  let s = { game: newGame(5, 'x'), stats: NO_STATS };
  s = play(play(s, 'a'), 'a'); // the same guess twice counts once
  assert.deepEqual(s.game.guesses, ['a']);
  s = play(s, 'x');
  assert.equal(s.game.done, 'won');
  assert.deepEqual(s.stats, { played: 1, won: 1, streak: 1, best: 1, lastWin: 5, tries: [0, 1, 0, 0, 0, 0] });
  assert.equal(play(s, 'b').game, s.game); // finished
  assert.deepEqual(NO_STATS.tries, [0, 0, 0, 0, 0, 0]);

  s = play({ game: newGame(6, 'x'), stats: s.stats }, 'x');
  assert.equal(s.stats.streak, 2);
  assert.equal(currentStreak(s.stats, 7), 2); // today's still to play
  assert.equal(currentStreak(s.stats, 8), 0); // missed a day
  assert.equal(play({ game: newGame(9, 'x'), stats: s.stats }, 'x').stats.streak, 1);

  let lost = { game: newGame(7, 'x'), stats: s.stats };
  for (const g of 'abcdef') lost = play(lost, g);
  assert.equal(lost.game.done, 'lost');
  assert.equal(lost.stats.streak, 0);
  assert.equal(lost.stats.best, 2);
});

test('findByName: accents, any part of the name, best known first', () => {
  const names = (q, o) => findByName(data.players, q, o).map((p) => p.name);
  assert.ok(names('mbappe').includes('Kylian Mbappé'));
  assert.ok(names('bellingham').includes('Jude Bellingham'));
  assert.equal(names('isak')[0], 'Alexander Isak'); // not Ísak Jóhannesson
  assert.deepEqual(names('  '), []);
  assert.deepEqual(names('zzzz'), []);
  assert.ok(!names('mbappe', { exclude: [named('Kylian Mbappé').id] }).includes('Kylian Mbappé'));
});

test('share text never names the answer', () => {
  const [answer, other] = data.answers.player;
  const game = { ...newGame(3, answer), guesses: [other, answer], done: 'won', hint: true };
  const text = guessShareText('player', game, data);
  assert.match(text, /^Guess the player #3: 2\/6 💡\n[🟩🟨⬛]+\n🟩🟩🟩🟩🟩🟩$/u);
  const team = data.answers.team[0];
  assert.equal(guessShareText('team', { ...newGame(3, team), guesses: ['0'], done: 'lost' }, data), 'Guess the team #3: X/6\n⬛');
});

test('cleanGuess: a damaged save starts fresh', () => {
  const empty = { game: null, stats: NO_STATS };
  assert.deepEqual(cleanGuess(undefined), { player: empty, 'player-practice': empty, team: empty, 'team-practice': empty });
  assert.deepEqual(cleanGuess({ player: { game: { n: 'x' }, stats: { streak: -3, tries: 'no' } } }).player, empty);
  const saved = { game: { ...newGame(4, '9'), guesses: ['1'] }, stats: { ...NO_STATS, won: 2 } };
  assert.deepEqual(cleanGuess({ team: saved }).team, saved);
});
