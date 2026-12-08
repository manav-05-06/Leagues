/**
 * Turns an ESPN match summary into a feed the live pitch view can animate.
 *
 * ESPN commentary gives each play's position in the frame of `play.team`:
 * x 0-100 towards the goal that team attacks, y 0-100 with y < 50 on that
 * team's right. The view uses one frame for both teams: home attacks right
 * (x = 100), away attacks left, so away positions are turned 180 degrees.
 */
import { darkCrest } from './crest.js';

const PERIOD_START = new Set(['kickoff', 'start-2nd-half', 'start-extra-time', 'start-2nd-half-extra-time', 'start-shootout']);

// ESPN goal types: "goal", "goal---header", "goal---free-kick", "own-goal", "penalty---scored".
function isGoalType(t) {
  if (t === 'goal-kick') return false;
  return t === 'goal' || t.startsWith('goal-') || t === 'own-goal' || (t.includes('penalty') && t.includes('scored'));
}

// Rows with no play: "First Half ends, ...", "Match ends, ...".
function textKind(text) {
  if (/^match ends/i.test(text)) return { kind: 'break', typeText: 'Full time' };
  if (/^first half ends/i.test(text)) return { kind: 'break', typeText: 'Half-time' };
  if (/half ends|extra time ends/i.test(text)) return { kind: 'break', typeText: 'End of half' };
  return { kind: 'info', typeText: '' };
}

/** Sorts an ESPN play type into the few kinds the view draws differently. */
export function playKind(type = '') {
  const t = String(type).toLowerCase();
  if (!t) return 'info';
  if (isGoalType(t)) return 'goal';
  if (t.includes('shot') || t.includes('attempt') || t.includes('penalty') || t.includes('woodwork')) return 'shot';
  if (t.includes('corner')) return 'corner';
  if (t.includes('foul') || t.includes('handball') || t.includes('free-kick')) return 'foul';
  if (t.includes('offside')) return 'offside';
  if (t.includes('red-card')) return 'red';
  if (t.includes('card')) return 'yellow';
  if (t.includes('substitution')) return 'sub';
  if (t.includes('delay')) return 'info';
  if (PERIOD_START.has(t) || t.startsWith('start-')) return 'kickoff';
  if (t.includes('halftime') || t.startsWith('end-') || t.includes('full-time') || t.includes('match-end')) return 'break';
  return 'info';
}

