import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beatShareText, cleanPicks, daysToCheck, MAX_PICKS, refreshPicks, roundOf, scoreboard, settlePicks, standing, togglePick } from './beatModel.js';

const KICK = '2026-12-19T15:00Z';
const at = (iso) => Date.parse(iso);
const BEFORE = at('2026-12-18T12:00Z');
const AFTER = at('2026-12-19T17:30Z');
const match = (over = {}) => ({
  event_id: '1', league: 'eng.1', kickoff: KICK, pick: 'home', win_probability: { home: 0.6, draw: 0.25, away: 0.15 },
  home: { name: 'Arsenal' }, away: { name: 'Leeds' }, ...over,
});
const day = (m, failedLeagues = []) => ({ 20261219: { matches: [].concat(m), failedLeagues } });
const result = (home, away, status = 'finished') => ({ id: '1', status, score: { home: String(home), away: String(away) } });

test('pick, change, take back; nothing after kick-off', () => {
  const a = togglePick({}, match(), 'draw', BEFORE);
  assert.deepEqual(a['1'], { pick: 'draw', model: 'home', chance: 0.6, league: 'eng.1', kickoff: KICK, home: 'Arsenal', away: 'Leeds' });
  const b = togglePick(a, match(), 'away', BEFORE);
  assert.equal(b['1'].pick, 'away');
  assert.deepEqual(togglePick(b, match(), 'away', BEFORE), {});
  assert.equal(togglePick(b, match(), 'home', at(KICK)), b);
  assert.equal(togglePick(b, match(), 'nonsense', BEFORE), b);
});

test('the oldest picks go when there are too many', () => {
  const many = Object.fromEntries(Array.from({ length: MAX_PICKS }, (_, i) => [`p${i}`, { pick: 'home', model: 'home', kickoff: new Date(BEFORE - i * 1000).toISOString() }]));
  const next = togglePick(many, match(), 'home', BEFORE);
  assert.equal(Object.keys(next).length, MAX_PICKS);
  assert.ok(next['1']);
  assert.equal(next[`p${MAX_PICKS - 1}`], undefined);
});

test('the model’s pick and the kick-off follow the latest, until kick-off', () => {
  const picks = togglePick({}, match(), 'draw', BEFORE);
  assert.equal(refreshPicks(picks, [match()], BEFORE), picks);
  const moved = refreshPicks(picks, [match({ pick: 'away', kickoff: '2026-12-20T15:00Z' })], BEFORE);
  assert.deepEqual([moved['1'].pick, moved['1'].model, moved['1'].kickoff], ['draw', 'away', '2026-12-20T15:00Z']);
  assert.equal(refreshPicks(picks, [match({ pick: 'away' })], AFTER), picks);
  // Called off, then given a new date: it counts again.
  const back = refreshPicks({ 1: { ...picks['1'], off: true } }, [match({ kickoff: '2026-12-22T20:00Z' })], AFTER);
  assert.equal('off' in back['1'], false);
});

test('results come from the final score', () => {
  const picks = togglePick({}, match(), 'draw', BEFORE);
  assert.deepEqual(daysToCheck(picks, BEFORE), []);
  assert.deepEqual(daysToCheck(picks, AFTER), ['20261219']);
  assert.equal(settlePicks(picks, {}, AFTER), picks);
  assert.equal(settlePicks(picks, day(result(1, 0, 'live')), AFTER), picks);
  const done = settlePicks(picks, day(result(1, 1)), AFTER);
  assert.deepEqual([done['1'].result, done['1'].score], ['draw', '1–1']);
  assert.deepEqual(daysToCheck(done, AFTER), []);
  assert.equal(settlePicks(done, day(result(3, 0)), AFTER), done);
  assert.equal(settlePicks(picks, day(result(0, 2)), AFTER)['1'].result, 'away');
  // Finished but no score yet: wait, rather than call it 0–0.
  assert.equal(settlePicks(picks, day({ id: '1', status: 'finished', score: null }), AFTER), picks);
});

test('a kick-off after midnight in Europe belongs to ESPN’s previous day', () => {
  const late = togglePick({}, match({ kickoff: '2026-12-20T01:00Z' }), 'home', BEFORE);
  assert.deepEqual(daysToCheck(late, at('2026-12-20T04:00Z')), ['20261219']);
});

test('called-off and moved matches don’t count, but a failed league is not a missing match', () => {
  const picks = togglePick({}, match(), 'home', BEFORE);
  assert.equal(settlePicks(picks, day(result(0, 0, 'postponed')), AFTER)['1'].off, true);
  assert.equal(settlePicks(picks, day([]), AFTER), picks);
  const later = at('2026-12-24T12:00Z');
  assert.equal(settlePicks(picks, day([], [{ id: 'eng.1' }]), later), picks);
  const off = settlePicks(picks, day([]), later);
  assert.equal(off['1'].off, true);
  assert.deepEqual(scoreboard(off).total, { played: 0, you: 0, model: 0 });
});

test('the scoreboard: a point each for a right result, latest round apart', () => {
  const p = (pick, model, res, kickoff) => ({ pick, model, kickoff, home: 'A', away: 'B', ...(res && { result: res }) });
  const s = scoreboard({
    a: p('home', 'home', 'home', '2026-12-12T15:00Z'),
    b: p('draw', 'home', 'draw', '2026-12-19T15:00Z'),
    c: p('away', 'home', 'home', '2026-12-21T20:00Z'),
    d: p('away', 'home', null, '2026-12-26T15:00Z'),
  });
  assert.deepEqual(s.total, { played: 3, you: 2, model: 2 });
  assert.deepEqual(s.round, { played: 2, you: 1, model: 1 });
  assert.equal(s.waiting, 1);
  assert.deepEqual(s.list.map((x) => x.id), ['d', 'c', 'b', 'a']);
  assert.equal(roundOf('2026-12-21T20:00Z'), '2026-12-15');
  assert.equal(roundOf('2026-12-22T00:00Z'), '2026-12-22');
  assert.equal(scoreboard({ a: p('home', 'home', 'home', KICK) }).round, null);
});

test('the words', () => {
  assert.equal(standing({ you: 3, model: 1 }), 'You’re 2 ahead');
  assert.equal(standing({ you: 1, model: 2 }), 'The model is 1 ahead');
  assert.match(beatShareText({ you: 6, model: 4, played: 12 }), /beating Matchday Arena’s prediction model 6–4 after 12 matches/);
  assert.match(beatShareText({ you: 0, model: 1, played: 1 }), /beating me 1–0 after 1 match\./);
});

test('broken saved picks are dropped', () => {
  assert.deepEqual(cleanPicks(null), {});
  assert.deepEqual(cleanPicks([1]), {});
  const good = togglePick({}, match(), 'home', BEFORE);
  assert.deepEqual(cleanPicks({ ...good, x: null, y: { pick: 'home' }, z: { pick: 'home', model: 'home', kickoff: 'soon' } }), good);
});
