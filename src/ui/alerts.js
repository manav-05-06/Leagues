/**
 * Match alerts for followed teams and starred matches: works out what
 * changed between two polls of today's scoreboard. Pure, so it can be tested;
 * useMatchAlerts delivers the results.
 */

import { keyMoments } from './matchCentre.js';

export const SOON_MINUTES = 15;

export const ALERT_KINDS = [
  { key: 'soon', label: 'Starting soon', hint: `${SOON_MINUTES} minutes before kick-off` },
  { key: 'kickoff', label: 'Kick-off' },
  { key: 'goals', label: 'Goals', hint: 'with the scorer' },
  { key: 'redCards', label: 'Red cards' },
  { key: 'fullTime', label: 'Full time' },
];

/** Is this match one the user wants alerts for? */
export function isWatched(match, { teamIds, matchIds }) {
  if (!match) return false;
  if (matchIds?.has(String(match.id))) return true;
  const h = String(match.homeTeamId ?? match.homeTeam?.id ?? '');
  const a = String(match.awayTeamId ?? match.awayTeam?.id ?? '');
  return Boolean((h && teamIds?.has(h)) || (a && teamIds?.has(a)));
}

const name = (t) => t?.shortName || t?.name || 'TBC';
const goals = (m, side) => {
  const n = parseInt(m?.score?.[side], 10);
  return Number.isFinite(n) ? n : 0;
};
const scoreline = (m) => `${name(m.homeTeam)} ${goals(m, 'home')}–${goals(m, 'away')} ${name(m.awayTeam)}`;
const reds = (m) => keyMoments(m.details, m.homeTeamId, m.awayTeamId).filter((x) => x.kind === 'red');

/** Latest scorer for a side from the scoreboard details: "Saka 67'" or "". */
function lastScorer(m, side) {
  const g = keyMoments(m.details, m.homeTeamId, m.awayTeamId)
    .filter((x) => ['goal', 'pen', 'og'].includes(x.kind) && x.side === side)
    .pop();
  if (!g?.player?.name) return '';
  const tag = g.kind === 'pen' ? ' (pen)' : g.kind === 'og' ? ' (og)' : '';
  return `${g.player.short || g.player.name}${tag} ${g.minute}`.trim();
}

/**
 * Alerts between two polls.
 * @param prev   previous list of matches (null on the first poll: then only "starting soon" fires)
 * @param next   current list of matches (mapEvent shape)
 * @param watch  { teamIds: Set<string>, matchIds: Set<string> }
 * @param prefs  { soon, kickoff, goals, redCards, fullTime }
 * @param now    ms timestamp
 * @param fired  Set of alert keys already sent (never repeated)
 * @returns [{ key, kind, matchId, title, body }]
 */
export function matchAlerts({ prev, next, watch, prefs, now = Date.now(), fired = new Set() }) {
  const out = [];
  const before = new Map((prev || []).map((m) => [String(m.id), m]));
  const add = (kind, key, match, title, body) => {
    if (!prefs?.[kind] || fired.has(key)) return;
    out.push({ key, kind, matchId: String(match.id), title, body });
  };

  (next || []).forEach((m) => {
    if (!isWatched(m, watch)) return;
    const id = String(m.id);
    const was = before.get(id);
    const vs = `${name(m.homeTeam)} v ${name(m.awayTeam)}`;

    if (m.status === 'upcoming' && m.kickoff) {
      const mins = (new Date(m.kickoff).getTime() - now) / 60000;
      if (mins > 0 && mins <= SOON_MINUTES) {
        add('soon', `${id}:soon`, m, `Starting soon: ${vs}`, `Kick-off in ${Math.max(1, Math.round(mins))} min · ${m.league || ''}`.replace(/ · $/, ''));
      }
    }
    if (!was) return; // the rest needs a previous poll to compare with

    if (was.status === 'upcoming' && m.status === 'live') {
      add('kickoff', `${id}:kickoff`, m, `Kick-off: ${vs}`, m.league || '');
    }

    if (was.status === 'live' && (m.status === 'live' || m.status === 'finished')) {
      ['home', 'away'].forEach((side) => {
        const now = goals(m, side);
        if (now > goals(was, side)) {
          const team = side === 'home' ? m.homeTeam : m.awayTeam;
          const scorer = lastScorer(m, side);
          add('goals', `${id}:goal:${goals(m, 'home')}-${goals(m, 'away')}:${side}`, m,
            `GOAL! ${name(team)} · ${scoreline(m)}`, [scorer, m.league].filter(Boolean).join(' · '));
        }
      });
      const r = reds(m);
      if (r.length > reds(was).length) {
        const last = r[r.length - 1];
        const team = last.side === 'home' ? m.homeTeam : last.side === 'away' ? m.awayTeam : null;
        add('redCards', `${id}:red:${r.length}`, m,
          `Red card${team ? `: ${name(team)}` : ''}`, [`${last.player?.short || last.player?.name || ''} ${last.minute}`.trim(), scoreline(m)].filter(Boolean).join(' · '));
      }
    }

    if (was.status === 'live' && m.status === 'finished') {
      add('fullTime', `${id}:ft`, m, `Full time: ${scoreline(m)}`, m.league || '');
    }
  });
  return out;
}

/** True when a watched match is live or kicks off within the next `SOON_MINUTES` + 5: poll faster then. */
export function needsFastPoll(matches, watch, now = Date.now()) {
  return (matches || []).some((m) => isWatched(m, watch) && (m.status === 'live'
    || (m.status === 'upcoming' && m.kickoff && new Date(m.kickoff).getTime() - now <= (SOON_MINUTES + 5) * 60000
      && new Date(m.kickoff).getTime() - now > -30 * 60000)));
}
