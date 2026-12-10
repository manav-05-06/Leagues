/**
 * Team crests for a dark UI. ESPN serves every soccer crest in two folders:
 * /teamlogos/soccer/500/      the normal crest (black Juventus, navy Spurs…)
 * /teamlogos/soccer/500-dark/ a version for dark backgrounds (those turn white)
 * A team with no dark version gets its normal crest from 500-dark, so the
 * swap is always safe. Non-ESPN URLs and empty values pass through unchanged.
 */
const ESPN_CREST = /(\/i\/teamlogos\/soccer\/)500(\/)/;

/**
 * ESPN's logo files are 500 px PNGs (often 250-300 KB) shown at 18-80 px.
 * In the browser they are asked through ESPN's image resizer instead
 * (a.espncdn.com/combiner/i), about 25 KB at 128 px. On the server (share
 * images, search data) the full-size file is kept.
 */
const RESIZER = 'https://a.espncdn.com/combiner/i';
const ESPN_LOGO_FILE = /^https?:\/\/a\.espncdn\.com(\/i\/(?:teamlogos\/(?:soccer|countries)|leaguelogos\/soccer)\/500(?:-dark)?\/[\w-]+\.png)$/i;
/** Default crest size: sharp up to 64 CSS px on 2x screens. */
export const CREST_PX = 128;

/** A resized copy of an ESPN logo file (square, `size` px); anything else unchanged. */
export function sizedLogo(url, size = CREST_PX) {
  if (!url || typeof url !== 'string' || typeof window === 'undefined') return url;
  const m = ESPN_LOGO_FILE.exec(url);
  return m ? `${RESIZER}?img=${m[1]}&w=${size}&h=${size}` : url;
}

export function darkCrest(url, size = CREST_PX) {
  if (!url || typeof url !== 'string') return url;
  return sizedLogo(url.replace(ESPN_CREST, '$1500-dark$2'), size);
}

/** The normal crest for a dark-crest URL (used as a fallback if 500-dark ever 404s). */
export function lightCrest(url) {
  if (!url || typeof url !== 'string') return url;
  return url.replace(/(\/i\/teamlogos\/soccer\/)500-dark(\/)/, '$1500$2');
}

/**
 * A match with its crests and league logo resized for the browser. Day
 * scoreboards are put together on the server (api/scores/day.js), where
 * logos stay full size, so the browser resizes them on arrival.
 */
export function withSizedLogos(match) {
  if (!match || typeof window === 'undefined') return match;
  const out = { ...match };
  if (match.leagueLogo) out.leagueLogo = sizedLogo(match.leagueLogo, 64);
  for (const side of ['homeTeam', 'awayTeam']) {
    const t = match[side];
    if (!t) continue;
    out[side] = { ...t };
    if (t.logo) out[side].logo = sizedLogo(t.logo);
    if (t.logoUrl) out[side].logoUrl = sizedLogo(t.logoUrl);
  }
  return out;
}