function shotOutcome(type = '') {
  const t = String(type).toLowerCase();
  if (isGoalType(t)) return 'goal';
  if (t.includes('blocked')) return 'blocked';
  if (t.includes('on-target') || t.includes('saved')) return 'saved';
  if (t.includes('woodwork')) return 'woodwork';
  return 'missed';
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function point(x, y, side) {
  const px = num(x);
  const py = num(y);
  if (px == null || py == null) return null;
  const cx = Math.max(0, Math.min(100, px));
  const cy = Math.max(0, Math.min(100, py));
  return side === 'away' ? { x: 100 - cx, y: 100 - cy } : { x: cx, y: cy };
}

const other = (side) => (side === 'home' ? 'away' : side === 'away' ? 'home' : null);

function teamInfo(comp = {}) {
  const team = comp.team || {};
  const hex = (c) => (typeof c === 'string' && /^[0-9a-f]{6}$/i.test(c.replace(/^#/, '')) ? `#${c.replace(/^#/, '')}` : null);
  return {
    id: String(team.id || comp.id || ''),
    name: team.displayName || team.name || '',
    short: team.abbreviation || team.shortDisplayName || team.name || '',
    logo: darkCrest(team.logo || team.logos?.[0]?.href || ''),
    color: hex(team.color),
    altColor: hex(team.alternateColor),
    score: comp.score ?? null,
    names: [team.displayName, team.name, team.shortDisplayName, team.location, team.abbreviation]
      .filter(Boolean)
      .map((n) => String(n).toLowerCase()),
  };
}

/** Minute of the match from ESPN's clock, counting stoppage time onwards. */
export function minuteOf(clock = {}) {
  const value = num(clock.value);
  if (value != null) return Math.floor(value / 60) + 1;
  const m = String(clock.displayValue || '').match(/(\d+)'?(?:\s*\+\s*(\d+))?/);
  if (!m) return 0;
  return Number(m[1]) + (m[2] ? Number(m[2]) : 0);
}

function matchStatus(summary) {
  const type = summary?.header?.competitions?.[0]?.status?.type || {};
  if (type.state === 'in') return 'live';
  if (type.state === 'post') return type.completed === false ? 'postponed' : 'finished';
  return 'upcoming';
}

/**
 * @returns {{
 *   status: 'live'|'finished'|'upcoming'|'postponed',
 *   statusDetail: string,
 *   home: object, away: object,
 *   events: Array<object>,
 *   hasPositions: boolean,
 * }}
 */
export function buildLiveFeed(summary) {
  const comp = summary?.header?.competitions?.[0] || {};
  const competitors = comp.competitors || [];
  const home = teamInfo(competitors.find((c) => c.homeAway === 'home') || competitors[0]);
  const away = teamInfo(competitors.find((c) => c.homeAway === 'away') || competitors[1]);

  const sideOf = (team) => {
    if (!team) return null;
    const id = team.id != null ? String(team.id) : '';
    if (id && id === home.id) return 'home';
    if (id && id === away.id) return 'away';
    const name = String(team.displayName || team.name || '').toLowerCase();
    if (!name) return null;
    if (home.names.includes(name)) return 'home';
    if (away.names.includes(name)) return 'away';
    return null;
  };

  const rows = Array.isArray(summary?.commentary) ? summary.commentary : [];
  const events = [];
  const byPlayId = new Map();

  rows.forEach((row, i) => {
    const play = row.play || null;
    const text = String(row.text || play?.text || '').trim();
    if (!text && !play) return;

    const playId = play?.id ? String(play.id) : null;
    if (playId && byPlayId.has(playId)) {
      // ESPN lists a foul twice: "Foul by X" and "Y wins a free kick".
      const prev = byPlayId.get(playId);
      if (text && !prev.texts.includes(text)) prev.texts.push(text);
      return;
    }

    const type = play?.type?.type || '';
    const fromText = play ? null : textKind(text);
    const kind = play ? playKind(type) : fromText.kind;
    const side = sideOf(play?.team);
    const clock = play?.clock || row.time || {};
    const athlete = play?.participants?.[0]?.athlete;

    const event = {
      id: playId || `c${row.sequence ?? i}`,
      seq: num(row.sequence) ?? i,
      kind,
      type,
      typeText: play?.type?.text || fromText?.typeText || '',
      period: play?.period?.number ?? null,
      // "Match ends" comes with a zero clock; keep it after the last event.
      minute: clock.displayValue ? minuteOf(clock) : (events[events.length - 1]?.minute ?? 0),
      clock: clock.displayValue || row.time?.displayValue || '',
      side,
      // Team that has the ball after this play (free kick and offside swap it).
      possession: kind === 'foul' || kind === 'offside' ? other(side) : side,
      player: athlete?.displayName || '',
      texts: text ? [text] : [],
      pos: side ? point(play?.fieldPositionX, play?.fieldPositionY, side) : null,
      end: side && (kind === 'shot' || kind === 'goal' || kind === 'offside')
        ? point(play?.fieldPosition2X, play?.fieldPosition2Y, side)
        : null,
      outcome: kind === 'shot' || kind === 'goal' ? shotOutcome(type) : null,
    };
    // Kick-offs and breaks put the ball back on the centre spot.
    if (event.kind === 'kickoff' || event.kind === 'break') event.pos = { x: 50, y: 50 };
    events.push(event);
    if (playId) byPlayId.set(playId, event);
  });

  events.sort((a, b) => a.seq - b.seq);

  const statusType = comp.status?.type || {};
  return {
    status: matchStatus(summary),
    statusDetail: statusType.shortDetail || statusType.detail || '',
    home,
    away,
    events,
    hasPositions: events.some((e) => e.pos && e.kind !== 'kickoff' && e.kind !== 'break'),
  };
}

/** x of a display-frame point measured towards the goal `side` attacks. */
export function attackingX(p, side) {
  if (!p) return null;
  return side === 'away' ? 100 - p.x : p.x;
}

const inBox = (p, side) => {
  const ax = attackingX(p, side);
  return ax != null && ax >= 83 && p.y >= 21 && p.y <= 79;
};

/**
 * What a tracker banner says about an event, e.g. "Dangerous attack".
 * Returns { label, side, tone } where tone picks the banner style.
 */
export function phaseOf(event) {
  if (!event) return { label: 'Waiting for kick-off', side: null, tone: 'quiet' };
  const { kind, possession, pos, outcome } = event;
  switch (kind) {
    case 'goal':
      return { label: 'Goal', side: event.side, tone: 'goal' };
    case 'shot': {
      const labels = { saved: 'Shot saved', blocked: 'Shot blocked', woodwork: 'Hits the woodwork', missed: 'Shot off target' };
      return { label: labels[outcome] || 'Shot', side: event.side, tone: 'shot' };
    }
    case 'corner':
      return { label: 'Corner', side: event.side, tone: 'attack' };
    case 'foul': {
      const ax = attackingX(pos, possession);
      const label = ax != null && ax >= 70 ? 'Dangerous free kick' : 'Free kick';
      return { label, side: possession, tone: ax != null && ax >= 70 ? 'attack' : 'neutral' };
    }
    case 'offside':
      return { label: 'Offside', side: event.side, tone: 'neutral' };
    case 'yellow':
      return { label: 'Yellow card', side: event.side, tone: 'card' };
    case 'red':
      return { label: 'Red card', side: event.side, tone: 'red' };
    case 'sub':
      return { label: 'Substitution', side: event.side, tone: 'neutral' };
    case 'kickoff':
      return { label: 'Kick-off', side: null, tone: 'neutral' };
    case 'break':
      return { label: event.typeText || 'Break', side: null, tone: 'quiet' };
    default: {
      if (pos && possession) {
        if (inBox(pos, possession)) return { label: 'Dangerous attack', side: possession, tone: 'attack' };
        if (attackingX(pos, possession) >= 66) return { label: 'Attack', side: possession, tone: 'attack' };
        return { label: 'In possession', side: possession, tone: 'neutral' };
      }
      return { label: event.typeText || 'Update', side: event.side, tone: 'quiet' };
    }
  }
}

const WEIGHTS = { goal: 6, saved: 3, woodwork: 3, missed: 2, blocked: 2 };

/** Attacking weight of one event for the team it favours, or null. */
export function threatOf(event) {
  switch (event.kind) {
    case 'goal':
      return { side: event.side, w: WEIGHTS.goal };
    case 'shot':
      return { side: event.side, w: WEIGHTS[event.outcome] ?? 2 };
    case 'corner':
      return { side: event.side, w: 1.5 };
    case 'offside':
      return { side: event.side, w: 0.5 };
    case 'foul': {
      const ax = attackingX(event.pos, event.possession);
      return ax != null && ax >= 66 ? { side: event.possession, w: 1 } : null;
    }
    default:
      return null;
  }
}

/**
 * Attacking momentum in 5-minute buckets, up to `untilIndex` (inclusive).
 * Each bucket is { start, home, away }.
 */
export function momentum(events, untilIndex = events.length - 1, bucket = 5) {
  const upTo = events.slice(0, untilIndex + 1);
  const lastMinute = events.reduce((m, e) => Math.max(m, e.minute || 0), 90);
  const count = Math.ceil(lastMinute / bucket);
  const out = Array.from({ length: count }, (_, i) => ({ start: i * bucket, home: 0, away: 0 }));
  upTo.forEach((e) => {
    const t = threatOf(e);
    if (!t || (t.side !== 'home' && t.side !== 'away')) return;
    const idx = Math.min(count - 1, Math.max(0, Math.floor(((e.minute || 1) - 1) / bucket)));
    out[idx][t.side] += t.w;
  });
  return out;
}

/** Score after `untilIndex`, counted from goal events (for replays). */
export function scoreAt(events, untilIndex) {
  const s = { home: 0, away: 0 };
  events.slice(0, untilIndex + 1).forEach((e) => {
    if (e.kind === 'goal' && (e.side === 'home' || e.side === 'away')) s[e.side] += 1;
  });
  return s;
}

const STAT_ROWS = [
  ['possessionPct', 'Possession', '%'],
  ['totalShots', 'Shots', ''],
  ['shotsOnTarget', 'On target', ''],
  ['wonCorners', 'Corners', ''],
  ['foulsCommitted', 'Fouls', ''],
  ['offsides', 'Offsides', ''],
  ['saves', 'Saves', ''],
  ['yellowCards', 'Yellow cards', ''],
  ['redCards', 'Red cards', ''],
];

/** Live team stats from the boxscore, home first. Empty when ESPN has none. */
export function liveStats(summary) {
  const teams = summary?.boxscore?.teams || [];
  const homeT = teams.find((t) => t.homeAway === 'home') || teams[0];
  const awayT = teams.find((t) => t.homeAway === 'away') || teams[1];
  if (!homeT?.statistics?.length || !awayT?.statistics?.length) return [];
  const get = (t, name) => {
    const s = t.statistics.find((x) => x.name === name);
    if (!s) return null;
    const v = parseFloat(s.displayValue);
    return Number.isFinite(v) ? v : null;
  };
  return STAT_ROWS.map(([key, label, unit]) => ({ key, label, unit, home: get(homeT, key), away: get(awayT, key) }))
    .filter((r) => r.home != null && r.away != null);
}
