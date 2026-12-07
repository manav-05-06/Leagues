/**
 * Reads ESPN's minute-by-minute `commentary` for the match popup:
 * when each player's rating moved, and the momentum chart.
 *
 * Commentary plays carry names, not ids: teams by display name and players
 * by athlete display name, so we match names against the line-ups.
 */

import { minuteNumber, weightFor } from './playerRatings.js';

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

function playType(t = '') {
  const s = String(t).toLowerCase();
  if (s === 'own-goal') return 'ownGoal';
  if (s === 'goal' || s.startsWith('goal-') || (s.includes('penalty') && s.includes('scored'))) return 'goal';
  if (s === 'shot-on-target' || s.includes('saved')) return 'onTarget';
  if (s.includes('woodwork')) return 'woodwork';
  if (s.startsWith('shot') || s.includes('attempt') || (s.includes('penalty') && s.includes('missed'))) return 'offTarget';
  if (s.startsWith('corner')) return 'corner';
  if (s === 'foul' || s === 'handball') return 'foul';
  if (s === 'offside') return 'offside';
  if (s.includes('red-card')) return 'red';
  if (s.includes('yellow-card')) return 'yellow';
  return null;
}

/**
 * Plays we use, once each (ESPN repeats a foul as two rows), in order:
 * { id, kind, period, minute, chartMinute, label, team, players: [name, ...] }.
 * `minute` is a number on one timeline (first-half stoppage stays below 45);
 * `chartMinute` also folds stoppage time into its half's last block.
 */
export function commentaryPlays(commentary) {
  const seen = new Set();
  const out = [];
  (Array.isArray(commentary) ? commentary : []).forEach((row, i) => {
    const play = row?.play;
    const kind = playType(play?.type?.type);
    if (!kind) return;
    const id = String(play.id ?? `row-${i}`);
    if (seen.has(id)) return;
    seen.add(id);
    const text = play.clock?.displayValue || row.time?.displayValue || '';
    const period = Number(play.period?.number) || 1;
    const raw = minuteNumber(text) ?? 0;
    // One timeline: first-half stoppage stays before a half-time sub at 45'.
    const minute = period === 1 ? Math.min(raw, 44.9) : raw;
    // For the chart, stoppage time joins the last block of its half.
    const caps = { 1: [0, 44.9], 2: [45, 89.9], 3: [90, 104.9], 4: [105, 119.9] };
    const [lo, hi] = caps[period] || [0, 119.9];
    const chartMinute = Math.max(lo, Math.min(raw, hi));
    const m = String(text).match(/(\d+)'?\s*(?:\+\s*(\d+))?/);
    out.push({
      id,
      kind,
      period,
      minute,
      chartMinute,
      order: (Number(row.sequence) || i),
      label: m ? (m[2] ? `${m[1]}+${m[2]}'` : `${m[1]}'`) : '',
      team: play.team?.displayName || '',
      players: (play.participants || []).map((p) => p?.athlete?.displayName).filter(Boolean),
    });
  });
  return out.sort((a, b) => a.order - b.order);
}

/**
 * When each player's rating moved: Map playerId -> [{ key, minute, label, delta }],
 * keys as in ratingBreakdown. Saves go to the keeper facing a shot on target;
 * goals conceded to the keeper and defenders on the pitch at the time.
 * @param ratings result of playerRatings()
 */
export function ratingEvents(plays, ratings) {
  const out = new Map();
  const all = [...(ratings?.home || []).map((p) => ({ ...p, side: 'home' })), ...(ratings?.away || []).map((p) => ({ ...p, side: 'away' }))];
  const byName = new Map();
  all.forEach((p) => { byName.set(norm(p.name), p); });
  const onPitch = (side, minute) => all.filter((p) => p.side === side
    && minute >= (p.onMin ?? 0) && (p.offMin == null || minute < p.offMin));
  const push = (p, key, play) => {
    if (!p) return;
    const delta = weightFor(key, p.group);
    if (!delta) return;
    if (!out.has(p.id)) out.set(p.id, []);
    out.get(p.id).push({ key, minute: play.minute, label: play.label, delta });
  };

  plays.forEach((play) => {
    const [first, second] = play.players.map((n) => byName.get(norm(n)));
    const other = first ? (first.side === 'home' ? 'away' : 'home') : null;
    switch (play.kind) {
      case 'goal':
        push(first, 'goal', play);
        push(second, 'assist', play);
        if (other) onPitch(other, play.minute).forEach((p) => push(p, 'conceded', play));
        break;
      case 'ownGoal':
        push(first, 'ownGoal', play);
        break;
      case 'onTarget':
        push(first, 'onTarget', play);
        if (other) onPitch(other, play.minute).filter((p) => p.group === 'G').forEach((p) => push(p, 'save', play));
        break;
      case 'offTarget':
      case 'woodwork':
        push(first, 'offTarget', play);
        break;
      case 'foul':
        push(first, 'foul', play);
        push(second, 'fouled', play);
        break;
      case 'offside':
      case 'yellow':
      case 'red':
        push(first, play.kind, play);
        break;
      default:
    }
  });
  return out;
}

/** Sum of a player's rating changes from `from` minute on (for "last 10 minutes"). */
export function recentChange(events, from) {
  if (!events?.length) return 0;
  return Math.round(events.filter((e) => e.minute >= from).reduce((s, e) => s + e.delta, 0) * 10) / 10;
}

// Momentum weights: how dangerous a play is.
const THREAT = { goal: 2, onTarget: 2, woodwork: 1.5, offTarget: 1, corner: 0.5 };
export const MOMENTUM_NOTE = 'Attacking pressure per 5 minutes: shots on target and goals count 2, hitting the woodwork 1.5, other shots 1, corners 0.5.';

/**
 * Attacking pressure per 5-minute block, from shots and corners.
 * [{ from, to, label, home, away, homeGoals, awayGoals }] covering 0–90
 * (and extra time when played). Half-time sits between blocks 9 and 10.
 */
export function momentum(plays, homeName, awayName) {
  const h = norm(homeName);
  const a = norm(awayName);
  const sideOf = (team) => {
    const t = norm(team);
    if (!t) return null;
    if (t === h || h.includes(t) || t.includes(h)) return 'home';
    if (t === a || a.includes(t) || t.includes(a)) return 'away';
    return null;
  };
  const extra = plays.some((p) => p.period >= 3);
  const end = extra ? 120 : 90;
  const blocks = [];
  for (let from = 0; from < end; from += 5) {
    blocks.push({ from, to: from + 5, home: 0, away: 0, homeGoals: 0, awayGoals: 0, homeShots: 0, awayShots: 0 });
  }
  plays.forEach((p) => {
    const w = THREAT[p.kind];
    if (!w) return;
    const side = sideOf(p.team);
    if (!side) return;
    const idx = Math.max(0, Math.min(blocks.length - 1, Math.floor(p.chartMinute / 5)));
    const b = blocks[idx];
    b[side] += w;
    if (p.kind !== 'corner') b[`${side}Shots`] += 1;
    if (p.kind === 'goal') b[`${side}Goals`] += 1;
  });
  return blocks;
}
