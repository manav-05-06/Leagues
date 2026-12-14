/**
 * Where a visit came from, as one word (the server keeps only per-day totals
 * of these: api/visits.js). Never the address itself.
 */

// The order the stats page lists them in when counts tie; also the only
// values the server accepts.
export const SOURCES = [
  'shared', 'google', 'search', 'whatsapp', 'reddit', 'x', 'facebook', 'instagram',
  'telegram', 'discord', 'youtube', 'app', 'other', 'direct',
];

export const SOURCE_LABELS = {
  shared: 'Shared link',
  google: 'Google',
  search: 'Other search engines',
  whatsapp: 'WhatsApp',
  reddit: 'Reddit',
  x: 'X (Twitter)',
  facebook: 'Facebook',
  instagram: 'Instagram',
  telegram: 'Telegram',
  discord: 'Discord',
  youtube: 'YouTube',
  app: 'Installed app',
  other: 'Other websites',
  direct: 'Direct or unknown',
};

// Matched against the referrer (web address or android-app:// package) and utm_source.
const RULES = [
  ['google', /(^|\.)google\.|com\.google\.android\.(googlequicksearchbox|gm)\b|^google$/],
  ['search', /bing\.|duckduckgo\.|search\.yahoo\.|ecosia\.|yandex\.|baidu\.|search\.brave\.|startpage\.|^(bing|duckduckgo|yahoo)$/],
  ['whatsapp', /whatsapp|(^|\.)wa\.me$/],
  ['reddit', /reddit|redd\.it|com\.reddit\.frontpage/],
  ['x', /(^|\.)t\.co$|twitter|(^|\.)x\.com$|^x$/],
  ['facebook', /facebook|(^|\.)fb\.(com|me)$|com\.facebook\.(katana|orca)|messenger/],
  ['instagram', /instagram/],
  ['telegram', /telegram|(^|\.)t\.me$|org\.telegram/],
  ['discord', /discord/],
  ['youtube', /youtube|youtu\.be/],
];

function byRules(name) {
  const hit = RULES.find(([, re]) => re.test(name));
  return hit ? hit[0] : null;
}

/**
 * referrer: document.referrer. search: location.search. ownHost: location.host.
 * standalone: opened as the installed app.
 */
export function classifySource({ referrer = '', search = '', ownHost = '', standalone = false } = {}) {
  const params = new URLSearchParams(search);
  if (params.get('via') === 'share') return 'shared';
  const utm = (params.get('utm_source') || '').trim().toLowerCase();
  if (utm) return byRules(utm) || 'other';
  if (standalone) return 'app';
  if (!referrer) return 'direct';
  let host;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return 'other';
  }
  if (!host || host === ownHost.split(':')[0].toLowerCase()) return 'direct';
  return byRules(host) || 'other';
}
