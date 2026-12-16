/**
 * The guessing game (/guess): a player and a team to guess each day, the same
 * for everyone, six tries each, and practice with random ones. Pure functions over src/data/guess.js;
 * the visitor's game and streak are kept in their browser (src/store.js).
 */
import { nameKey } from './playerCard.js';

export const TRIES = 6;
export const KINDS = ['player', 'team'];
/** Where a game is saved: practice has its own game and record, so it never touches the daily streak. */
export const slotFor = (kind, practice) => (practice ? `${kind}-practice` : kind);
const SLOTS = KINDS.flatMap((k) => [k, slotFor(k, true)]);
/** Wrong guesses before the player puzzle offers a hint. */
export const HINT_AFTER = 3;
const FIRST_DAY = Date.UTC(2026, 11, 16); // puzzle 1
const DAY_MS = 86400000;

const crest = (id) => `https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`;

/** The data file's short rows as objects: { players, teams, playerById, teamById, answers: { player, team } }. */
export function readGuessData(raw) {
  const teams = raw.teams.map((t) => ({ ...t, logo: crest(t.id) }));
  const players = raw.players.map(([id, name, country, pos, born, number, team]) => {
    const [countryName, code, continent] = raw.countries[country];
    return {
      id, name, pos, born, number, team: teams[team], country: countryName, continent,
      flag: code ? `https://a.espncdn.com/i/teamlogos/countries/500/${code}.png` : '',
    };
  });
  return {
    players,
    teams,
    playerById: new Map(players.map((p) => [p.id, p])),
    teamById: new Map(teams.map((t) => [t.id, t])),
    answers: {
      player: players.slice(0, raw.answers).map((p) => p.id),
      team: teams.filter((t) => t.answer).map((t) => t.id),
    },
  };
}

/** Today's puzzle number in the visitor's own time zone: 1 on 16 December 2026. */
export function puzzleNumber(now = Date.now()) {
  const d = new Date(now);
  return Math.max(1, Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - FIRST_DAY) / DAY_MS) + 1);
}

/** When the next puzzle starts: the visitor's next midnight. */
export function nextPuzzleAt(now = Date.now()) {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).toISOString();
}

// A small seeded random generator (mulberry32): the same numbers on every device.
function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The answer for a day: the whole list in a shuffled order, so none repeats until all have been used. */
export function answerFor(kind, n, ids) {
  const round = Math.floor((n - 1) / ids.length);
  const random = seeded((KINDS.indexOf(kind) + 1) * 1000003 + round * 7919);
  const order = [...ids].sort();
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order[(n - 1) % ids.length];
}

/** A random answer for practice, never one of `avoid` (today's, so practice can't give it away, and the last one). */
export function randomAnswer(ids, avoid = [], random = Math.random) {
  const pool = ids.filter((id) => !avoid.includes(id));
  return pool[Math.floor(random() * pool.length)];
}

export const newGame = (n, answer) => ({ n, answer, guesses: [], hint: false, done: null });
export const NO_STATS = { played: 0, won: 0, streak: 0, best: 0, lastWin: 0, tries: [0, 0, 0, 0, 0, 0] };

/** { game, stats } after a guess. A finished game, or the same guess twice, changes nothing. */
export function play({ game, stats = NO_STATS }, id) {
  if (game.done || game.guesses.includes(id)) return { game, stats };
  const guesses = [...game.guesses, id];
  const won = id === game.answer;
  if (!won && guesses.length < TRIES) return { game: { ...game, guesses }, stats };
  const next = { ...stats, played: stats.played + 1, tries: [...stats.tries] };
  if (won) {
    next.won += 1;
    next.streak = stats.lastWin === game.n - 1 && stats.lastWin > 0 ? stats.streak + 1 : 1;
    next.best = Math.max(stats.best, next.streak);
    next.lastWin = game.n;
    next.tries[guesses.length - 1] += 1;
  } else {
    next.streak = 0;
  }
  return { game: { ...game, guesses, done: won ? 'won' : 'lost' }, stats: next };
}

/** The streak as of puzzle n: a missed day ends it. */
export const currentStreak = (stats, n) => (stats.lastWin >= n - 1 ? stats.streak : 0);

export function ageOn(born, now = Date.now()) {
  const [y, m, d] = born.split('-').map(Number);
  const t = new Date(now);
  const before = t.getMonth() + 1 < m || (t.getMonth() + 1 === m && t.getDate() < d);
  return t.getFullYear() - y - (before ? 1 : 0);
}

const NEAR = 2;
function numberClue(key, label, guess, answer) {
  const result = guess === answer ? 'yes' : guess && answer && Math.abs(guess - answer) <= NEAR ? 'near' : 'no';
  const dir = !guess || !answer || guess === answer ? null : answer > guess ? 'up' : 'down';
  return { key, label, value: guess || '–', result, dir };
}

/** How a guessed player compares with the answer: one clue per tile, each 'yes', 'near' or 'no'. */
export function comparePlayers(guess, answer, now = Date.now()) {
  const same = (a, b) => (a === b ? 'yes' : 'no');
  return [
    {
      key: 'country', label: 'Country', value: guess.country, image: guess.flag,
      result: guess.country === answer.country ? 'yes' : guess.continent === answer.continent ? 'near' : 'no',
    },
    { key: 'league', label: 'League', value: guess.team.league, result: same(guess.team.league, answer.team.league) },
    { key: 'club', label: 'Club', value: guess.team.name, image: guess.team.logo, result: same(guess.team.id, answer.team.id) },
    { key: 'pos', label: 'Position', value: guess.pos, result: same(guess.pos, answer.pos) },
    numberClue('age', 'Age', ageOn(guess.born, now), ageOn(answer.born, now)),
    numberClue('number', 'Shirt', guess.number, answer.number),
  ];
}

