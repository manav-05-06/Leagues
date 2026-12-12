/**
 * The tracking replay's data: what happened when, the match clock, and where
 * everyone is at a moment between two frames. No React, no canvas.
 *
 * Replay time is seconds of tracked play, first half then second with no
 * break. Events carry the camera's frame number, which turns into replay time
 * by each half's first frame.
 */

const FPS = 10;

/** Each half: { period, start, end, frame } in replay seconds, frame being its first camera frame. */
export function periodsOf(meta) {
  let at = 0;
  return (meta?.periods || []).map((p) => {
    const start = at;
    at += p.duration_seconds;
    return { period: p.period, start, end: at, frame: p.start_frame };
  });
}

export function periodAt(meta, t) {
  const list = periodsOf(meta);
  return list.find((p) => t < p.end) || list[list.length - 1] || { period: 1, start: 0, end: 0, frame: 0 };
}

/** A camera frame as replay time. */
export function frameTime(meta, frame, period) {
  const p = periodsOf(meta).find((x) => x.period === period);
  return p ? p.start + (frame - p.frame) / (meta.fps || FPS) : 0;
}

const two = (n) => String(n).padStart(2, '0');

/** The clock on the scoreboard: "63:38", and "45+2:10" in added time. */
export function matchClock(meta, t) {
  const p = periodAt(meta, t);
  const s = Math.max(0, Math.floor(t - p.start + 1e-6));
  if (s >= 45 * 60) return `${p.period * 45}+${Math.floor(s / 60) - 45}:${two(s % 60)}`;
  return `${two((p.period - 1) * 45 + Math.floor(s / 60))}:${two(s % 60)}`;
}

/** The minute as it's written of a goal: 3', 45+2'. */
export function matchMinute(meta, t) {
  const p = periodAt(meta, t);
  const m = Math.floor((t - p.start) / 60) + 1;
  return m > 45 ? `${p.period * 45}+${m - 45}'` : `${(p.period - 1) * 45 + m}'`;
}

const DEFENDING = /press|pressure|^other$/;

/** Runs of events with no more than `gap` seconds between them. */
function movesOf(meta, type, gap) {
  const list = (meta?.events || []).filter((e) => e.type === type)
    .map((e) => ({ ...e, t: frameTime(meta, e.frame, e.period) }))
    .sort((a, b) => a.t - b.t);
  const moves = [];
  for (const e of list) {
    const last = moves[moves.length - 1];
    if (last && e.t - last[last.length - 1].t <= gap) last.push(e);
    else moves.push([e]);
  }
  return moves;
}

/** The side attacking in a move: most of its events that aren't about defending. */
function attackers(move) {
  const votes = {};
  move.forEach((e) => { votes[e.team_id] = (votes[e.team_id] || 0) + (DEFENDING.test(e.subtype) ? 0 : 1); });
  return Number(Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0]);
}

/**
 * Goals and shots. The data tags every touch, run and challenge in a move
 * that ended in a goal (91 "goals" in a 3–2), so each move counts once. The
 * scorer is the last of them on the ball when the player list agrees he
 * scored; otherwise the goal is the team's.
 * @returns {{ type: 'goal'|'shot', t, minute, side: 'home'|'away', playerId, player, score }[]}
 */
export function keyMoments(meta) {
  if (!meta?.home_team) return [];
  const left = new Map((meta.players || []).map((p) => [p.id, p.goal || 0]));
  const build = (type, gap) => movesOf(meta, type, gap).map((move) => {
    const team = attackers(move);
    const t = move[move.length - 1].t;
    const last = [...move].reverse().find((e) => e.subtype === 'player_possession' && e.team_id === team);
    return { type, t, minute: matchMinute(meta, t), side: team === meta.home_team.id ? 'home' : 'away', playerId: last?.player_id ?? null, player: last?.player_name || '' };
  });
  let goals = build('goal', 20);
  goals = goals.map((g) => {
    if (g.playerId != null && left.get(g.playerId) > 0) {
      left.set(g.playerId, left.get(g.playerId) - 1);
      return g;
    }
    return { ...g, playerId: null, player: '' };
  });
  const score = { home: 0, away: 0 };
  goals = goals.map((g) => {
    score[g.side] += 1;
    return { ...g, score: `${score.home}–${score.away}` };
  });
  const shots = build('shot', 8).filter((s) => !goals.some((g) => Math.abs(g.t - s.t) < 12));
  return [...goals, ...shots].sort((a, b) => a.t - b.t);
}

/** The score at a moment. */
export function scoreAt(moments, t) {
  const n = (side) => moments.filter((m) => m.type === 'goal' && m.side === side && m.t <= t).length;
  return { home: n('home'), away: n('away') };
}

/** Which way a side attacks: 1 towards +x, -1 towards -x. Sides change at half-time. */
export function attackDirection(meta, side, period) {
  const home = meta?.home_team_side?.[period - 1] === 'right_to_left' ? -1 : 1;
  return side === 'home' ? home : -home;
}

