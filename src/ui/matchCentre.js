/**
 * Data helpers for the match popup (match centre): key moments, scorers and
 * stats, from ESPN's scoreboard `details` or summary `keyEvents`.
 */

/** ESPN minute text to the site's style: "90'+5'" -> "90+5'", "Halftime" -> "HT". */
export function formatMinute(text) {
  const s = String(text ?? '').trim();
  if (!s) return '';
  if (/^half\s*-?time$/i.test(s) || s === 'HT') return 'HT';
  if (/^full\s*-?time$/i.test(s) || s === 'FT') return 'FT';
  const m = s.match(/^(\d+)'?\s*(?:\+\s*(\d+)'?)?$/);
  if (!m) return s;
  return m[2] ? `${m[1]}+${m[2]}'` : `${m[1]}'`;
}

function athleteOf(ev, index = 0) {
  const p = ev?.participants?.[index]?.athlete || ev?.athletesInvolved?.[index];
  if (!p) return null;
  return {
    id: p.id != null ? String(p.id) : null,
    name: p.displayName || p.fullName || p.shortName || '',
    short: p.shortName || p.displayName || '',
  };
}

function momentKind(ev) {
  const type = String(ev?.type?.type || ev?.type?.text || '').toLowerCase();
  if (ev?.scoringPlay || type === 'goal' || type.startsWith('goal-') || type === 'own-goal' || type.includes('scored')) {
    if (ev?.ownGoal || type.includes('own')) return 'og';
    if (ev?.penaltyKick || type.includes('penalty')) return 'pen';
    return 'goal';
  }
  if (ev?.redCard || type.includes('red')) return 'red';
  if (ev?.yellowCard || type.includes('yellow')) return 'yellow';
  return null;
}

/**
 * Goals and cards in time order. Each moment:
 * { key, minute, side: 'home'|'away'|null, kind: 'goal'|'og'|'pen'|'yellow'|'red', player, assist }
 */
