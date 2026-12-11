/**
 * Players page helpers: rank ESPN's search answers, and the players the page
 * features before a search (picked by ESPN id, so a tap opens the right one:
 * ESPN has four Paolo Maldinis).
 */
import { nameKey } from './playerCard.js';

// Born: helps the Wikipedia photo lookup pick the right person.
export const STARS = [
  { id: '253989', name: 'Erling Haaland', country: 'Norway', born: 2000 },
  { id: '231388', name: 'Kylian Mbappé', country: 'France', born: 1998 },
  { id: '362150', name: 'Lamine Yamal', country: 'Spain', born: 2007 },
  { id: '291281', name: 'Jude Bellingham', country: 'England', born: 2003 },
  { id: '252107', name: 'Vinícius Júnior', country: 'Brazil', born: 2000 },
  { id: '173896', name: 'Mohamed Salah', country: 'Egypt', born: 1992 },
  { id: '142200', name: 'Harry Kane', country: 'England', born: 1993 },
  { id: '280555', name: 'Bukayo Saka', country: 'England', born: 2001 },
  { id: '45843', name: 'Lionel Messi', country: 'Argentina', born: 1987 },
  { id: '22774', name: 'Cristiano Ronaldo', country: 'Portugal', born: 1985 },
];

export const LEGENDS = [
  { id: '11066', name: 'Zinedine Zidane', country: 'France', born: 1972 },
  { id: '8039', name: 'Thierry Henry', country: 'France', born: 1977 },
  { id: '20128', name: 'Ronaldinho', country: 'Brazil', born: 1980 },
  { id: '21364', name: 'Kaká', country: 'Brazil', born: 1982 },
  { id: '11888', name: 'Andrea Pirlo', country: 'Italy', born: 1979 },
  { id: '11879', name: 'Paolo Maldini', country: 'Italy', born: 1968 },
  { id: '17566', name: 'Andrés Iniesta', country: 'Spain', born: 1984 },
  { id: '7935', name: 'Steven Gerrard', country: 'England', born: 1980 },
  { id: '8941', name: 'Frank Lampard', country: 'England', born: 1978 },
  { id: '21046', name: 'Wayne Rooney', country: 'England', born: 1985 },
];

/** How well a name answers the search: 0 exact, 1 every word, 2 some word, 3 none. */
function matchScore(name, words) {
  const full = nameKey(name);
  const parts = full.split(' ');
  if (full === words.join(' ')) return 0;
  const hits = words.filter((w) => parts.some((p) => p.startsWith(w)));
  if (hits.length === words.length) return 1;
  return hits.length ? 2 : 3;
}

/**
 * ESPN's answers with the names that match first (ESPN puts a "Catraio"
 * above Zinedine Zidane for "zidane"); otherwise ESPN's order. One per id.
 */
export function rankPlayers(results, query) {
  const words = nameKey(query).split(' ').filter(Boolean);
  const seen = new Set();
  return (results || [])
    .filter((p) => p?.id && !seen.has(p.id) && seen.add(p.id))
    .map((p, i) => ({ p, i, s: words.length ? matchScore(p.name, words) : 0 }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.p);
}

/**
 * The league to show under a name. ESPN's "default league" is often a cup
 * or friendly the player last played (Mbappé: Spanish Supercopa), so only
 * a domestic league (eng.1, esp.1, usa.1) or a World Cup is shown.
 */
export function leagueLabel(p) {
  return /^([a-z]{3}\.\d|fifa\.world)$/.test(String(p?.leagueSlug || '')) ? p.league || '' : '';
}

/** A player card as the recently-viewed list keeps it. */
export function recentEntry(card, leagueSlug) {
  if (!card?.id) return null;
  return {
    id: String(card.id),
    name: card.name || '',
    team: card.team?.name || '',
    teamLogo: card.team?.logo || '',
    pos: card.posShort || '',
    retired: Boolean(card.retired),
    leagueSlug: leagueSlug || '',
  };
}

/** Newest first, one per player, at most `max`. */
export function addRecent(list, entry, max = 8) {
  if (!entry) return list || [];
  return [entry, ...(list || []).filter((p) => p.id !== entry.id)].slice(0, max);
}
