/**
 * Shots from the analytics API, as words and as paths on a 3D pitch.
 *
 * Scene frame, in metres: the goal line is z = 0 with the goal's centre at x = 0,
 * the pitch runs towards +z, and y is height. Looking at the goal from the pitch,
 * +x is to the right. Every shot is drawn attacking this one goal, as on the 2D maps.
 */

export const PITCH = { length: 105, width: 68 };
export const GOAL = { width: 7.32, height: 2.44 };
const HALF_GOAL = GOAL.width / 2;

/** Official "on target": goals and saves. Blocked shots and the woodwork don't count. */
export const isOnTarget = (shot) => ['goal', 'saved'].includes((shot?.outcome || '').toLowerCase());

const OUTCOME = {
  goal: 'Goal', saved: 'Saved', blocked: 'Blocked', off_target: 'Missed', missed: 'Missed', woodwork: 'Hit woodwork',
};
export const formatOutcome = (outcome) => (outcome ? OUTCOME[outcome.toLowerCase()] || outcome : 'Shot');

const toX = (y) => ((50 - y) / 100) * PITCH.width;
const toZ = (x) => Math.max(0, ((100 - x) / 100) * PITCH.length);

/**
 * How high the ball was when it stopped or crossed the line. The feed only has
 * words ("top corner", "too high"), so this is an estimate.
 */
function endHeight(shot, x) {
  const outcome = (shot.outcome || '').toLowerCase();
  if (outcome === 'blocked') return 0.7;
  const inFrame = Math.abs(x) <= HALF_GOAL;
  if (outcome === 'woodwork') return inFrame && Math.abs(x) < HALF_GOAL - 0.4 ? GOAL.height : 1.2;
  if (outcome !== 'goal' && outcome !== 'saved') {
    // A miss between the posts can only have gone over.
    return shot.height === 'high' || inFrame ? 3.4 : 0.9;
  }
  return { top: 2.05, middle: 1.15, bottom: 0.3 }[shot.height] ?? 1;
}

/**
 * @param {object} shot from the analytics API (x, y, end_x, end_y, goal_y in 0–100)
 * @param {{ toGoalLine?: boolean }} opts toGoalLine: carry a saved shot on to where
 *   it was heading in the goal, instead of stopping at the keeper
 * @returns {{ from: number[], mid: number[], to: number[] }} [x, y, z] points; mid is the curve's control point
 */
export function shotPath(shot, { toGoalLine = false } = {}) {
  const outcome = (shot.outcome || '').toLowerCase();
  const from = [toX(shot.y), shot.body_part === 'header' ? 1.9 : 0.11, toZ(shot.x)];
  const stopsEarly = outcome === 'blocked' || (outcome === 'saved' && !toGoalLine);

  let to;
  if (stopsEarly && shot.end_x != null && shot.end_y != null) {
    to = [toX(shot.end_y), 0, toZ(shot.end_x)];
  } else {
    let x = toX(shot.goal_y ?? shot.end_y ?? 50);
    // A goal or a save was inside the posts, whatever the rounding says.
    if (isOnTarget(shot)) x = Math.max(-HALF_GOAL + 0.15, Math.min(HALF_GOAL - 0.15, x));
    to = [x, 0, 0];
  }
  to[1] = endHeight(shot, to[0]);

  const dist = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const mid = [(from[0] + to[0]) / 2, Math.max(from[1], to[1]) + Math.min(2, dist * 0.04), (from[2] + to[2]) / 2];
  return { from, mid, to };
}
