// Players: profiles, season stats, photos and search.
// ESPN's public soccer API; src/api.js re-exports everything here.

import { pickWikiPhoto, wikiFileName, parseWikiCredit } from '../ui/playerCard.js';
import { espnFetch } from './http.js';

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
  return pickWikiPhoto(data?.query?.pages, name, year);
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
