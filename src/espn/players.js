// Players: profiles, season stats, photos and search.
// ESPN's public soccer API; src/api.js re-exports everything here.

import { pickWikiPhoto, wikiFileName, parseWikiCredit } from '../ui/playerCard.js';
import {
  parseSeasonLog, statNumbers, rawStats, sumRawStats, numbersFromRaw, playedIn, competitionName,
  mergeRecords, overCounted, isLeague,
} from '../ui/playerCareer.js';
import { parseEventLog, playerMatch, careerPath } from '../ui/playerMatches.js';
import { espnFetch, mapLimit } from './http.js';

const CORE = 'https://sports.core.api.espn.com/v2/sports/soccer';

export async function fetchPlayerProfile(playerId, leagueSlug = 'eng.1') {
  if (!playerId) return null;
  const slug = leagueSlug || 'eng.1';
  const url = `https://site.api.espn.com/apis/common/v3/sports/soccer/${slug}/athletes/${playerId}`;
  const res = await espnFetch(url);
  if (!res.ok) {
    throw new Error(`ESPN API returned ${res.status}`);
  }
  const data = await res.json();
  return data.athlete;
}

export async function fetchPlayerSeasonStats(teamId, season, leagueSlug, playerId) {
  if (!teamId || !season || !leagueSlug || !playerId) return null;
  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${leagueSlug}/teams/${teamId}/roster?season=${season}`;
    const res = await espnFetch(url);
    if (!res.ok) return null;
    const data = await res.json();

    let athletesArray = [];
    if (data.athletes && Array.isArray(data.athletes)) {
      if (data.athletes[0]?.items) {
        data.athletes.forEach(group => {
          athletesArray = athletesArray.concat(group.items);
        });
      } else {
        athletesArray = data.athletes;
      }
    }

    const athlete = athletesArray.find(a => String(a.id) === String(playerId));
    if (!athlete) return null;
    const cats = athlete.statistics?.splits?.categories || [];
    const all = {};
    cats.forEach((c) => (c.stats || []).forEach((st) => { all[st.name] = st.displayValue; }));
    const headshot = athlete.headshot?.href || '';
    if (!cats.length) return headshot ? { headshot } : null;
    const get = (name) => all[name] ?? '0';
    return {
      appearances: get('appearances'),
      goals: get('totalGoals'),
      assists: get('goalAssists'),
      shots: get('totalShots'),
      shotsOnTarget: get('shotsOnTarget'),
      yellowCards: get('yellowCards'),
      redCards: get('redCards'),
      saves: get('saves'),
      goalsConceded: get('goalsConceded'),
      headshot,
    };
  } catch (err) {
    console.error('Error fetching season stats:', err);
    return null;
  }
}

export async function fetchFullPlayerProfile(playerId, teamId, leagueSlug = 'eng.1', season) {
  if (!playerId) return null;
  const slug = leagueSlug || 'eng.1';
  const profile = await fetchPlayerProfile(playerId, slug);
  const targetTeamId = teamId || profile?.team?.id;
  let seasonStats = null;
  if (targetTeamId && season) {
    seasonStats = await fetchPlayerSeasonStats(targetTeamId, season, slug, playerId);
  }
  return { profile, seasonStats };
}

/**
 * Every competition a player has numbers in, season by season (club
 * friendlies left out). Works for retired players. [] when ESPN has none.
 * @returns {{ slug, year, teamId, url }[]}
 */
export async function fetchPlayerSeasonLog(playerId) {
  if (!playerId) return [];
  const res = await espnFetch(`${CORE}/athletes/${playerId}/statisticslog`);
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`ESPN API returned ${res.status}`);
  return parseSeasonLog(await res.json());
}

/**
 * A player's numbers in some of their competitions (a season's, or all of
 * them): one record per competition, season and team. Ones they didn't play
 * in are left out, failed ones are counted, and cup records ESPN has counted
 * twice are added up again from the matches.
 * @returns {{ records: { slug, year, teamId, url, name, numbers }[], failed: number }}
 */
export async function fetchPlayerRecords(playerId, entries) {
  const results = await mapLimit(entries || [], 10, async (e) => {
    const res = await espnFetch(e.url);
    if (!res.ok) throw new Error(`ESPN API returned ${res.status}`);
    return { ...e, name: competitionName(e.slug), numbers: statNumbers(await res.json()) };
  });
  const loaded = results.filter(Boolean);
  if (entries?.length && !loaded.length) throw new Error('Couldn\u2019t load these numbers');
  const records = mergeRecords(loaded.filter((r) => playedIn(r.numbers)));
  await recount(playerId, records);
  return { records, failed: results.length - loaded.length };
}

/** Puts right the cup records that are over (see overCounted). If a check fails, ESPN's figure stays. */
async function recount(playerId, records) {
  // Only a record of three games or more can be two over.
  const years = [...new Set(records.filter((r) => !isLeague(r.slug) && r.numbers.apps >= 3).map((r) => r.year))];
  await mapLimit(years, 3, async (year) => {
    const res = await espnFetch(`${CORE}/leagues/all/seasons/${year}/athletes/${playerId}/eventlog?limit=500`);
    if (!res.ok) return;
    const items = (await res.json())?.events?.items;
    for (const { record, urls } of overCounted(records.filter((r) => r.year === year), items)) {
      const matches = await mapLimit(urls, 4, async (url) => {
        const match = await espnFetch(url);
        if (!match.ok) throw new Error(`ESPN API returned ${match.status}`);
        return rawStats(await match.json());
      });
      if (matches.every(Boolean)) record.numbers = numbersFromRaw(sumRawStats(matches));
    }
  });
}

/**
 * The last matches a player appeared in (club and country, every
 * competition), newest first, with their numbers in each. Two small requests
 * a match. [] when ESPN has no match log.
 */
export async function fetchPlayerRecentMatches(playerId, max = 8) {
  if (!playerId) return [];
  const res = await espnFetch(`${CORE}/athletes/${playerId}/eventlog?limit=100`);
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`ESPN API returned ${res.status}`);
  const refs = parseEventLog(await res.json(), max);
  const matches = await mapLimit(refs, 4, async (ref) => {
    const { slug, eventId, teamId } = ref;
    const own = `${CORE}/leagues/${slug}/events/${eventId}/competitions/${eventId}/competitors/${teamId}/roster/${playerId}/statistics/0`;
    const [event, stats] = await Promise.all([
      espnFetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard/${eventId}`),
      // The match still shows without the player's numbers.
      espnFetch(own).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    if (!event.ok) throw new Error(`ESPN API returned ${event.status}`);
    return { match: playerMatch(ref, await event.json(), stats) };
  });
  if (refs.length && matches.every((m) => !m)) throw new Error('Couldn\u2019t load these matches');
  return matches.map((m) => m?.match).filter(Boolean)
    .sort((a, b) => new Date(b.date) - new Date(a.date));
}

