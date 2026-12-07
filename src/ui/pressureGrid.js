/**
 * Where each team built pressure, for the 3D pitch: the pitch cut into a
 * grid of zones, each holding the attacking weight (liveFeed's threatOf)
 * of the plays made there, per team, up to a point in the match.
 *
 * Positions are liveFeed's display frame: x 0–100 with home attacking
 * right (x = 100), y 0–100.
 */

import { threatOf } from './liveFeed.js';

export const GRID_COLS = 12;
export const GRID_ROWS = 8;

/**
 * @returns {Array<{ col, row, side, weight, shots, goals, corners, other }>}
 *   one entry per zone and team that has any weight, plus `max` weight.
 */
export function pressureGrid(events, untilIndex = events.length - 1, cols = GRID_COLS, rows = GRID_ROWS) {
  const cells = new Map();
  (events || []).slice(0, untilIndex + 1).forEach((e) => {
    const t = threatOf(e);
    if (!t || (t.side !== 'home' && t.side !== 'away') || !e.pos) return;
    const col = Math.min(cols - 1, Math.max(0, Math.floor((e.pos.x / 100) * cols)));
    const row = Math.min(rows - 1, Math.max(0, Math.floor((e.pos.y / 100) * rows)));
    const key = `${t.side}:${col}:${row}`;
    const c = cells.get(key) || { col, row, side: t.side, weight: 0, shots: 0, goals: 0, corners: 0, other: 0 };
    c.weight += t.w;
    if (e.kind === 'goal') c.goals += 1;
    else if (e.kind === 'shot') c.shots += 1;
    else if (e.kind === 'corner') c.corners += 1;
    else c.other += 1;
    cells.set(key, c);
  });
  const list = [...cells.values()];
  return { cells: list, max: list.reduce((m, c) => Math.max(m, c.weight), 0) };
}

/** "2 shots, 1 goal, 1 corner" for a zone's tooltip. */
export function describeCell(c) {
  const bits = [];
  const add = (n, one, many) => { if (n) bits.push(`${n} ${n === 1 ? one : many}`); };
  add(c.goals, 'goal', 'goals');
  add(c.shots, 'shot', 'shots');
  add(c.corners, 'corner', 'corners');
  add(c.other, 'other attack', 'other attacks');
  return bits.join(', ');
}
