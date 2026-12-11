/**
 * More from the ESPN match summary for the match popup: recent form,
 * match facts (venue, attendance, TV) and line-ups.
 */

import { positionGroup } from './playerRatings.js';

const n = (v) => {
  const x = parseInt(v, 10);
  return Number.isFinite(x) ? x : null;
};

/**
 * Last five results per team from `lastFiveGames`, oldest first.
 * { [teamId]: [{ id, result: 'W'|'D'|'L', score: '1–0', venue: 'H'|'A', opponent, opponentShort, date }] }
 * The score is from that team's side.
 */
export function recentForm(lastFiveGames) {
  const out = {};
  (Array.isArray(lastFiveGames) ? lastFiveGames : []).forEach((t) => {
    const teamId = String(t?.team?.id ?? '');
    if (!teamId) return;
    out[teamId] = (t.events || [])
      .filter((e) => ['W', 'D', 'L'].includes(e?.gameResult))
      .map((e) => {
        const isHome = String(e.homeTeamId) === teamId;
        const us = n(isHome ? e.homeTeamScore : e.awayTeamScore);
        const them = n(isHome ? e.awayTeamScore : e.homeTeamScore);
        return {
          id: String(e.id ?? ''),
          result: e.gameResult,
          score: us != null && them != null ? `${us}–${them}` : '',
          venue: isHome ? 'H' : 'A',
          opponent: e.opponent?.displayName || '',
          opponentShort: e.opponent?.abbreviation || e.opponent?.displayName || '',
          date: e.gameDate || '',
        };
      })
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  });
  return out;
}

