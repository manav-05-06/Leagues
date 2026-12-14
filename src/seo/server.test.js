import test from 'node:test';
import assert from 'node:assert/strict';
import robotsHandler from '../../api/seo/robots.js';
import sitemapHandler from '../../api/seo/sitemap.js';
import pageHandler from '../../api/seo/page.js';

function createMockRes() {
  const headers = {};
  let statusCode = 200;
  let body = '';
  return {
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    send(content) {
      body = content;
      return this;
    },
    end() {
      return this;
    },
    getHeaders: () => headers,
    getStatusCode: () => statusCode,
    getBody: () => body,
  };
}

test('robotsHandler outputs valid robots.txt for production and non-production', () => {
  const originalEnv = process.env.VERCEL_ENV;
  const originalSite = process.env.SITE_URL;

  try {
    // Production
    process.env.VERCEL_ENV = 'production';
    process.env.SITE_URL = 'https://matchdayarena.com';
    const resProd = createMockRes();
    robotsHandler({}, resProd);
    assert.equal(resProd.getStatusCode(), 200);
    assert.match(resProd.getBody(), /User-agent: \*/);
    assert.match(resProd.getBody(), /Disallow: \/api\//);
    assert.match(resProd.getBody(), /Sitemap: https:\/\/matchdayarena\.com\/sitemap\.xml/);

    // Non-production
    process.env.VERCEL_ENV = 'preview';
    const resPrev = createMockRes();
    robotsHandler({}, resPrev);
    assert.equal(resPrev.getStatusCode(), 200);
    assert.match(resPrev.getBody(), /Disallow: \/\n/);
  } finally {
    if (originalEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = originalEnv;

    if (originalSite === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = originalSite;
  }
});

test('sitemapHandler outputs valid sitemap index and pages.xml', async () => {
  // 1. Index sitemap
  const resIndex = createMockRes();
  await sitemapHandler({ query: { file: 'index' } }, resIndex);
  assert.equal(resIndex.getStatusCode(), 200);
  assert.equal(resIndex.getHeaders()['content-type'], 'application/xml; charset=utf-8');
  assert.match(resIndex.getBody(), /<sitemapindex/);
  assert.match(resIndex.getBody(), /pages\.xml<\/loc>/);
  assert.match(resIndex.getBody(), /teams\.xml<\/loc>/);
  assert.match(resIndex.getBody(), /matches-\d{4}-\d{2}\.xml<\/loc>/);

  // 2. Pages sitemap
  const resPages = createMockRes();
  await sitemapHandler({ query: { file: 'pages.xml' } }, resPages);
  assert.equal(resPages.getStatusCode(), 200);
  assert.match(resPages.getBody(), /<urlset/);
  assert.match(resPages.getBody(), /\/league\/premier-league<\/loc>/);
  assert.match(resPages.getBody(), /\/league\/premier-league\/table<\/loc>/);
  assert.match(resPages.getBody(), /\/tactics<\/loc>/);
  assert.match(resPages.getBody(), /\/replay<\/loc>/);
  assert.match(resPages.getBody(), /\/about<\/loc>/);
});

test('pageHandler renders server-rendered HTML shell for static, league, table, and 404', async () => {
  // 1. Static tactics page
  const resTactics = createMockRes();
  await pageHandler({ query: { kind: 'static', page: 'tactics' } }, resTactics);
  assert.equal(resTactics.getStatusCode(), 200);
  assert.match(resTactics.getBody(), /<title>Football tactics board: set up both teams/);
  assert.match(resTactics.getBody(), /<main class="seo-shell">/);
  assert.match(resTactics.getBody(), /<h1>Football tactics board<\/h1>/);
  // Every server page links to every competition and its table.
  assert.match(resTactics.getBody(), /href="\/league\/premier-league\/table"/);
  assert.match(resTactics.getBody(), /href="\/league\/serie-a"/);
  assert.ok(!resTactics.getBody().includes('<!--home-shell-->'));
  assert.ok(!resTactics.getBody().includes('<!--seo-body-->'));

  // 1b. Static live, players, saved pages
  const resLive = createMockRes();
  await pageHandler({ query: { kind: 'static', page: 'live' } }, resLive);
  assert.equal(resLive.getStatusCode(), 200);
  assert.match(resLive.getBody(), /<title>Live football scores now \| Matchday Arena<\/title>/);
  assert.match(resLive.getBody(), /<meta name="robots" content="noindex,follow">/);
  assert.match(resLive.getBody(), /<h1>Live football scores<\/h1>/);

  const resPlayers = createMockRes();
  await pageHandler({ query: { kind: 'static', page: 'players' } }, resPlayers);
  assert.equal(resPlayers.getStatusCode(), 200);
  assert.match(resPlayers.getBody(), /<title>Search football players \| Matchday Arena<\/title>/);
  assert.match(resPlayers.getBody(), /<meta name="robots" content="noindex,follow">/);
  assert.match(resPlayers.getBody(), /<h1>Search football players<\/h1>/);

  const resSaved = createMockRes();
  await pageHandler({ query: { kind: 'static', page: 'saved' } }, resSaved);
  assert.equal(resSaved.getStatusCode(), 200);
  assert.match(resSaved.getBody(), /<title>Your saved matches \| Matchday Arena<\/title>/);
  assert.match(resSaved.getBody(), /<meta name="robots" content="noindex,follow">/);
  assert.match(resSaved.getBody(), /<h1>Saved matches<\/h1>/);

  const resStats = createMockRes();
  await pageHandler({ query: { kind: 'static', page: 'stats' } }, resStats);
  assert.equal(resStats.getStatusCode(), 200);
  assert.match(resStats.getBody(), /<title>Site stats \| Matchday Arena<\/title>/);
  assert.match(resStats.getBody(), /<meta name="robots" content="noindex,follow">/);

  // 2. League page
  const resLeague = createMockRes();
  await pageHandler({ query: { kind: 'league', name: 'premier-league' } }, resLeague);
  assert.equal(resLeague.getStatusCode(), 200);
  assert.match(resLeague.getBody(), /<title>Premier League scores and fixtures/);
  assert.match(resLeague.getBody(), /<h1>Premier League<\/h1>/);

  // 3. Table page
  const resTable = createMockRes();
  await pageHandler({ query: { kind: 'table', name: 'premier-league' } }, resTable);
  assert.equal(resTable.getStatusCode(), 200);
  assert.match(resTable.getBody(), /<title>Premier League table/);
  assert.match(resTable.getBody(), /<h1>Premier League Table<\/h1>/);

  // 4. 404 Not Found
  const resNotFound = createMockRes();
  await pageHandler({ query: { kind: 'notfound' } }, resNotFound);
  assert.equal(resNotFound.getStatusCode(), 404);
  assert.match(resNotFound.getBody(), /<meta name="robots" content="noindex,follow">/);
  assert.match(resNotFound.getBody(), /<h1>Page Not Found<\/h1>/i);
});

/* ---------- Unknown ids and ESPN outages (found by poking the live site) ---------- */
import { seoEspnDeps } from '../../api/seo/_espn.js';

async function pageWithEspn(query, answer) {
  const saved = { ...seoEspnDeps };
  seoEspnDeps.env = () => ({});
  seoEspnDeps.fetch = async (url) => answer(String(url));
  try {
    const res = createMockRes();
    await pageHandler({ query, headers: {} }, res);
    return res;
  } finally {
    Object.assign(seoEspnDeps, saved);
  }
}
const espnJson = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('a match or player id ESPN has never had is a 404, not a copy of the home page', async () => {
  // ESPN answers 400 for these, not 404.
  const match = await pageWithEspn({ kind: 'match', id: '999999999999' }, () => espnJson({ code: 400 }, 400));
  assert.equal(match.getStatusCode(), 404);
  assert.match(match.getBody(), /<meta name="robots" content="noindex/);

  const player = await pageWithEspn({ kind: 'player', id: '0' }, () => espnJson({ code: 400 }, 400));
  assert.equal(player.getStatusCode(), 404);
});

test('an unknown team id (ESPN sends an empty {}) is a 404', async () => {
  const team = await pageWithEspn({ kind: 'team', id: '99999999' }, () => espnJson({}));
  assert.equal(team.getStatusCode(), 404);
  assert.match(team.getBody(), /<h1>Team not found<\/h1>/);
});

test('when ESPN is down the app still loads, as a noindex 503 to retry later', async () => {
  const down = await pageWithEspn({ kind: 'match', id: '401882769' }, () => espnJson({}, 502));
  assert.equal(down.getStatusCode(), 503);
  assert.equal(down.getHeaders()['retry-after'], '120');
  assert.equal(down.getHeaders()['cache-control'], 'no-store');
  assert.match(down.getBody(), /<meta name="robots" content="noindex/);
  assert.match(down.getBody(), /<div id="root">/);
});