/** Metres from a side's own goal line to its defensive line. */
export function lineHeight(meta, side, period, x) {
  if (typeof x !== 'number') return null;
  return (meta.pitch_length || 105) / 2 + x * attackDirection(meta, side, period);
}

/** Index of the last frame at or before t. */
function indexAt(frames, t) {
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (frames[mid].t <= t + 1e-6) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

const tracked = (f) => f.players.length > 0;

/** The nearest tracked frames either side of t, looking one chunk each way. */
function around(chunkOf, t) {
  const c = Math.floor(t / 60);
  let before = null;
  let after = null;
  for (const n of [c, c - 1]) {
    const frames = chunkOf(n)?.frames;
    if (!frames?.length) break;
    for (let i = n === c ? indexAt(frames, t) : frames.length - 1; i >= 0 && !before; i -= 1) if (tracked(frames[i]) && frames[i].t <= t + 1e-6) before = frames[i];
    if (before) break;
  }
  for (const n of [c, c + 1]) {
    const frames = chunkOf(n)?.frames;
    if (!frames?.length) break;
    for (let i = n === c ? indexAt(frames, t) : 0; i < frames.length && !after; i += 1) if (tracked(frames[i]) && frames[i].t > t + 1e-6) after = frames[i];
    if (after) break;
  }
  return [before, after];
}

// Up to this long between frames is a flicker; longer, and play has stopped.
const FLICKER = 1;

/**
 * Where everyone is at a moment, gliding between frames.
 *
 * The cameras track nobody for over a quarter of a match (throw-ins,
 * injuries, replays). Then the players drift from where they were last seen
 * to where they're seen next, and `tracked` is false: those are estimates.
 * @param chunkOf (minute) => that minute's { frames, shapes }, or undefined
 * @returns {{ t, players: { id, x, y }[], ball: number[]|null, shape, tracked: boolean, resumes: number|null } | null}
 */
export function sampleAt(chunkOf, t) {
  const here = chunkOf(Math.floor(t / 60));
  if (!here) return null;
  let [a, b] = around(chunkOf, t);
  if (!a && !b) return { t, players: [], ball: null, shape: null, tracked: false, resumes: null };
  // Half-time: nobody walks across the pitch to the other end.
  if (a && b && a.period !== b.period) {
    if ((here.frames[indexAt(here.frames, t)]?.period ?? a.period) === a.period) b = null;
    else a = null;
  }
  const from = a || b;
  const to = b || a;
  const gap = a && b ? b.t - a.t : Infinity;
  const k = from === to ? 0 : Math.max(0, Math.min(1, (t - from.t) / (to.t - from.t)));
  const next = new Map(to.players.map((p) => [p[0], p]));
  const players = from.players.map(([id, x, y]) => {
    const n = next.get(id);
    return n ? { id, x: x + (n[1] - x) * k, y: y + (n[2] - y) * k } : { id, x, y };
  });
  const live = gap <= FLICKER || (a != null && t - a.t < 0.15);
  const ball = from.ball && to.ball ? from.ball.map((v, i) => v + (to.ball[i] - v) * k) : from.ball || to.ball || null;
  const shapes = here.shapes || [];
  const shape = live ? shapes.reduce((best, s) => (!best || Math.abs(s.second - t) < Math.abs(best.second - t) ? s : best), null) : null;
  return { t, players, ball, shape, tracked: live, resumes: !live && b ? b.t : null };
}

/** A player's speed in km/h, over the half second either side. Null when not tracked there. */
export function speedAt(chunkOf, id, t) {
  const a = sampleAt(chunkOf, Math.max(0, t - 0.5));
  const b = sampleAt(chunkOf, t + 0.5);
  if (!a?.tracked || !b?.tracked) return null;
  const p = a.players.find((x) => x.id === id);
  const q = b.players.find((x) => x.id === id);
  if (!p || !q || b.t <= a.t) return null;
  const v = (Math.hypot(q.x - p.x, q.y - p.y) / (b.t - a.t)) * 3.6;
  // Faster than anyone runs: the cameras swapped two players.
  return v > 40 ? null : v;
}

/** The kit colour as [r, g, b]. */
export function rgb(hex) {
  let s = String(hex || '').replace('#', '');
  if (s.length === 3) s = [...s].map((c) => c + c).join('');
  const n = /^[0-9a-f]{6}$/i.test(s) ? parseInt(s, 16) : 0x888888;
  return [n >> 16, (n >> 8) & 255, n & 255];
}
export const rgba = (hex, a) => `rgba(${rgb(hex).join(', ')}, ${a})`;
const luminance = (hex) => { const [r, g, b] = rgb(hex); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };

/** A team's colour for lines and labels on the dark page: navy kits use their number's colour. */
export function teamInk(team) {
  const kit = team?.jersey_color || '#888888';
  if (luminance(kit) > 0.22) return kit;
  return luminance(team?.number_color || '#ffffff') > 0.22 ? team?.number_color || '#ffffff' : '#ffffff';
}
