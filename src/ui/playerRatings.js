/**
 * Player ratings and substitutions for the match popup, from the ESPN
 * summary's `rosters` (per-player stats, sub-on/off flags and plays).
 *
 * ESPN publishes no official rating, so the rating here is our own estimate
 * on a 3.0–10.0 scale built from the stats ESPN does give per player.
 */

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

/** "45'+2'" -> 47, "67'" -> 67, "" -> null. */
export function minuteNumber(text) {
  const m = String(text ?? '').match(/(\d+)'?\s*(?:\+\s*(\d+))?/);
  if (!m) return null;
  return Number(m[1]) + (m[2] ? Number(m[2]) : 0);
}

/** "45'+2'" -> "45+2'". */
function minuteLabel(text) {
  const m = String(text ?? '').match(/(\d+)'?\s*(?:\+\s*(\d+))?/);
  if (!m) return '';
  return m[2] ? `${m[1]}+${m[2]}'` : `${m[1]}'`;
}

/** ESPN position abbreviation to G, D, M or F. Subs carry "SUB", so they fall back to their replaced player's group. */
export function positionGroup(abbr) {
  const a = String(abbr ?? '').toUpperCase();
  if (!a || a === 'SUB') return null;
  if (a === 'G' || a === 'GK') return 'G';
  if (/^(CD|CB|LB|RB|LWB|RWB|WB|SW)/.test(a) || a === 'D') return 'D';
  if (/^(CF|ST|LF|RF)/.test(a) || a === 'F' || a === 'S') return 'F';
  return 'M';
}

function readStats(p) {
  const s = {};
  (p?.stats || []).forEach((x) => { if (x?.name) s[x.name] = num(x.value ?? x.displayValue); });
  return {
    goals: s.totalGoals || 0,
    assists: s.goalAssists || 0,
    shots: s.totalShots || 0,
    onTarget: s.shotsOnTarget || 0,
    saves: s.saves || 0,
    conceded: s.goalsConceded || 0,
    foulsCommitted: s.foulsCommitted || 0,
    foulsWon: s.foulsSuffered || 0,
    offsides: s.offsides || 0,
    yellow: s.yellowCards || 0,
    red: s.redCards || 0,
    ownGoals: s.ownGoals || 0,
  };
}

function playMinute(p, flag) {
  const play = (p?.plays || []).find((x) => x?.[flag]);
  return play ? minuteNumber(play.clock?.displayValue) : null;
}
function playLabel(p, flag) {
  const play = (p?.plays || []).find((x) => x?.[flag]);
  return play ? minuteLabel(play.clock?.displayValue) : '';
}

export const BASE_RATING = 6.4;

/** What one event is worth to a player's rating, by event kind and position group. */
export function weightFor(key, group) {
  switch (key) {
    case 'goal': return group === 'D' || group === 'G' ? 1.4 : 1.2;
    case 'assist': return 0.8;
    case 'onTarget': return 0.2;
    case 'offTarget': return 0.05;
    case 'fouled': return 0.05;
    case 'foul': return -0.05;
    case 'offside': return -0.05;
    case 'yellow': return -0.3;
    case 'red': return -1.5;
    case 'ownGoal': return -0.8;
    case 'save': return group === 'G' ? 0.25 : 0;
    case 'conceded': return group === 'G' ? -0.25 : group === 'D' ? -0.15 : 0;
    default: return 0;
  }
}

/**
 * The rating as line items: [{ key, label, count, delta }], each one stat
 * times its weight. Rating = BASE_RATING + the deltas, kept in 3.0–10.0.
 * `key` matches the event kinds from `ratingEvents`, so minutes can be shown.
 */
export function ratingBreakdown(stats, { group, minutes, result }) {
  const items = [];
  const add = (key, label, count, weight) => {
    if (count > 0) items.push({ key, label, count, delta: Math.round(count * weight * 100) / 100 });
  };
  const w = (key) => weightFor(key, group);
  add('goal', 'Goals', stats.goals, w('goal'));
  add('assist', 'Assists', stats.assists, w('assist'));
  add('onTarget', 'Shots on target', Math.max(0, stats.onTarget - stats.goals), w('onTarget'));
  add('offTarget', 'Shots off target or blocked', Math.max(0, stats.shots - stats.onTarget), w('offTarget'));
  add('fouled', 'Fouls won', stats.foulsWon, w('fouled'));
  add('foul', 'Fouls', stats.foulsCommitted, w('foul'));
  add('offside', 'Offsides', stats.offsides, w('offside'));
  add('yellow', 'Yellow card', stats.yellow, w('yellow'));
  add('red', 'Red card', stats.red, w('red'));
  add('ownGoal', 'Own goal', stats.ownGoals, w('ownGoal'));
  const cleanSheet = stats.conceded === 0 && minutes >= 60;
  if (group === 'G') {
    add('save', 'Saves', stats.saves, w('save'));
    add('conceded', 'Goals conceded', stats.conceded, w('conceded'));
    if (cleanSheet) add('cleanSheet', 'Clean sheet', 1, 0.6);
  } else if (group === 'D') {
    add('conceded', 'Goals conceded', stats.conceded, w('conceded'));
    if (cleanSheet) add('cleanSheet', 'Clean sheet', 1, 0.5);
  } else if (group === 'M' && cleanSheet) {
    add('cleanSheet', 'Clean sheet', 1, 0.2);
  }
  const share = Math.min(1, minutes / 90);
  if (result === 'win') add('result', 'Team won', 1, 0.4 * share);
  if (result === 'loss') add('result', 'Team lost', 1, -0.3 * share);
  return items;
}

/**
 * The rating formula. Starts at 6.4, then:
 * goals +1.2 (+1.4 for defenders and keepers), assists +0.8, other shots on
 * target +0.2, shots off target +0.05, fouls won +0.05, fouls −0.05,
 * offsides −0.05, yellow −0.3, red −1.5, own goal −0.8. Keepers: saves +0.25,
 * goals conceded −0.25, clean sheet +0.6. Defenders: goals conceded −0.15,
 * clean sheet +0.5. Midfielders: clean sheet +0.2. Result: win +0.4,
 * loss −0.3, scaled by minutes played. Kept between 3.0 and 10.0.
 */
export function ratePlayer(stats, opts) {
  const r = ratingBreakdown(stats, opts).reduce((sum, i) => sum + i.delta, BASE_RATING);
  return Math.round(Math.max(3, Math.min(10, r)) * 10) / 10;
}

/**
 * Ratings for both sides.
 * @param rosters ESPN summary `rosters`
 * @param opts.endMinute minute the match has reached (90 at full time)
 * @param opts.score { home, away }
 * @returns {{ home: Player[], away: Player[], best: Player|null }} where Player is
 *   { id, name, short, jersey, starter, group, minutes, rating, breakdown, stats, onAt, offAt,
 *     onMin, offMin, onFor, offFor }.
 *   rating is null for players on for under 10 minutes with nothing to rate.
 */
export function playerRatings(rosters, { endMinute = 90, score = {} } = {}) {
  const out = { home: [], away: [], best: null };
  if (!Array.isArray(rosters)) return out;
  const hs = num(score.home);
  const as = num(score.away);

  rosters.forEach((team) => {
    const side = team?.homeAway === 'away' ? 'away' : 'home';
    const result = hs === as ? 'draw' : (hs > as) === (side === 'home') ? 'win' : 'loss';
    const list = team?.roster || [];
    const groupById = new Map(list.map((p) => [String(p.athlete?.id), positionGroup(p.position?.abbreviation)]));
    // Who came off for whom: the replacement's `subbedInFor`.
    const replacedBy = new Map();
    list.forEach((p) => {
      const offId = p.subbedInFor?.athlete?.id;
      if (p.subbedIn && offId) replacedBy.set(String(offId), p);
    });

    list.forEach((p) => {
      const played = p.starter || p.subbedIn;
      if (!played) return;
      const id = String(p.athlete?.id ?? '');
      const stats = readStats(p);
      const offSub = replacedBy.get(id);
      const onAt = p.starter ? 0 : playMinute(p, 'substitution');
      const offAt = offSub ? playMinute(offSub, 'substitution') : (stats.red ? playMinute(p, 'redCard') : null);
      const start = onAt ?? 0;
      const end = offAt ?? endMinute;
      const minutes = Math.max(0, end - start);
      const group = positionGroup(p.position?.abbreviation)
        || groupById.get(String(p.subbedInFor?.athlete?.id)) || 'M';
      const busy = stats.goals || stats.assists || stats.red || stats.ownGoals || stats.saves;
      out[side].push({
        id,
        name: p.athlete?.displayName || p.athlete?.fullName || '',
        short: p.athlete?.shortName || p.athlete?.displayName || '',
        jersey: p.jersey || '',
        starter: Boolean(p.starter),
        order: p.starter ? num(p.formationPlace) || 99 : 100 + (onAt ?? 0),
        group,
        minutes,
        rating: minutes < 10 && !busy ? null : ratePlayer(stats, { group, minutes, result }),
        breakdown: ratingBreakdown(stats, { group, minutes, result }),
        onMin: start,
        offMin: offAt,
        stats,
        onAt: p.starter ? null : playLabel(p, 'substitution'),
        offAt: offSub ? playLabel(offSub, 'substitution') : (stats.red ? playLabel(p, 'redCard') : ''),
        onFor: p.subbedInFor?.athlete?.displayName || '',
        offFor: offSub?.athlete?.displayName || '',
      });
    });
    out[side].sort((a, b) => a.order - b.order);
  });

  [...out.home, ...out.away].forEach((p) => {
    if (p.rating != null && (!out.best || p.rating > out.best.rating)) out.best = p;
  });
  return out;
}

/** Order a side's list by rating, highest first; unrated players last. */
export function byRating(list) {
  return [...list].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || a.order - b.order);
}

/**
 * Substitutions in time order: { key, minute, side, on: {id,name}, off: {id,name} }.
 * Read from rosters; falls back to summary keyEvents when rosters have none.
 */
export function substitutions(rosters, keyEvents, homeId, awayId) {
  const subs = [];
  (Array.isArray(rosters) ? rosters : []).forEach((team) => {
    const side = team?.homeAway === 'away' ? 'away' : 'home';
    (team?.roster || []).forEach((p) => {
      if (!p.subbedIn) return;
      const play = (p.plays || []).find((x) => x?.substitution);
      const minute = minuteLabel(play?.clock?.displayValue);
      subs.push({
        key: `${side}-${p.athlete?.id}`,
        order: minuteNumber(play?.clock?.displayValue) ?? 999,
        minute,
        side,
        on: { id: String(p.athlete?.id ?? ''), name: p.athlete?.displayName || '' },
        off: { id: String(p.subbedInFor?.athlete?.id ?? ''), name: p.subbedInFor?.athlete?.displayName || '' },
      });
    });
  });

  if (!subs.length && Array.isArray(keyEvents)) {
    keyEvents.forEach((ev, i) => {
      if (String(ev?.type?.type || '').toLowerCase() !== 'substitution') return;
      const teamId = String(ev?.team?.id ?? '');
      const side = teamId === String(homeId) ? 'home' : teamId === String(awayId) ? 'away' : null;
      const on = ev.participants?.[0]?.athlete;
      const off = ev.participants?.[1]?.athlete;
      if (!side || !on) return;
      subs.push({
        key: `${ev.id || i}-sub`,
        order: minuteNumber(ev.clock?.displayValue) ?? 999,
        minute: minuteLabel(ev.clock?.displayValue),
        side,
        on: { id: String(on.id ?? ''), name: on.displayName || '' },
        off: { id: String(off?.id ?? ''), name: off?.displayName || '' },
      });
    });
  }

  return subs.sort((a, b) => a.order - b.order);
}

/** Colour band for a rating chip. */
export function ratingBand(r) {
  if (r == null) return 'none';
  if (r >= 8) return 'great';
  if (r >= 7) return 'good';
  if (r >= 6) return 'ok';
  return 'poor';
}
