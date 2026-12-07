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