/** Narrows [min, max] with one number clue. */
function narrow([min, max], clue) {
  const g = clue.value;
  if (clue.result === 'yes') return [g, g];
  if (!clue.dir) return [min, max];
  // Close: 1 or 2 away. Wrong: at least 3.
  const [from, to] = clue.result === 'near' ? [1, NEAR] : [NEAR + 1, Infinity];
  return clue.dir === 'up'
    ? [Math.max(min, g + from), Math.min(max, g + to)]
    : [Math.max(min, g - to), Math.min(max, g - from)];
}

const rangeText = ([min, max]) => {
  if (min === max) return String(min);
  if (min === -Infinity && max === Infinity) return null;
  if (max === Infinity) return `${min}+`;
  if (min <= 1) return `${max} or less`;
  return `${min}–${max}`;
};

/**
 * Everything the guesses so far say about the mystery player, worked out only
 * from their tiles: { country, continent, league, club, pos, age, number },
 * null where nothing is known. club is the team; age and number are text
 * ("26–28"), with numberExact the shirt number once it's certain.
 */
export function knownSoFar(guessed, answer, now = Date.now()) {
  const known = { country: null, continent: null, league: null, club: null, pos: null };
  let age = [-Infinity, Infinity];
  let number = [-Infinity, Infinity];
  for (const p of guessed) {
    const clue = Object.fromEntries(comparePlayers(p, answer, now).map((c) => [c.key, c]));
    if (clue.country.result === 'yes') known.country = { name: p.country, flag: p.flag };
    if (clue.country.result !== 'no') known.continent = p.continent;
    if (clue.league.result === 'yes') known.league = p.team.league;
    if (clue.club.result === 'yes') known.club = p.team;
    if (clue.pos.result === 'yes') known.pos = p.pos;
    age = narrow(age, clue.age);
    number = narrow(number, clue.number);
  }
  return { ...known, age: rangeText(age), number: rangeText(number), numberExact: number[0] === number[1] ? number[0] : null };
}

/** What a win is called, by the number of guesses it took. */
const CHEERS = ['Worldie!', 'Top corner!', 'Clinical!', 'Solid finish!', 'Late winner!', 'Scrappy win!'];
export const cheerFor = (game) => (game.done === 'won' ? CHEERS[game.guesses.length - 1] : 'Full-time');

/** Where a team's five clue players stand: [{ player, along, across }], both 0 to 1, along from its own goal. */
export function lineUp(players) {
  const ALONG = { GK: 0.08, DEF: 0.32, MID: 0.58, FWD: 0.84 };
  return players.map((player) => {
    const row = players.filter((p) => p.pos === player.pos);
    return { player, along: ALONG[player.pos], across: (row.indexOf(player) + 0.5) / row.length };
  });
}

/** Names with every word typed (or its start) in them, in the list's order: players come best known first. */
export function findByName(list, text, { exclude = [], limit = 7 } = {}) {
  const words = nameKey(text).split(' ').filter(Boolean);
  if (!words.length) return [];
  const hits = (item) => {
    const parts = nameKey(item.name).split(' ');
    return !exclude.includes(item.id) && words.every((w) => parts.some((p) => p.startsWith(w)));
  };
  return list.filter(hits).slice(0, limit);
}

/** "S. H.": the hint. */
export const hintFor = (player) => player.name.split(/[\s-]+/).map((w) => `${w[0]}.`).join(' ').toUpperCase();

const SQUARE = { yes: '🟩', near: '🟨', no: '⬛' };

/** The result to share: the score and a row of squares per guess, never the answer. */
export function guessShareText(kind, game, data, now = Date.now()) {
  const score = `${game.done === 'won' ? game.guesses.length : 'X'}/${TRIES}${game.hint ? ' 💡' : ''}`;
  const head = `Guess the ${kind} #${game.n}: ${score}`;
  if (kind === 'player') {
    const answer = data.playerById.get(game.answer);
    const rows = game.guesses.map((id) => data.playerById.get(id)).filter(Boolean)
      .map((p) => comparePlayers(p, answer, now).map((c) => SQUARE[c.result]).join(''));
    return [head, ...rows].join('\n');
  }
  const answer = data.teamById.get(game.answer);
  const row = game.guesses.map((id) => (
    id === game.answer ? SQUARE.yes : data.teamById.get(id)?.league === answer.league ? SQUARE.near : SQUARE.no
  )).join('');
  return `${head}\n${row}`;
}

const count = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);

/** What was saved in the browser, made safe to use: { game, stats } for each slot. */
export function cleanGuess(saved) {
  return Object.fromEntries(SLOTS.map((slot) => {
    const { game, stats } = saved?.[slot] || {};
    const ok = game && count(game.n) && typeof game.answer === 'string' && Array.isArray(game.guesses);
    return [slot, {
      game: ok ? {
        n: game.n,
        answer: game.answer,
        guesses: game.guesses.filter((g) => typeof g === 'string').slice(0, TRIES),
        hint: Boolean(game.hint),
        done: ['won', 'lost'].includes(game.done) ? game.done : null,
      } : null,
      stats: {
        played: count(stats?.played), won: count(stats?.won), streak: count(stats?.streak), best: count(stats?.best), lastWin: count(stats?.lastWin),
        tries: NO_STATS.tries.map((_, i) => count(stats?.tries?.[i])),
      },
    }];
  }));
}