/** "W 1–0 at Liverpool, 1 Nov" for a form pill's label. */
export function formLabel(g) {
  const word = { W: 'Won', D: 'Drew', L: 'Lost' }[g.result] || g.result;
  const where = g.venue === 'H' ? 'v' : 'at';
  const date = g.date ? new Date(g.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
  return `${word} ${g.score} ${where} ${g.opponent}${date ? `, ${date}` : ''}`.replace(/\s+/g, ' ').trim();
}

/**
 * Match facts: { venue, city, attendance, tv: [{ name, region }] }.
 * ESPN's TV listings are mostly for the US, so each carries its region.
 */
export function matchFacts(summary) {
  const v = summary?.gameInfo?.venue;
  const seen = new Set();
  const tv = [];
  (summary?.broadcasts || []).forEach((b) => {
    const name = b?.media?.shortName || b?.media?.name || b?.media?.callLetters;
    if (!name || seen.has(name)) return;
    seen.add(name);
    tv.push({ name: b.media.name || name, region: String(b.region || '').toUpperCase() });
  });
  const attendance = Number(summary?.gameInfo?.attendance) || 0;
  return {
    venue: v?.fullName || '',
    city: [v?.address?.city, v?.address?.country].filter(Boolean).join(', '),
    attendance: attendance > 0 ? attendance : null,
    tv,
  };
}

const GROUP_ORDER = ['G', 'D', 'M', 'F'];
export const GROUP_LABEL = { G: 'Goalkeeper', D: 'Defenders', M: 'Midfielders', F: 'Forwards' };

/**
 * Line-ups per side from `rosters`:
 * { home: { formation, groups: [{ key, label, players }], bench: [...] }, away: ... }
 * Each player: { id, name, short, jersey, subbedIn }. null for a side with no starters.
 */
export function lineups(rosters) {
  const out = { home: null, away: null };
  (Array.isArray(rosters) ? rosters : []).forEach((team) => {
    const side = team?.homeAway === 'away' ? 'away' : 'home';
    const list = team?.roster || [];
    const starters = list.filter((p) => p.starter);
    if (!starters.length) return;
    const player = (p) => ({
      id: String(p.athlete?.id ?? ''),
      name: p.athlete?.displayName || '',
      short: p.athlete?.shortName || p.athlete?.displayName || '',
      jersey: p.jersey || '',
      subbedIn: Boolean(p.subbedIn),
    });
    const byGroup = {};
    starters
      .slice()
      .sort((a, b) => (n(a.formationPlace) ?? 99) - (n(b.formationPlace) ?? 99))
      .forEach((p) => {
        const g = positionGroup(p.position?.abbreviation) || 'M';
        (byGroup[g] = byGroup[g] || []).push(player(p));
      });
    out[side] = {
      formation: team.formation || '',
      groups: GROUP_ORDER.filter((g) => byGroup[g]).map((g) => ({ key: g, label: GROUP_LABEL[g], players: byGroup[g] })),
      bench: list.filter((p) => !p.starter).map(player),
    };
  });
  return out;
}

/** "2025-26 English Premier League" -> "English Premier League". */
export function competitionName(text) {
  return String(text || '').replace(/^\d{4}(?:[-/]\d{2,4})?\s+/, '').trim();
}

/**
 * Head-to-head from `seasonseries` (ESPN's last meetings, newest first),
 * counted from the point of view of this match's two teams.
 * @returns {{ games: { id, date, competition, home, away, winnerId }[],
 *   wins: { [teamId]: number }, draws: number, goals: { [teamId]: number } } | null}
 *   home/away of a game: { id, name, short, score }
 */
export function headToHead(seasonseries, homeId, awayId) {
  const list = Array.isArray(seasonseries) ? seasonseries : [];
  const series = list.find((s) => s?.type === 'head-to-head') || list[0];
  const ids = [String(homeId ?? ''), String(awayId ?? '')];
  const games = (series?.events || [])
    .filter((e) => e?.statusType?.completed !== false && (e?.status === 'post' || e?.statusType?.state === 'post'))
    .map((e) => {
      const side = (key) => {
        const c = (e.competitors || []).find((x) => x?.homeAway === key);
        if (!c?.team?.id) return null;
        return {
          id: String(c.team.id),
          name: c.team.displayName || c.team.name || '',
          short: c.team.abbreviation || c.team.displayName || '',
          score: n(c.score),
          winner: c.winner === true,
        };
      };
      const home = side('home');
      const away = side('away');
      if (!home || !away || home.score == null || away.score == null) return null;
      if (!ids.includes(home.id) || !ids.includes(away.id)) return null;
      // ESPN marks the shoot-out winner even when the score is level.
      let winnerId = null;
      if (home.winner || away.winner) winnerId = home.winner ? home.id : away.id;
      else if (home.score !== away.score) winnerId = home.score > away.score ? home.id : away.id;
      return {
        id: String(e.id ?? ''),
        date: e.date || '',
        competition: competitionName(e.competitionName),
        home: { id: home.id, name: home.name, short: home.short, score: home.score },
        away: { id: away.id, name: away.name, short: away.short, score: away.score },
        winnerId,
      };
    })
    .filter(Boolean)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  if (!games.length) return null;

  const wins = { [ids[0]]: 0, [ids[1]]: 0 };
  const goals = { [ids[0]]: 0, [ids[1]]: 0 };
  let draws = 0;
  games.forEach((g) => {
    if (g.winnerId) wins[g.winnerId] += 1;
    else draws += 1;
    goals[g.home.id] += g.home.score;
    goals[g.away.id] += g.away.score;
  });
  return { games, wins, draws, goals };
}

/**
 * Where the two teams of a match stand in their league table. Teams close
 * together (ranks at most 4 apart) get the run of rows between them, one
 * either side; teams far apart get their own rows with a gap between.
 * @param groups  standings groups ({ entries }); the group holding both teams is used
 * @returns {{ rows: [{ ...entry, side: 'home'|'away'|null, gapBefore }], pointsGap } | null}
 */
export function matchTableRows(groups, homeId, awayId) {
  const h = String(homeId);
  const a = String(awayId);
  for (const g of groups || []) {
    const list = (g.entries || []).slice().sort((x, y) => (x.rank ?? 99) - (y.rank ?? 99));
    const hi = list.findIndex((e) => String(e.team?.id) === h);
    const ai = list.findIndex((e) => String(e.team?.id) === a);
    if (hi < 0 || ai < 0) continue;
    const side = (e) => (String(e.team?.id) === h ? 'home' : String(e.team?.id) === a ? 'away' : null);
    const lo = Math.min(hi, ai);
    const top = Math.max(hi, ai);
    const picked = top - lo <= 4
      ? list.slice(Math.max(0, lo - 1), Math.min(list.length, top + 2))
      : [list[lo], list[top]];
    const rows = picked.map((e, i) => ({
      ...e,
      side: side(e),
      gapBefore: i > 0 && list.indexOf(e) - list.indexOf(picked[i - 1]) > 1,
    }));
    const pts = (i) => Number(list[i].stats?.points);
    const pointsGap = Number.isFinite(pts(hi)) && Number.isFinite(pts(ai)) ? Math.abs(pts(hi) - pts(ai)) : null;
    return { rows, pointsGap };
  }
  return null;
}
