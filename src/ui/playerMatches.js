/**
 * The player page's recent matches and career path, from ESPN:
 *   core athletes/{id}/eventlog        the matches played lately, every competition, oldest first
 *   site all/scoreboard/{event}        one match: teams, score, date
 *   core .../roster/{id}/statistics/0  the player's own numbers in that match
 *   site athletes/{id}/bio             the teams played for, with years
 */
import { statNumbers, competitionName } from './playerCareer.js';
import { teamMatch } from './teamPage.js';
import { darkCrest } from './crest.js';

const EVENT_REF = /\/leagues\/([^/]+)\/events\/(\d+)/;

/**
 * The last matches a player appeared in, newest first (ESPN repeats some).
 * @returns {{ slug: string, eventId: string, teamId: string }[]}
 */
export function parseEventLog(json, max = 8) {
  const seen = new Set();
  const out = [];
  for (const item of [...(json?.events?.items || [])].reverse()) {
    const m = String(item?.event?.$ref || '').match(EVENT_REF);
    if (!m || !item.teamId || item.played === false || seen.has(m[2])) continue;
    seen.add(m[2]);
    out.push({ slug: m[1], eventId: m[2], teamId: String(item.teamId) });
    if (out.length === max) break;
  }
  return out;
}

/** Minutes played, or null: ESPN sends 0 where it has no record. */
function minutesOf(stats) {
  for (const c of stats?.splits?.categories || []) {
    const s = (c?.stats || []).find((x) => x?.name === 'minutes');
    if (s) return Number(s.value) > 0 ? Math.round(Number(s.value)) : null;
  }
  return null;
}

/**
 * One finished match from the player's side: the team page's match
 * (opponent, score, outcome) with the player's numbers. Null when it isn't
 * over or the team isn't in it. numbers is null when ESPN has none.
 */
export function playerMatch(ref, event, stats) {
  const m = teamMatch(event, ref.teamId);
  if (!m || m.state !== 'post' || !m.date) return null;
  const numbers = stats ? { ...statNumbers(stats), minutes: minutesOf(stats) } : null;
  return { ...m, competition: competitionName(ref.slug), numbers };
}

/** "2 goals, 1 assist" etc. for a match: the numbers worth saying, as { key, label, value }. */
export function matchHighlights(numbers, isKeeper) {
  if (!numbers) return [];
  const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  const out = [];
  if (isKeeper) {
    if (numbers.conceded === 0 && numbers.minutes >= 60) out.push({ key: 'cleanSheet', label: 'Clean sheet' });
    if (numbers.saves != null) out.push({ key: 'saves', label: many(numbers.saves, 'save', 'saves') });
  }
  if (numbers.goals > 0) out.push({ key: 'goals', label: many(numbers.goals, 'goal', 'goals') });
  if (numbers.assists > 0) out.push({ key: 'assists', label: many(numbers.assists, 'assist', 'assists') });
  if (!isKeeper && numbers.shots > 0) out.push({ key: 'shots', label: many(numbers.shots, 'shot', 'shots') });
  if (numbers.red > 0) out.push({ key: 'red', label: 'Red card' });
  else if (numbers.yellow > 0) out.push({ key: 'yellow', label: 'Yellow card' });
  return out;
}

/** "3 goals and 1 assist in the last 8 matches" as numbers; unknown ones count as none. */
export function recentTotals(matches) {
  const sum = (k) => (matches || []).reduce((n, m) => n + (m.numbers?.[k] || 0), 0);
  return { played: matches?.length || 0, goals: sum('goals'), assists: sum('assists') };
}

/**
 * ESPN's "2014-2015, 2015-2015, 2016-2018, 2021-CURRENT" as spells. Runs that
 * touch are one spell; a gap of two years or more is a return.
 * @returns {{ from: number, to: number|null }[]} oldest first; to null = still there
 */
export function parseSpells(text) {
  const spells = [...String(text || '').matchAll(/(\d{4})\s*-\s*(\d{4}|CURRENT)/gi)]
    .map((m) => ({ from: Number(m[1]), to: /\d/.test(m[2]) ? Number(m[2]) : null }))
    .sort((a, b) => a.from - b.from);
  const out = [];
  for (const s of spells) {
    const last = out[out.length - 1];
    if (last && (last.to == null || s.from - last.to <= 1)) {
      last.to = last.to == null || s.to == null ? null : Math.max(last.to, s.to);
    } else out.push({ ...s });
  }
  return out;
}

const spellText = ({ from, to }) => (to == null ? `${from}–now` : to === from ? String(from) : `${from}–${to}`);

/**
 * The teams a player has been at, clubs and national teams apart, latest
 * first. A national team's slug is its country alone ("nor", "eng.u21");
 * a club's has its name ("eng.man_city").
 * @returns {{ clubs: { id, name, logo, years }[], national: object[] }}
 */
export function careerPath(json) {
  const teams = (json?.teamHistory || [])
    .map((t) => ({ t, spells: parseSpells(t?.seasons) }))
    .filter(({ t, spells }) => t?.id && t.displayName && spells.length)
    .map(({ t, spells }) => ({
      id: String(t.id),
      name: t.displayName,
      logo: darkCrest(t.logo || '', 64),
      years: spells.map(spellText).join(', '),
      national: /^[a-z]{3}(\.u\d+)?$/.test(String(t.slug || '')),
      from: spells[0].from,
      end: spells[spells.length - 1].to ?? Infinity,
    }))
    .sort((a, b) => (a.end === b.end ? b.from - a.from : b.end - a.end));
  const view = ({ id, name, logo, years }) => ({ id, name, logo, years });
  return { clubs: teams.filter((t) => !t.national).map(view), national: teams.filter((t) => t.national).map(view) };
}
