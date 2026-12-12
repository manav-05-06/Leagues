/**
 * Player card helpers: turn ESPN's athlete profile (+ roster season stats)
 * into what the card shows, and pick a photo from Wikipedia when ESPN has none.
 */
import { darkCrest } from './crest.js';

const POS_SHORT = { G: 'GK', D: 'DEF', M: 'MID', F: 'FWD' };

function hex(c) {
  if (!c) return null;
  const s = String(c).replace(/^#/, '');
  return /^[0-9a-f]{6}$/i.test(s) ? `#${s}` : null;
}

/** Birth year from ESPN's "3/5/2003" or "2003-05-03T07:00Z". */
export function birthYear(profile) {
  const s = String(profile?.dateOfBirth || profile?.displayDOB || '');
  const m = s.match(/\b(19|20)\d{2}\b/);
  return m ? Number(m[0]) : null;
}

/** ESPN's 5' 9" -> 1.75 m (the site's readers are mostly outside the US). */
export function metricHeight(display) {
  const m = String(display || '').match(/(\d+)'\s*(\d+)?/);
  if (!m) return '';
  const cm = (Number(m[1]) * 12 + Number(m[2] || 0)) * 2.54;
  return `${(cm / 100).toFixed(2)} m`;
}

/**
 * What the card shows.
 * @returns {{ id, name, first, last, jersey, position, posShort, isKeeper, team, nationality, flag,
 *   age, height, statsTitle, stats: {label, value}[], photo, retired }}
 */
export function playerCard(profile, seasonStats, season) {
  if (!profile) return null;
  const name = profile.displayName || profile.fullName || '';
  const position = profile.position?.displayName || profile.position?.name || '';
  const abbr = String(profile.position?.abbreviation || '').charAt(0).toUpperCase();
  const isKeeper = abbr === 'G' || /keeper/i.test(position);
  const t = profile.team || {};

  const hasSeason = seasonStats?.appearances != null;
  const summary = {};
  (profile.statsSummary?.statistics || []).forEach((s) => { summary[s.name] = s.displayValue; });
  const apps = seasonStats?.appearances ?? (summary['starts-subIns'] ? summary['starts-subIns'].replace(/\s*\(.*$/, '') : null);

  const pick = (key, fallbackKey) => seasonStats?.[key] ?? summary[fallbackKey] ?? null;
  const stats = [
    { label: 'Apps', value: apps },
    ...(isKeeper
      ? [
          { label: 'Saves', value: pick('saves') },
          { label: 'Conceded', value: pick('goalsConceded') },
        ]
      : [
          { label: 'Goals', value: pick('goals', 'totalGoals') },
          { label: 'Assists', value: pick('assists', 'goalAssists') },
          { label: 'Shots', value: pick('shots', 'totalShots') },
          { label: 'On target', value: pick('shotsOnTarget') },
        ]),
    { label: 'Yellow cards', value: pick('yellowCards') },
    { label: 'Red cards', value: pick('redCards') },
  ]
    .filter((s) => s.value != null && s.value !== '')
    // A red card count of 0 is noise; show it only when there is one.
    .filter((s) => s.label !== 'Red cards' || Number(s.value) > 0);

  const statsTitle = hasSeason
    ? `${season ? `${season}–${String(Number(season) + 1).slice(-2)} ` : ''}season`
    : (profile.statsSummary?.displayName || 'This season').replace(/\s*stats$/i, '');

  return {
    id: profile.id != null ? String(profile.id) : '',
    name,
    first: profile.firstName || '',
    last: profile.lastName || name,
    jersey: profile.jersey || '',
    position,
    posShort: POS_SHORT[abbr] || (isKeeper ? 'GK' : ''),
    isKeeper,
    team: t.id
      ? {
          id: String(t.id),
          name: t.displayName || t.name || '',
          logo: darkCrest(t.logos?.[0]?.href || t.logo || ''),
          color: hex(t.color),
          altColor: hex(t.alternateColor),
        }
      : null,
    nationality: profile.citizenship || profile.citizenshipCountry?.name || '',
    flag: profile.flag?.href || '',
    age: profile.age != null ? String(profile.age) : '',
    born: birthYear(profile) ?? null,
    height: metricHeight(profile.displayHeight),
    statsTitle,
    stats,
    photo: profile.headshot?.href || seasonStats?.headshot || '',
    retired: profile.active === false,
  };
}

/** Lower case, no accents, no punctuation: "Víctor Muñoz" -> "victor munoz". */
export function nameKey(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Pick the player's page from a Wikipedia search ("<name> footballer").
 * Only pages described as a footballer (or football player) whose title shares the surname count;
 * if we know the birth year, it must match the "(born 2003)" in the description.
 * @returns {string} image URL or ''
 */
export function pickWikiPhoto(pages, name, year) {
  const want = nameKey(name).split(' ');
  const surname = want[want.length - 1];
  const list = [...(pages || [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  for (const p of list) {
    const desc = String(p.description || '');
    const title = nameKey(p.title).split(' ');
    const born = desc.match(/born (?:[A-Za-z]+ )?(\d{4})/) || String(p.title || '').match(/born (\d{4})/);
    // "French footballer", "French football player and manager"; not lists or disambiguation pages.
    // A "football manager" page only for a former player: his exact name and birth year (Steven Gerrard).
    const player = /\b(footballer|football player|soccer player)\b/i.test(desc);
    const exManager = /\bfootball (manager|coach)\b/i.test(desc) && year && born && Number(born[1]) === year
      && title.join(' ') === want.join(' ');
    if (!player && !exManager) continue;
    if (!surname || !title.includes(surname)) continue;
    // Without a birth year (search results) only an exact full-name match is safe.
    if (!year && title.join(' ') !== want.join(' ')) continue;
    if (year && born && Number(born[1]) !== year) continue;
    const src = p.thumbnail?.source;
    if (src) return src;
  }
  return '';
}

/**
 * The file name behind a Wikimedia image URL, e.g.
 * .../commons/thumb/a/ab/Mo_Salah.jpg/400px-Mo_Salah.jpg -> "Mo_Salah.jpg"
 * (served from upload.wikimedia.org or thumb.wikimedia.org).
 * @returns {string} '' when the URL is not a Wikimedia upload
 */
export function wikiFileName(url) {
  const m = String(url || '').match(/^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/[^/]+\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/);
  if (!m) return '';
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}

const stripHtml = (html) => String(html || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();

/**
 * Author and licence of a Wikimedia image, from an imageinfo/extmetadata
 * API answer (see fetchPhotoCredit).
 * @returns {{ author: string, license: string, licenseUrl: string, fileUrl: string } | null}
 */
export function parseWikiCredit(data) {
  const info = data?.query?.pages?.[0]?.imageinfo?.[0];
  if (!info) return null;
  const meta = info.extmetadata || {};
  const author = stripHtml(meta.Artist?.value) || stripHtml(meta.Credit?.value);
  return {
    author: author.length > 80 ? `${author.slice(0, 77)}…` : author,
    license: stripHtml(meta.LicenseShortName?.value),
    licenseUrl: String(meta.LicenseUrl?.value || ''),
    fileUrl: String(info.descriptionurl || ''),
  };
}

export function initials(name = '') {
  return String(name).split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
