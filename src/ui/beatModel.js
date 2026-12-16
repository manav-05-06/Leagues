/**
 * "Beat the model" on the predictions page: a visitor picks the result of a
 * match before kick-off, and scores a point when it's right, as the model does
 * for its own pick. Picks live in the browser (src/store.js), by match id:
 *   { pick, model, chance, league, kickoff, home, away, result?, score?, off? }
 * `pick`, `model` and `result` are 'home', 'draw' or 'away'; `chance` is the
 * model's for its own pick; `off` is a match that was called off or moved, and
 * doesn't count. Pure functions: nothing here reads the clock or the network.
 */
import { espnDayKeyAt } from '../espn/dates.js';

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const OUTCOMES = ['home', 'draw', 'away'];
/** No match is over sooner than this after kick-off. */
const SHORTEST_MATCH = 100 * MIN;
/** A match with no result this long after kick-off was moved: it stops waiting. */
const GIVE_UP = 4 * DAY;
export const MAX_PICKS = 2000;

const kick = (p) => Date.parse(p.kickoff);
const isOpen = (p) => !p.result && !p.off;

/** Can this match still be picked? */
export const canPick = (match, now) => Date.parse(match?.kickoff) > now;

/** Saved picks with anything malformed dropped (they come from the browser's storage). */
export function cleanPicks(saved) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
  return Object.fromEntries(Object.entries(saved).filter(([, p]) => (
    p && OUTCOMES.includes(p.pick) && OUTCOMES.includes(p.model) && Number.isFinite(kick(p))
  )));
}

const fromMatch = (match) => ({
  model: match.pick,
  chance: match.win_probability?.[match.pick] ?? null,
  league: match.league,
  kickoff: match.kickoff,
  home: match.home.name,
  away: match.away.name,
});

/** Picks `outcome` for a match, changes it, or takes it back when it was already picked. No change after kick-off. */
export function togglePick(picks, match, outcome, now) {
  if (!canPick(match, now) || !OUTCOMES.includes(outcome)) return picks;
  const id = String(match.event_id);
  const { [id]: old, ...rest } = picks;
  if (old && isOpen(old) && old.pick === outcome) return rest;
  const next = { ...rest, [id]: { pick: outcome, ...fromMatch(match) } };
  const ids = Object.keys(next);
  if (ids.length <= MAX_PICKS) return next;
  const oldest = ids.filter((i) => i !== id).sort((a, b) => kick(next[a]) - kick(next[b])).slice(0, ids.length - MAX_PICKS);
  return Object.fromEntries(Object.entries(next).filter(([i]) => !oldest.includes(i)));
}

/** Before kick-off the model's pick and the kick-off time can still change: keep the latest. Same object when nothing did. */
export function refreshPicks(picks, matches, now) {
  let next = picks;
  for (const m of matches) {
    const id = String(m.event_id);
    const old = picks[id];
    if (!old || old.result || !canPick(m, now)) continue;
    const fresh = { ...old, ...fromMatch(m) };
    delete fresh.off;
    if (old.off || Object.keys(fresh).some((k) => fresh[k] !== old[k])) next = { ...next, [id]: fresh };
  }
  return next;
}

/** The ESPN days to load for picks whose match should be over, e.g. ['20261219']. */
export function daysToCheck(picks, now) {
  const due = Object.values(picks).filter((p) => isOpen(p) && now - kick(p) > SHORTEST_MATCH);
  return [...new Set(due.map((p) => espnDayKeyAt(p.kickoff)))].sort();
}

/**
 * Fills in the results. The final score counts, as it does in the model's
 * track record: extra time is included, and a shoot-out is a draw.
 * @param days { [espnDay]: { matches, failedLeagues } } the days loaded so far
 * @returns the same object when there's nothing new
 */
export function settlePicks(picks, days, now) {
  let next = picks;
  for (const [id, p] of Object.entries(picks)) {
    const day = isOpen(p) && now > kick(p) ? days[espnDayKeyAt(p.kickoff)] : null;
    if (!day) continue;
    const m = day.matches.find((x) => String(x.id) === id);
    const home = Number(m?.score?.home);
    const away = Number(m?.score?.away);
    let change = null;
    if (m?.status === 'finished' && m.score && Number.isInteger(home) && Number.isInteger(away)) {
      change = { result: home > away ? 'home' : home < away ? 'away' : 'draw', score: `${home}–${away}` };
    } else if (m?.status === 'postponed') {
      change = { off: true };
    } else if (now - kick(p) > GIVE_UP && m?.status !== 'live' && !day.failedLeagues?.some((l) => l.id === p.league)) {
      change = { off: true };
    }
    if (change) next = { ...next, [id]: { ...p, ...change } };
  }
  return next;
}

/** The round a match belongs to: the Tuesday it starts on (the model is refitted every Tuesday), as "YYYY-MM-DD". */
export function roundOf(kickoff) {
  const d = new Date(kickoff);
  const sinceTuesday = (d.getUTCDay() + 5) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - sinceTuesday)).toISOString().slice(0, 10);
}

const tally = (list) => ({
  played: list.length,
  you: list.filter((p) => p.pick === p.result).length,
  model: list.filter((p) => p.model === p.result).length,
});

/**
 * The scoreboard.
 * @returns {{ total, round: { played, you, model } | null, waiting: number, list: object[] }}
 *   round: the latest round with a result, when it isn't the only one;
 *   list: every pick, the next matches first, then the latest results
 */
export function scoreboard(picks) {
  const all = Object.entries(picks).map(([id, p]) => ({ id, ...p }));
  const done = all.filter((p) => p.result).sort((a, b) => kick(b) - kick(a));
  const waiting = all.filter(isOpen).sort((a, b) => kick(a) - kick(b));
  const off = all.filter((p) => p.off && !p.result).sort((a, b) => kick(b) - kick(a));
  const latest = done.length ? done.filter((p) => roundOf(p.kickoff) === roundOf(done[0].kickoff)) : [];
  return {
    total: tally(done),
    round: latest.length && latest.length < done.length ? tally(latest) : null,
    waiting: waiting.length,
    list: [...waiting, ...done, ...off],
  };
}

/** "You're 2 ahead" / "Level with the model" / "The model is 1 ahead". */
export function standing({ you, model }) {
  if (you === model) return 'Level with the model';
  return you > model ? `You’re ${you - model} ahead` : `The model is ${model - you} ahead`;
}

/** "Arsenal win" / "Draw". */
export const outcomeLabel = (p, outcome) => (outcome === 'draw' ? 'Draw' : `${p[outcome]} win`);

/** What a shared score says, e.g. "I'm beating Matchday Arena's prediction model 6–4 after 12 matches. Can you?" */
export function beatShareText({ you, model, played }) {
  const after = `after ${played} ${played === 1 ? 'match' : 'matches'}`;
  const site = 'Matchday Arena’s prediction model';
  if (you > model) return `I’m beating ${site} ${you}–${model} ${after}. Can you?`;
  if (you < model) return `${site} is beating me ${model}–${you} ${after}. Can you do better?`;
  return `I’m level with ${site}, ${you}–${model} ${after}. Can you beat it?`;
}
