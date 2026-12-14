import fs from 'node:fs';
import path from 'node:path';
import { buildHead, renderHeadTags, escapeHtml } from '../../src/seo/meta.js';
import { matchFromSummary, teamFromEspn, playerFromEspn } from '../../src/seo/normalize.js';
import { fromUrlName, LEAGUE_SEO_DATA, COVERED_LEAGUES } from '../../src/seo/leagues.js';
import { paths, slugify } from '../../src/routes.js';
import { resolveSiteUrl, isValidEspnId } from '../../src/seo/site.js';
import { siteLinksHtml, matchDetailsHtml, standingsTableHtml, staticPageHtml, ballonDorHtml, leadersHtml, playerPageHtml, squadHtml } from '../../src/seo/shell.js';
import { ballonDorYear } from '../../src/ui/ballonDor.js';
import { parseSiteLeaders } from '../../src/ui/leagueStats.js';
import { espnGet } from './_espn.js';

const USER_AGENT = 'LeaguesMatchAnalytics/1.0 (Educational open analytics platform)';
const memoryCache = new Map();
let cachedIndexHtml = null;

function getCached(url) {
  const item = memoryCache.get(url);
  if (!item) return null;
  if (Date.now() > item.expiry) {
    memoryCache.delete(url);
    return null;
  }
  return item.data;
}

function setCache(url, data, ttlMs = 60000) {
  memoryCache.set(url, { data, expiry: Date.now() + ttlMs });
}

// One ESPN answer through the site's shared cache (see _espn.js), kept here a
// minute too. Not found is { notFound }; any other failure throws, without a
// retry (asking again while ESPN refuses only extends the block).
async function fetchEspn(url, req) {
  const cached = getCached(url);
  if (cached) return cached;
  const res = await espnGet(url, { req });
  // ESPN answers 400 (not 404) for a match or player id it has never had.
  if (res.status === 404 || res.status === 400) return { status: res.status, notFound: true };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  setCache(url, res.data, 60000);
  return res.data;
}

// Only the BUILT page is usable: the source index.html loads /src/main.jsx,
// which doesn't exist online, so it must never be served.
function readTemplate() {
  if (cachedIndexHtml) return cachedIndexHtml;

  const distPath = path.join(process.cwd(), 'dist', 'index.html');
  if (fs.existsSync(distPath)) {
    cachedIndexHtml = fs.readFileSync(distPath, 'utf8');
    return cachedIndexHtml;
  }

  return null;
}

// The .seo-shell styles live in index.html, so the static home page has them too.

