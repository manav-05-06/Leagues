/**
 * What a shared link says. The link itself carries the picture: every match,
 * team and player page has its own share image (api/seo/og.js), so chat apps
 * show a preview card. These are the words that go with it.
 */

/**
 * Absolute address for a path on this site, tagged ?via=share, e.g.
 * /match/1/a-vs-b → https://…/match/1/a-vs-b?via=share. The tag lets the
 * stats count visits from shared links even when the app they were opened
 * in (WhatsApp, Instagram…) hides where they came from. The app removes it
 * on arrival (src/visitCount.js readArrival).
 */
export function shareUrl(path, origin) {
  const url = new URL(path || '/', origin);
  url.searchParams.set('via', 'share');
  return url.href;
}

const SITE = 'Matchday Arena';

/** "Arsenal 2–1 Chelsea, full-time" / "Live 63': …" / "Arsenal v Chelsea", plus the league. */
export function matchShareText(m) {
  const home = m?.home?.name || 'Home';
  const away = m?.away?.name || 'Away';
  const league = m?.league ? ` · ${m.league}` : '';
  const score = `${home} ${m?.score?.home ?? 0}–${m?.score?.away ?? 0} ${away}`;
  if (m?.status === 'live') {
    const minute = m.statusDetail ? ` ${m.statusDetail}` : '';
    return `Live${minute}: ${score}${league}`;
  }
  if (m?.status === 'finished') return `${score}, full-time${league}`;
  return `${home} v ${away}${league}`;
}

/** "Our prediction for Arsenal v Chelsea: Arsenal 52% · Draw 25% · Chelsea 23%". Percentages are whole numbers. */
export function predictionShareText({ home, away, pH, pD, pA }) {
  const h = home || 'Home';
  const a = away || 'Away';
  return `${SITE}'s prediction for ${h} v ${a}: ${h} ${pH}% · Draw ${pD}% · ${a} ${pA}%`;
}

/** "Bukayo Saka, Arsenal: stats and career". */
export function playerShareText(card) {
  const team = card?.team?.name && !card?.retired ? `, ${card.team.name}` : '';
  return `${card?.name || 'Player'}${team}: stats and career on ${SITE}`;
}

/** "Arsenal: fixtures, results and squad". */
export function teamShareText(team) {
  return `${team?.name || 'Team'}: fixtures, results and squad on ${SITE}`;
}
