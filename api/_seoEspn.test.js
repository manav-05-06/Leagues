// The server pages' ESPN requests (api/seo/_espn.js) go through the site's
// shared ESPN cache, and never round it when it is there but failing.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { espnGet, seoEspnDeps } from './seo/_espn.js';
import sitemapHandler from './seo/sitemap.js';
import pageHandler from './seo/page.js';

const SITE = 'https://leagues.example';
const PROD_ENV = { VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'leagues.example' };
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', ...headers },
});
const cached = (body, status = 200) => json(body, status, { 'x-matchday-cache': 'espn' });

let calls;
let answer;
const saved = { ...seoEspnDeps };
beforeEach(() => {
  calls = [];
  answer = () => cached({});
  seoEspnDeps.env = () => PROD_ENV;
  seoEspnDeps.fetch = async (url, opts) => { calls.push({ url: String(url), opts }); return answer(String(url)); };
});
afterEach(() => Object.assign(seoEspnDeps, saved));

const viaCache = (url) => `${SITE}/api/espn?url=${encodeURIComponent(url)}`;

test('espnGet: asks the shared cache, once, and reads its JSON', async () => {
  answer = () => cached({ header: { id: '1' } });
  const res = await espnGet(`${ESPN}/all/summary?event=1`);
  assert.deepEqual(res, { status: 200, ok: true, data: { header: { id: '1' } } });
  assert.deepEqual(calls.map((c) => c.url), [viaCache(`${ESPN}/all/summary?event=1`)]);
});

test('espnGet: the cache’s not-found and ESPN-refusing answers are passed on, ESPN is not asked', async () => {
  answer = () => cached({ error: 'nope' }, 404);
  assert.deepEqual(await espnGet(`${ESPN}/all/teams/0`), { status: 404, ok: false, data: null });
  answer = () => cached({ error: 'refusing', blocked: true }, 503);
  assert.equal((await espnGet(`${ESPN}/all/teams/1`)).status, 503);
  assert.ok(calls.every((c) => c.url.startsWith(`${SITE}/api/espn?`)));
});

test('espnGet: a failing cache (timeout, 5xx) is an error, not a direct ESPN request', async () => {
  answer = () => new Response('FUNCTION_INVOCATION_TIMEOUT', { status: 504, headers: { 'content-type': 'text/plain' } });
  await assert.rejects(espnGet(`${ESPN}/all/teams/2`), /cache failed \(HTTP 504\)/);
  assert.equal(calls.length, 1);
});

test('espnGet: no cache to reach (local run, preview behind a login) goes to ESPN directly', async () => {
  // No site address known.
  seoEspnDeps.env = () => ({});
  answer = () => json({ team: { id: '3' } });
  assert.deepEqual((await espnGet(`${ESPN}/all/teams/3`)).data, { team: { id: '3' } });
  assert.equal(calls[0].url, `${ESPN}/all/teams/3`);
  assert.match(calls[0].opts.headers['User-Agent'], /LeaguesMatchAnalytics/);

  // A preview deployment: Vercel's login page answers for the cache.
  calls = [];
  answer = (url) => (url.includes('/api/espn') ? new Response('<html>Log in</html>', { status: 401, headers: { 'content-type': 'text/html' } }) : json({ ok: 1 }));
  const res = await espnGet(`${ESPN}/all/teams/4`, { req: { headers: { host: 'leagues-git-x.vercel.app' } } });
  assert.deepEqual(res.data, { ok: 1 });
  assert.deepEqual(calls.map((c) => c.url), [
    `https://leagues-git-x.vercel.app/api/espn?url=${encodeURIComponent(`${ESPN}/all/teams/4`)}`,
    `${ESPN}/all/teams/4`,
  ]);
});

test('espnGet: only ESPN addresses the cache serves', async () => {
  await assert.rejects(espnGet('https://evil.example/x'), /Not an ESPN address/);
  assert.equal(calls.length, 0);
});

function mockRes() {
  const out = { headers: {}, statusCode: 200, body: '' };
  out.setHeader = (k, v) => { out.headers[k.toLowerCase()] = v; };
  out.status = (c) => { out.statusCode = c; return out; };
  out.send = (b) => { out.body = b; return out; };
  out.end = (b) => { if (b) out.body = b; return out; };
  return out;
}

test('sitemap: the team list is read through the shared cache', async () => {
  answer = (url) => cached({ sports: [{ leagues: [{ teams: [{ team: { id: '359', displayName: 'Arsenal' } }] }] }] }, 200, url);
  const res = mockRes();
  await sitemapHandler({ query: { file: 'teams.xml' }, headers: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /\/team\/359\/arsenal/);
  assert.ok(calls.length > 0);
  assert.ok(calls.every((c) => c.url.startsWith(`${SITE}/api/espn?url=`)), 'no direct ESPN requests');
});

test('server page: a player page reads ESPN through the shared cache, without retrying a refusal', async () => {
  answer = () => cached({ error: 'refusing', blocked: true }, 503);
  const res = mockRes();
  await pageHandler({ query: { kind: 'player', id: '990001' }, headers: {} }, res);
  assert.deepEqual(calls.map((c) => c.url), [viaCache('https://site.api.espn.com/apis/common/v3/sports/soccer/all/athletes/990001')]);
});