/** The clubs and national teams a player has been at, with years. Null when ESPN has none. */
export async function fetchPlayerCareerPath(playerId) {
  if (!playerId) return null;
  const res = await espnFetch(`https://site.api.espn.com/apis/common/v3/sports/soccer/all/athletes/${playerId}/bio`);
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`ESPN API returned ${res.status}`);
  const path = careerPath(await res.json());
  return path.clubs.length || path.national.length ? path : null;
}

/**
 * A team's name and crest, from a competition it played in
 * ({ slug, year, teamId } from fetchPlayerSeasonLog). National teams too.
 */
export async function fetchTeamInfo({ slug, year, teamId }) {
  const res = await espnFetch(`${CORE}/leagues/${slug}/seasons/${year}/teams/${teamId}`);
  if (!res.ok) throw new Error(`ESPN API returned ${res.status}`);
  const d = await res.json();
  return {
    id: String(d.id || teamId),
    name: d.shortDisplayName || d.displayName || d.name || '',
    logo: d.logos?.[0]?.href || '',
  };
}

/**
 * A player photo from Wikipedia, for when ESPN has none (most soccer players).
 * Wikipedia's API allows browser requests (origin=*). Returns '' if no match.
 */
export async function fetchPlayerPhoto(name, year) {
  if (!name) return '';
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*',
    generator: 'search', gsrsearch: `${name} footballer`, gsrlimit: '3',
    // pilicense 'free': only freely licensed images, never non-free (fair use) ones.
    prop: 'pageimages|description', piprop: 'thumbnail', pithumbsize: '400', pilicense: 'free',
  });
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`);
  if (!res.ok) return '';
  const data = await res.json();
  const found = pickWikiPhoto(data?.query?.pages, name, year);
  if (found) return found;
  // The search can miss the page itself ("Lionel Messi footballer" finds the
  // rivalry and his career page): try the page titled with the name.
  const exact = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*', redirects: '1',
    titles: name, prop: 'pageimages|description', piprop: 'thumbnail', pithumbsize: '400', pilicense: 'free',
  });
  const res2 = await fetch(`https://en.wikipedia.org/w/api.php?${exact}`);
  if (!res2.ok) return '';
  return pickWikiPhoto((await res2.json())?.query?.pages, name, year);
}