export function keyMoments(details, homeId, awayId) {
  if (!Array.isArray(details)) return [];
  const home = homeId != null ? String(homeId) : '';
  const away = awayId != null ? String(awayId) : '';
  return details
    .map((ev, i) => {
      const kind = momentKind(ev);
      if (!kind) return null;
      const teamId = ev?.team?.id != null ? String(ev.team.id) : '';
      const side = teamId && teamId === home ? 'home' : teamId && teamId === away ? 'away' : null;
      const isGoal = kind === 'goal' || kind === 'pen' || kind === 'og';
      return {
        key: `${ev?.id || i}-${kind}`,
        order: Number(ev?.clock?.value) || 0,
        minute: formatMinute(ev?.clock?.displayValue),
        side,
        kind,
        player: athleteOf(ev, 0),
        assist: isGoal && kind !== 'og' ? athleteOf(ev, 1) : null,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.order - b.order);
}

/**
 * Scorers per team for the header, grouped by player:
 * { home: [{ name, minutes: ["9'", "90+5'"] }], away: [...] }.
 * Minutes get " pen" or " og" after them.
 */
export function scorersBySide(moments) {
  const out = { home: [], away: [] };
  moments.forEach((m) => {
    if (!['goal', 'pen', 'og'].includes(m.kind) || !out[m.side]) return;
    const name = m.player?.short || m.player?.name || 'Unknown';
    const tag = m.kind === 'pen' ? ' pen' : m.kind === 'og' ? ' og' : '';
    const list = out[m.side];
    const row = list.find((r) => r.name === name);
    const minute = `${m.minute}${tag}`;
    if (row) row.minutes.push(minute);
    else list.push({ name, minutes: [minute] });
  });
  return out;
}

/** Red cards per side, for the header. */
export function redCards(moments) {
  return moments.reduce((acc, m) => {
    if (m.kind === 'red' && acc[m.side] != null) acc[m.side] += 1;
    return acc;
  }, { home: 0, away: 0 });
}

// [ESPN name, label, format, made from [accurate, total] when both exist]
const KEY_STATS = [
  ['possessionPct', 'Possession', 'pct-whole'],
  ['totalShots', 'Shots'],
  ['shotsOnTarget', 'Shots on target'],
  ['wonCorners', 'Corners'],
  ['saves', 'Saves'],
  ['foulsCommitted', 'Fouls'],
  ['offsides', 'Offsides'],
  ['yellowCards', 'Yellow cards'],
  ['redCards', 'Red cards'],
];
const MORE_STATS = [
  ['totalPasses', 'Passes'],
  ['passPct', 'Pass accuracy', 'ratio', ['accuratePasses', 'totalPasses']],
  ['totalCrosses', 'Crosses'],
  ['crossPct', 'Cross accuracy', 'ratio', ['accurateCrosses', 'totalCrosses']],
  ['totalLongBalls', 'Long balls'],
  ['longballPct', 'Long ball accuracy', 'ratio', ['accurateLongBalls', 'totalLongBalls']],
  ['blockedShots', 'Blocked shots'],
  ['totalTackles', 'Tackles'],
  ['tacklePct', 'Tackles won', 'ratio', ['effectiveTackles', 'totalTackles']],
  ['interceptions', 'Interceptions'],
  ['totalClearance', 'Clearances'],
  ['penaltyKickGoals', 'Penalties scored'],
];

function readStats(team) {
  const map = {};
  (team?.statistics || []).forEach((s) => {
    const v = parseFloat(s.displayValue ?? s.value);
    if (s.name && Number.isFinite(v)) map[s.name] = v;
  });
  return map;
}

function build(rows, h, a) {
  return rows
    .map(([name, label, format, parts]) => {
      let hv = h[name];
      let av = a[name];
      let isPct = format === 'pct-whole';
      if (format === 'ratio') {
        isPct = true;
        // Exact percentage from the counts; ESPN rounds the ratio to one decimal.
        const calc = (m) => (parts && m[parts[1]] > 0 ? (m[parts[0]] / m[parts[1]]) * 100 : m[name] != null ? m[name] * 100 : null);
        hv = calc(h);
        av = calc(a);
      }
      if (hv == null || av == null) return null;
      const text = (v) => (isPct ? `${Math.round(v)}%` : String(Math.round(v * 10) / 10));
      return { name, label, home: hv, away: av, homeText: text(hv), awayText: text(av), isPct };
    })
    .filter(Boolean);
}

/** Team stats, home first: { key: [...], more: [...] }. Empty lists when ESPN has none. */
export function matchStats(boxscore) {
  const teams = boxscore?.teams || [];
  const homeT = teams.find((t) => t.homeAway === 'home') || teams[0];
  const awayT = teams.find((t) => t.homeAway === 'away') || teams[1];
  const h = readStats(homeT);
  const a = readStats(awayT);
  if (!Object.keys(h).length || !Object.keys(a).length) return { key: [], more: [] };
  return { key: build(KEY_STATS, h, a), more: build(MORE_STATS, h, a) };
}

/** Bar split for a stat row: the home share in percent (50 when both are 0). */
export function homeShare(row) {
  if (row.isPct && row.name === 'possessionPct') return Math.max(0, Math.min(100, row.home));
  const total = row.home + row.away;
  return total > 0 ? (row.home / total) * 100 : 50;
}

/** "Total Shots" -> "Total shots" (ESPN labels are Title Case). */
export function sentenceCase(text) {
  const s = String(text ?? '').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '';
}

const LEADER_ORDER = ['goalsLeaders', 'assistsLeaders', 'saves', 'accuratePasses', 'totalShots'];

function headshotFor(leaders, id) {
  if (!id || !Array.isArray(leaders)) return '';
  for (const t of leaders) {
    for (const c of t.leaders || []) {
      for (const l of c.leaders || []) {
        if (String(l.athlete?.id) === String(id) && l.athlete?.headshot?.href) return l.athlete.headshot.href;
      }
    }
  }
  return '';
}

/**
 * Top performer of a finished match. Goal scorers come first (winning side
 * preferred, most goals, then the latest goal); otherwise ESPN's leaders.
 * The rating is made up for fun.
 * @returns {{ id, teamId, name, team, reason, image, rating } | null}
 */
export function topPerformer({ moments = [], leaders = [], home = {}, away = {}, score = {} }) {
  const hs = Number(score.home) || 0;
  const as = Number(score.away) || 0;
  const winner = hs > as ? 'home' : as > hs ? 'away' : null;

  const scorers = new Map();
  moments.forEach((m) => {
    if ((m.kind !== 'goal' && m.kind !== 'pen') || !m.player?.name || !m.side) return;
    const key = m.player.id || m.player.name;
    const row = scorers.get(key) || { player: m.player, side: m.side, goals: 0, last: 0, minute: '' };
    row.goals += 1;
    if (m.order >= row.last) { row.last = m.order; row.minute = m.minute; }
    scorers.set(key, row);
  });
  const ranked = [...scorers.values()].sort((a, b) =>
    (b.side === winner) - (a.side === winner) || b.goals - a.goals || b.last - a.last);
  if (ranked.length) {
    const s = ranked[0];
    const team = s.side === 'home' ? home : away;
    return {
      id: s.player.id,
      teamId: team.id,
      name: s.player.name,
      team: team.name,
      reason: s.goals > 1 ? `${s.goals} goals` : `Goal ${s.minute}`,
      image: headshotFor(leaders, s.player.id),
      rating: Math.min(9.9, 7.9 + s.goals * 0.7 + (s.side === winner ? 0.3 : 0)).toFixed(1),
    };
  }

  if (!Array.isArray(leaders)) return null;
  for (const name of LEADER_ORDER) {
    let best = null;
    leaders.forEach((t) => {
      const cat = t.leaders?.find((c) => c.name === name);
      const l = cat?.leaders?.[0];
      if (!l) return;
      const val = parseFloat(l.mainStat?.value ?? l.value ?? l.displayValue ?? 0);
      if (val > 0 && (!best || val > best.val)) {
        best = {
          id: l.athlete?.id,
          teamId: t.team?.id,
          name: l.athlete?.displayName || l.athlete?.shortName,
          team: t.team?.displayName,
          val,
          reason: `${val} ${String(cat.displayName || '').toLowerCase()}`,
          image: l.athlete?.headshot?.href || '',
        };
      }
    });
    if (best) {
      const { val, ...rest } = best;
      return { ...rest, rating: Math.min(9.9, 8.2 + val * 0.4).toFixed(1) };
    }
  }
  return null;
}

/** ESPN season-leader value "Matches: 12, Goals: 6" -> "6 in 12"; other values unchanged. */
export function leaderValue(text) {
  const s = String(text ?? '');
  const m = s.match(/^Matches:\s*(\d+),\s*[A-Za-z ]+:\s*(\d+)$/);
  return m ? `${m[2]} in ${m[1]}` : s;
}
