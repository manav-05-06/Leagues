/**
 * Team crests for a dark UI. ESPN serves every soccer crest in two folders:
 * /teamlogos/soccer/500/      the normal crest (black Juventus, navy Spurs…)
 * /teamlogos/soccer/500-dark/ a version for dark backgrounds (those turn white)
 * A team with no dark version gets its normal crest from 500-dark, so the
 * swap is always safe. Non-ESPN URLs and empty values pass through unchanged.
 */
const ESPN_CREST = /(\/i\/teamlogos\/soccer\/)500(\/)/;

export function darkCrest(url) {
  if (!url || typeof url !== 'string') return url;
  return url.replace(ESPN_CREST, '$1500-dark$2');
}

/** The normal crest for a dark-crest URL (used as a fallback if 500-dark ever 404s). */
export function lightCrest(url) {
  if (!url || typeof url !== 'string') return url;
  return url.replace(/(\/i\/teamlogos\/soccer\/)500-dark(\/)/, '$1500$2');
}