export default async function handler(req, res) {
  const siteUrl = resolveSiteUrl();
  const isProd = process.env.VERCEL_ENV === 'production';
  const analyticsApiUrl = process.env.ANALYTICS_API_URL || null;

  const { kind = 'home', id, slug, name, page: staticPage, season: querySeason } = req.query;

  if (!isProd) {
    res.setHeader('X-Robots-Tag', 'noindex');
  }

  let template = readTemplate();
  if (!template) {
    try {
      const fallbackRes = await fetch(`${siteUrl}/index.html`, { headers: { 'User-Agent': USER_AGENT } });
      if (fallbackRes.ok) {
        const text = await fallbackRes.text();
        // Accept only the built page (it has the markers and no /src/ script).
        if (text.includes('<!--seo-head-->') && !text.includes('/src/main.jsx')) {
          template = text;
          cachedIndexHtml = template;
        }
      }
    } catch {
      // ignore
    }
  }

  if (!template) {
    return res.status(500).send('Template unavailable');
  }

  let statusCode = 200;
  let cacheControl;
  let pageData;
  let bodyHtml = '';

  const badId = (kind === 'match' || kind === 'team' || kind === 'player') && !isValidEspnId(id);

  try {
    if (badId) {
      statusCode = 404;
      cacheControl = 'public, s-maxage=300';
      pageData = { kind: 'notfound' };
      bodyHtml = `<main class="seo-shell"><nav><a href="/">Matchday Arena</a></nav><h1>Page not found</h1><p>The page you are looking for does not exist.</p><p><a href="/">Back to home</a></p></main>`;
    } else if (kind === 'match') {
      const summaryUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${id}`;
      const summary = await fetchEspn(summaryUrl, req);

      if (!summary || summary.notFound) {
        statusCode = 404;
        cacheControl = 'public, s-maxage=300';
        pageData = { kind: 'notfound' };
        bodyHtml = `<main class="seo-shell"><nav><a href="/">Matchday Arena</a></nav><h1>Match not found</h1><p>The match you are looking for does not exist.</p><p><a href="/">Return to Home</a></p></main>`;
      } else {
        const parsed = matchFromSummary(summary);
        if (!parsed) {
          throw new Error('Failed to parse match summary');
        }

        // Try to fetch analytics/xg if league is covered
        if (COVERED_LEAGUES.includes(parsed.league.espnSlug) && analyticsApiUrl) {
          try {
            if (parsed.status === 'finished' || parsed.status === 'live') {
              const xgRes = await fetch(`${analyticsApiUrl}/matches/${id}/analytics`, {
                headers: { 'User-Agent': USER_AGENT },
                signal: AbortSignal.timeout(1500),
              });
              if (xgRes.ok) {
                const xgData = await xgRes.json();
                const xg = xgData?.xg;
                if (Number.isFinite(xg?.home) && Number.isFinite(xg?.away)) {
                  parsed.xg = { home: xg.home, away: xg.away };
                }
              }
            } else if (parsed.status === 'upcoming') {
              const predRes = await fetch(
                `${analyticsApiUrl}/predict/prematch?${new URLSearchParams({ league: parsed.league.espnSlug, home_id: parsed.home.id, away_id: parsed.away.id })}`,
                { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(1500) }
              );
              if (predRes.ok) {
                const predData = await predRes.json();
                const wp = predData?.win_probability;
                if (Number.isFinite(wp?.home) && Number.isFinite(wp?.draw) && Number.isFinite(wp?.away)) {
                  parsed.prediction = { home: wp.home, draw: wp.draw, away: wp.away };
                }
              }
            }
          } catch {
            // Analytics timeout/failure is gracefully skipped
          }
        }

        // Canonical redirect check
        const canonicalSlug = slugify(`${parsed.home.name} vs ${parsed.away.name}`);
        if (canonicalSlug && slug !== canonicalSlug) {
          res.setHeader('Location', paths.match(parsed));
          return res.status(301).end();
        }

        pageData = parsed;

        if (parsed.status === 'live') {
          cacheControl = 'public, s-maxage=30, stale-while-revalidate=60';
        } else if (parsed.status === 'upcoming') {
          cacheControl = 'public, s-maxage=300, stale-while-revalidate=3600';
        } else {
          cacheControl = 'public, s-maxage=3600, stale-while-revalidate=86400';
        }

        const statusLabel = parsed.status === 'live' ? 'Live' : parsed.status === 'finished' ? 'Full time' : 'Upcoming';
        const venueText = parsed.venue?.name ? ` · ${escapeHtml(parsed.venue.name)}` : '';
        const goalsHtml = parsed.goals.length > 0
          ? `<ul>${parsed.goals.map(g => `<li>${escapeHtml(g.player)} ${escapeHtml(g.minute)} (${escapeHtml(g.side === 'home' ? parsed.home.name : parsed.away.name)})</li>`).join('')}</ul>`
          : '';

        bodyHtml = `<main class="seo-shell">
  <nav><a href="/">Matchday Arena</a>${parsed.league.urlName ? ` › <a href="/league/${parsed.league.urlName}">${escapeHtml(parsed.league.name)}</a>` : ''}</nav>
  <h1>${escapeHtml(parsed.home.name)} ${parsed.status !== 'upcoming' && parsed.status !== 'postponed' ? `${parsed.home.score}-${parsed.away.score}` : 'vs'} ${escapeHtml(parsed.away.name)}</h1>
  <p>${statusLabel} · ${escapeHtml(parsed.league.name)}${venueText}</p>
  ${goalsHtml}
  ${matchDetailsHtml(summary, parsed)}
  ${siteLinksHtml()}
</main>`;
      }
    } else if (kind === 'team') {
      const teamUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${id}`;
      const teamJson = await fetchEspn(teamUrl, req);

      const teamFound = teamJson && !teamJson.notFound && (teamJson.team || teamJson)?.id;
      // An unknown team id gets 200 with an empty body ({}) from ESPN.
      if (!teamFound) {
        statusCode = 404;
        cacheControl = 'public, s-maxage=300';
        pageData = { kind: 'notfound' };
        bodyHtml = `<main class="seo-shell"><nav><a href="/">Matchday Arena</a></nav><h1>Team not found</h1><p>The team you are looking for does not exist.</p><p><a href="/">Return to Home</a></p></main>`;
      } else {
        const teamObj = teamJson.team || teamJson;
        const defaultLeagueSlug = teamObj.defaultLeague?.slug || 'all';
        const scheduleBase = `https://site.api.espn.com/apis/site/v2/sports/soccer/${defaultLeagueSlug}/teams/${id}/schedule`;
        // Results (newest first) and upcoming fixtures come from two separate ESPN lists.
        const [resultsJson, fixturesJson] = await Promise.all([
          fetchEspn(scheduleBase, req).catch(() => null),
          fetchEspn(`${scheduleBase}?fixture=true`, req).catch(() => null),
        ]);
        const scheduleJson = {
          events: [
            ...(resultsJson?.notFound ? [] : resultsJson?.events || []),
            ...(fixturesJson?.notFound ? [] : fixturesJson?.events || []),
          ],
        };

        const parsed = teamFromEspn(teamJson, scheduleJson);
        const canonicalSlug = slugify(parsed.name);
        if (canonicalSlug && slug !== canonicalSlug) {
          res.setHeader('Location', paths.team(parsed));
          return res.status(301).end();
        }

        pageData = parsed;
        cacheControl = 'public, s-maxage=3600, stale-while-revalidate=86400';

        const teamTz = LEAGUE_SEO_DATA[parsed.defaultLeague]?.timeZone || 'UTC';
        const fmtDay = (iso) => {
          try {
            return new Intl.DateTimeFormat('en-GB', { timeZone: teamTz, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso));
          } catch {
            return '';
          }
        };
        const nextHtml = parsed.nextMatch
          ? `<p><strong>Next match:</strong> ${escapeHtml(parsed.nextMatch.opponent)}${parsed.nextMatch.date ? `, ${escapeHtml(fmtDay(parsed.nextMatch.date))}` : ''}</p>`
          : '';
        const fixturesHtml = parsed.upcoming5 && parsed.upcoming5.length > 0
          ? `<h2>Upcoming fixtures</h2><ul>${parsed.upcoming5.map((e) => {
            const comps = e.competitions?.[0]?.competitors || [];
            const home = comps.find((c) => c.homeAway === 'home')?.team?.displayName || '';
            const away = comps.find((c) => c.homeAway === 'away')?.team?.displayName || '';
            const label = home && away ? `${home} vs ${away}` : e.name || e.shortName || '';
            return `<li><a href="${paths.match({ id: String(e.id), home, away })}">${escapeHtml(label)}</a> · ${escapeHtml(fmtDay(e.date))}</li>`;
          }).join('')}</ul>`
          : '';
        const leagueInfo = LEAGUE_SEO_DATA[parsed.defaultLeague];
        const leagueLinkHtml = leagueInfo
          ? `<p><a href="${paths.league(parsed.defaultLeague)}">${escapeHtml(leagueInfo.name)}</a> · <a href="${paths.table(parsed.defaultLeague)}">${escapeHtml(leagueInfo.name)} table</a> · <a href="${paths.stats(parsed.defaultLeague)}">${escapeHtml(leagueInfo.name)} top scorers</a></p>`
          : '';
        // The squad, each player linked to their page (failure is tolerated).
        let squadListHtml = '';
        if (defaultLeagueSlug && defaultLeagueSlug !== 'all') {
          try {
            const roster = await fetchEspn(`https://site.api.espn.com/apis/site/v2/sports/soccer/${defaultLeagueSlug}/teams/${id}/roster`, req);
            const raw = Array.isArray(roster?.athletes) ? roster.athletes : [];
            const list = raw[0]?.items ? raw.flatMap((g) => g.items || []) : raw;
            const squad = list
              .filter((a) => a?.id && (a.displayName || a.fullName))
              .map((a) => ({
                id: String(a.id),
                name: a.displayName || a.fullName,
                jersey: a.jersey != null ? String(a.jersey) : '',
                pos: (String(a.position?.abbreviation || 'M').toUpperCase().match(/^[GDMF]/) || ['M'])[0],
              }));
            squadListHtml = squadHtml(squad, parsed.name);
          } catch {
            squadListHtml = '';
          }
        }
        const last5Html = parsed.last5 && parsed.last5.length > 0
          ? `<h2>Recent results</h2><ul>${parsed.last5.map((m) => `<li><a href="${paths.match({ id: m.id, home: m.home, away: m.away })}">${m.outcome} ${escapeHtml(m.score)} v ${escapeHtml(m.opponent)}</a>${m.date ? ` · ${escapeHtml(fmtDay(m.date))}` : ''}</li>`).join('')}</ul>`
          : '';

        bodyHtml = `<main class="seo-shell">
  <nav><a href="/">Matchday Arena</a></nav>
  <h1>${escapeHtml(parsed.name)}</h1>
  <p>${escapeHtml(parsed.standingSummary || 'Football Club')}</p>
  ${nextHtml}
  ${last5Html}
  ${fixturesHtml}
  ${squadListHtml}
  ${leagueLinkHtml}
  ${siteLinksHtml()}
</main>`;
      }
    } else if (kind === 'league') {
      const espnSlug = fromUrlName(name) || (LEAGUE_SEO_DATA[name] ? name : null);
      if (espnSlug && !fromUrlName(name)) {
        // /league/eng.1 → /league/premier-league (one URL per page)
        res.setHeader('Location', kind === 'table' ? paths.table(espnSlug) : paths.league(espnSlug));
        return res.status(301).end();
      }
      if (!espnSlug) {
        statusCode = 404;
        cacheControl = 'public, s-maxage=300';
        pageData = { kind: 'notfound' };
        bodyHtml = `<main class="seo-shell"><nav><a href="/">Matchday Arena</a></nav><h1>Competition not found</h1><p><a href="/">Return to Home</a></p></main>`;
      } else {
        const leagueInfo = LEAGUE_SEO_DATA[espnSlug];
        pageData = {
          kind: 'league',
          espnSlug,
          name: leagueInfo?.name,
          season: querySeason,
        };
        cacheControl = 'public, s-maxage=3600, stale-while-revalidate=86400';

        // Next matches from the current matchday (failure is tolerated).
        let matchesHtml = '';
        try {
          const board = await fetchEspn(`https://site.api.espn.com/apis/site/v2/sports/soccer/${espnSlug}/scoreboard`, req);
          const all = board?.events || [];
          const done = all.filter((e) => e?.status?.type?.state === 'post');
          const events = all
            .filter((e) => e?.status?.type?.state !== 'post')
            .sort((a, b) => new Date(a.date) - new Date(b.date))
            .slice(0, 10);
          if (done.length > 0) {
            const items = done.map((e) => {
              const comps = e.competitions?.[0]?.competitors || [];
              const h = comps.find((c) => c.homeAway === 'home');
              const a = comps.find((c) => c.homeAway === 'away');
              const home = h?.team?.displayName || '';
              const away = a?.team?.displayName || '';
              const href = paths.match({ id: String(e.id), home, away });
              return `<li><a href="${href}">${escapeHtml(home)} ${escapeHtml(String(h?.score ?? ''))}-${escapeHtml(String(a?.score ?? ''))} ${escapeHtml(away)}</a></li>`;
            });
            matchesHtml += `<h2>Latest results</h2><ul>${items.join('')}</ul>`;
          }
          if (events.length > 0) {
            const tz = leagueInfo.timeZone || 'UTC';
            const items = events.map((e) => {
              const comps = e.competitions?.[0]?.competitors || [];
              const home = comps.find((c) => c.homeAway === 'home')?.team?.displayName || '';
              const away = comps.find((c) => c.homeAway === 'away')?.team?.displayName || '';
              let day;
              try {
                day = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(e.date));
              } catch {
                day = '';
              }
              const href = paths.match({ id: String(e.id), home, away });
              return `<li><a href="${href}">${escapeHtml(home)} vs ${escapeHtml(away)}</a> · ${escapeHtml(day)}</li>`;
            });
            matchesHtml += `<h2>Upcoming matches</h2><ul>${items.join('')}</ul>`;
          }
        } catch {
          matchesHtml = '';
        }

        bodyHtml = `<main class="seo-shell">
  <nav><a href="/">Matchday Arena</a></nav>
  <h1>${escapeHtml(leagueInfo.name)}</h1>
  <p>${escapeHtml(leagueInfo.name)} fixtures, live scores and results, with xG, shot maps and player ratings for every match.</p>
  ${matchesHtml}
  <p><a href="${paths.table(espnSlug)}">${escapeHtml(leagueInfo.name)} table</a></p>
  ${siteLinksHtml()}
</main>`;
      }
    } else if (kind === 'table') {
      const espnSlug = fromUrlName(name) || (LEAGUE_SEO_DATA[name] ? name : null);
      if (espnSlug && !fromUrlName(name)) {
        // /league/eng.1 → /league/premier-league (one URL per page)
        res.setHeader('Location', kind === 'table' ? paths.table(espnSlug) : paths.league(espnSlug));
        return res.status(301).end();
      }
      if (!espnSlug) {
        statusCode = 404;
        cacheControl = 'public, s-maxage=300';
        pageData = { kind: 'notfound' };
        bodyHtml = `<main class="seo-shell"><nav><a href="/">Matchday Arena</a></nav><h1>Competition table not found</h1><p><a href="/">Return to Home</a></p></main>`;
      } else {
        const leagueInfo = LEAGUE_SEO_DATA[espnSlug];
        pageData = {
          kind: 'table',
          espnSlug,
          name: leagueInfo?.name,
          season: querySeason,
        };
        cacheControl = 'public, s-maxage=3600, stale-while-revalidate=86400';
        let tableHtml = '';
        try {
          const seasonQs = /^\d{4}$/.test(String(querySeason || '')) ? `?season=${querySeason}` : '';
          const standings = await fetchEspn(`https://site.api.espn.com/apis/v2/sports/soccer/${espnSlug}/standings${seasonQs}`, req);
          tableHtml = standings?.notFound ? '' : standingsTableHtml(standings);
        } catch {
          tableHtml = '';
        }
        bodyHtml = `<main class="seo-shell">
  <nav><a href="/">Matchday Arena</a> › <a href="${paths.league(espnSlug)}">${escapeHtml(leagueInfo.name)}</a></nav>
  <h1>${escapeHtml(leagueInfo.name)} Table</h1>
  <p>Live ${escapeHtml(leagueInfo.name)} standings: points, goal difference and form, updated during matches. Open a team for its fixtures, results and squad.</p>
  ${tableHtml}
  <p><a href="${paths.league(espnSlug)}">${escapeHtml(leagueInfo.name)} scores and fixtures</a></p>
  ${siteLinksHtml()}
</main>`;
      }
    } else if (kind === 'stats') {
      const espnSlug = fromUrlName(name) || (LEAGUE_SEO_DATA[name] ? name : null);
      if (espnSlug && !fromUrlName(name)) {
        res.setHeader('Location', paths.stats(espnSlug));
        return res.status(301).end();
      }
      if (!espnSlug) {
        statusCode = 404;
        cacheControl = 'public, s-maxage=300';
        pageData = { kind: 'notfound' };
        bodyHtml = `<main class="seo-shell"><nav><a href="/">Matchday Arena</a></nav><h1>Competition not found</h1><p><a href="/">Return to Home</a></p>${siteLinksHtml()}</main>`;
      } else {
        const leagueInfo = LEAGUE_SEO_DATA[espnSlug];
        cacheControl = 'public, s-maxage=3600, stale-while-revalidate=86400';
        let leaders = null;
        try {
          const seasonQs = /^\d{4}$/.test(String(querySeason || '')) ? `?season=${querySeason}` : '';
          const json = await fetchEspn(`https://site.api.espn.com/apis/site/v2/sports/soccer/${espnSlug}/statistics${seasonQs}`, req);
          leaders = json?.notFound ? null : parseSiteLeaders(json);
        } catch {
          leaders = null;
        }
        const first = leaders?.goals?.[0];
        pageData = {
          kind: 'stats',
          espnSlug,
          name: leagueInfo?.name,
          season: querySeason,
          leader: first ? { name: first.name, value: first.value } : null,
        };
        bodyHtml = `<main class="seo-shell">
  <nav><a href="/">Matchday Arena</a> › <a href="${paths.league(espnSlug)}">${escapeHtml(leagueInfo.name)}</a></nav>
  <h1>${escapeHtml(leagueInfo.name)} top scorers and stats</h1>
  <p>Top scorers, assists and goal contributions in the ${escapeHtml(leagueInfo.name)} this season, plus shots on target, saves, cards and team stats. Open a player for their season numbers.</p>
  ${leaders ? leadersHtml(leaders, leagueInfo.name) : ''}
  <p><a href="${paths.table(espnSlug)}">${escapeHtml(leagueInfo.name)} table</a> · <a href="${paths.league(espnSlug)}">${escapeHtml(leagueInfo.name)} scores and fixtures</a></p>
  ${siteLinksHtml()}
</main>`;
      }
    } else if (kind === 'player') {
      const json = await fetchEspn(`https://site.api.espn.com/apis/common/v3/sports/soccer/all/athletes/${id}`, req);
      const parsed = json && !json.notFound ? playerFromEspn(json) : null;
      if (!parsed?.name) {
        statusCode = 404;
        cacheControl = 'public, s-maxage=300';
        pageData = { kind: 'notfound' };
        bodyHtml = `<main class="seo-shell"><nav><a href="/">Matchday Arena</a></nav><h1>Player not found</h1><p><a href="/players">Search players</a></p>${siteLinksHtml()}</main>`;
      } else {
        const canonicalSlug = slugify(parsed.name);
        if (canonicalSlug && slug !== canonicalSlug) {
          res.setHeader('Location', paths.player(parsed));
          return res.status(301).end();
        }
        pageData = parsed;
        cacheControl = 'public, s-maxage=21600, stale-while-revalidate=86400';
        bodyHtml = playerPageHtml(parsed);
      }
    } else if (kind === 'static' && staticPage === 'ballon-dor') {
      const { default: data } = await import('../../src/data/ballonDor.js');
      const { year } = req.query;
      const picked = year ? ballonDorYear(data, year) : null;
      if (year && !picked) {
        statusCode = 404;
        cacheControl = 'public, s-maxage=300';
        pageData = { kind: 'notfound' };
        bodyHtml = `<main class="seo-shell"><nav><a href="/">Matchday Arena</a></nav><h1>No ranking for that year</h1><p><a href="${paths.ballonDor()}">Every Ballon d'Or winner</a></p>${siteLinksHtml()}</main>`;
      } else {
        pageData = { kind: 'static', page: 'ballon-dor', year: picked?.year ?? null, winner: picked?.rows.find((r) => r.rank === 1)?.name || null };
        cacheControl = 'public, s-maxage=86400';
        bodyHtml = ballonDorHtml(data, picked?.year);
      }
    } else if (kind === 'static') {
      pageData = { kind: 'static', page: staticPage };
      cacheControl = 'public, s-maxage=86400';

      bodyHtml = staticPageHtml(staticPage);
    } else {
      // notfound
      statusCode = 404;
      cacheControl = 'public, s-maxage=300';
      pageData = { kind: 'notfound' };
      bodyHtml = `<main class="seo-shell">
  <nav><a href="/">Matchday Arena</a></nav>
  <h1>Page Not Found</h1>
  <p>The page you are looking for does not exist or has been moved.</p>
  <p><a href="/">Back to Home</a></p>
  ${siteLinksHtml()}
</main>`;
    }
  } catch {
    // ESPN down or slow: still serve the app (it loads its own data), but as
    // "try again later" and noindex, so search engines don't file this URL as a
    // copy of the home page.
    statusCode = 503;
    cacheControl = 'no-store';
    res.setHeader('Retry-After', '120');
    pageData = { kind: 'unavailable' };
    bodyHtml = '';
  }

  const head = buildHead(pageData, siteUrl);
  const headHtml = renderHeadTags(head);

  let filledHtml = template.replace(
    /<!--seo-head-->[\s\S]*?<!--\/seo-head-->/,
    headHtml
  );

  // index.html carries the home page's text between the markers; other pages replace it.
  filledHtml = filledHtml.replace(/<!--seo-body-->[\s\S]*?<!--\/seo-body-->/, () => bodyHtml);

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.status(statusCode).send(filledHtml);
}