/** The key a photo is cached under (also the player card's: ['playerPhoto', name, year]). */
export const photoKey = (p) => `${p.name}|${p.born ?? ''}`;

/**
 * Photos for many players at once (a squad, a leaders list). Wikipedia's
 * pages titled with each name ("X", "X (footballer)", "X (footballer, born
 * 1997)") come 50 titles a request; only players none of those fit are
 * searched for one by one. The same checks as fetchPlayerPhoto apply.
 * @param players { name, born? }[]
 * @returns {Promise<Record<string, string>>} photoKey -> image URL ('' when none)
 */
export async function fetchPlayerPhotos(players) {
  const seen = new Set();
  const list = (players || []).filter((p) => p?.name && !seen.has(photoKey(p)) && seen.add(photoKey(p)));
  const titlesOf = (p) => [p.born && `${p.name} (footballer, born ${p.born})`, `${p.name} (footballer)`, p.name].filter(Boolean);
  const all = [...new Set(list.flatMap(titlesOf))];
  const chunks = [];
  for (let i = 0; i < all.length; i += 50) chunks.push(all.slice(i, i + 50));

  const pages = new Map();
  const moved = new Map(); // requested title -> the page's title (normalised, redirected)
  await mapLimit(chunks, 2, async (titles) => {
    const params = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', origin: '*', redirects: '1',
      titles: titles.join('|'), prop: 'pageimages|description', piprop: 'thumbnail',
      pithumbsize: '400', pilicense: 'free', pilimit: '50',
    });
    const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`);
    if (!res.ok) return;
    const q = (await res.json())?.query || {};
    for (const n of [...(q.normalized || []), ...(q.redirects || [])]) moved.set(n.from, n.to);
    for (const page of q.pages || []) if (!page.missing) pages.set(page.title, page);
  });
  const resolve = (t) => {
    let title = t;
    for (let i = 0; i < 3 && moved.has(title); i++) title = moved.get(title);
    return pages.get(title);
  };

  const out = {};
  const missing = [];
  for (const p of list) {
    // Judged under the title asked for (a redirect's target can be "Gabriel (footballer, born 1997)").
    const cands = titlesOf(p).map((t, index) => {
      const page = resolve(t);
      return page ? { ...page, title: t, index } : null;
    }).filter(Boolean);
    const url = pickWikiPhoto(cands, p.name, p.born || undefined);
    if (url) out[photoKey(p)] = url;
    else missing.push(p);
  }
  await mapLimit(missing, 3, async (p) => {
    out[photoKey(p)] = await fetchPlayerPhoto(p.name, p.born || undefined).catch(() => '');
  });
  for (const p of list) if (!(photoKey(p) in out)) out[photoKey(p)] = '';
  return out;
}

/**
 * Who took a Wikipedia player photo and under which licence, for the credit
 * line the licence requires. Returns null when unknown.
 */
export async function fetchPhotoCredit(photoUrl) {
  const file = wikiFileName(photoUrl);
  if (!file) return null;
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*',
    titles: `File:${file}`, prop: 'imageinfo', iiprop: 'extmetadata|url',
    iiextmetadatafilter: 'Artist|Credit|LicenseShortName|LicenseUrl',
  });
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`);
  if (!res.ok) return null;
  return parseWikiCredit(await res.json());
}

export async function searchPlayers(query) {
  if (!query || query.trim() === '') return [];
  const url = `https://site.api.espn.com/apis/search/v2?query=${encodeURIComponent(query)}&limit=20`;
  const res = await espnFetch(url);
  if (!res.ok) {
    throw new Error(`ESPN Search API returned ${res.status}`);
  }
  const data = await res.json();

  const playerResults = data.results?.find(r => r.type === 'player');
  if (!playerResults || !playerResults.contents) return [];

  return playerResults.contents
    .filter(p => p.sport === 'soccer')
    .map(p => {
      const idMatch = p.uid.match(/~a:(\d+)/);
      return {
        id: idMatch ? idMatch[1] : null,
        name: p.displayName,
        team: p.subtitle,
        league: p.description,
        leagueSlug: p.defaultLeagueSlug,
        photo: p.image?.default || p.image?.defaultDark,
      };
    })
    .filter(p => p.id !== null);
}
