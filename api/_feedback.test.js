// Feedback: api/feedback.js end to end, with Redis and the file store faked.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { BlobNotFoundError } from '@vercel/blob';
import feedback, { feedbackDeps, itemKey, LIST_KEY, MESSAGES_PER_IP_DAILY, UPLOADS_DAILY, UPLOADS_PER_IP_DAILY } from './feedback.js';
import { cleanFeedback, cleanPage, fileProblem, MAX_FILE_BYTES } from '../src/ui/feedback.js';

const env = { ...process.env };
const originalFetch = globalThis.fetch;
const originalDeps = { ...feedbackDeps };
let store;
let files;
let asked;

function run([cmd, key, ...args]) {
  if (cmd === 'INCR') { store[key] = Number(store[key] || 0) + 1; return store[key]; }
  if (cmd === 'EXPIRE') return 1;
  if (cmd === 'SET') { store[key] = args[0]; return 'OK'; }
  if (cmd === 'GET') return store[key] ?? null;
  if (cmd === 'MGET') return [key, ...args].map((k) => store[k] ?? null);
  if (cmd === 'DEL') { delete store[key]; return 1; }
  const z = (store[key] ??= {});
  if (cmd === 'ZADD') { z[args[1]] = Number(args[0]); return 1; }
  if (cmd === 'ZREM') { delete z[args[0]]; return 1; }
  if (cmd === 'ZREMRANGEBYSCORE') { for (const [m, v] of Object.entries(z)) if (v <= args[1]) delete z[m]; return 0; }
  if (cmd === 'ZREVRANGE') return Object.entries(z).sort((a, b) => b[1] - a[1]).map(([m]) => m).slice(args[0], args[1] + 1);
  throw new Error(`unexpected ${cmd}`);
}

beforeEach(() => {
  store = {};
  files = {};
  asked = [];
  let n = 0;
  Object.assign(process.env, { UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 't', STATS_SECRET: 's3cret', BLOB_STORE_ID: 'store_test123' });
  globalThis.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    const out = String(url).endsWith('/pipeline') ? body.map((c) => ({ result: run(c) })) : { result: run(body) };
    return new Response(JSON.stringify(out));
  };
  Object.assign(feedbackDeps, {
    now: () => Date.parse('2026-12-16T10:00:00Z') + n,
    uuid: () => `00000000-0000-4000-8000-${String(n += 1).padStart(12, '0')}`,
    head: async (p) => { if (!files[p]) throw new BlobNotFoundError(); return files[p]; },
    del: async (p) => { delete files[p]; },
    // Vercel's answer, faked; the links are made by the real library.
    issueSignedToken: async (o) => {
      asked.push(o);
      const scope = { storeId: 'test123', ...o, validUntil: Date.now() + 60_000 };
      return { delegationToken: `${Buffer.from(JSON.stringify(scope)).toString('base64url')}.sig`, clientSigningToken: 'signing-secret', validUntil: scope.validUntil };
    },
    presignUrl: (signed, o) => originalDeps.presignUrl(signed, { ...o, validUntil: undefined }),
  });
});
afterEach(() => {
  process.env = { ...env };
  globalThis.fetch = originalFetch;
  Object.assign(feedbackDeps, originalDeps);
});

async function call(method, { body, query = {}, headers = {} } = {}) {
  const res = {
    statusCode: 200, setHeader() {},
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
  await feedback({ method, body, query, headers: { origin: 'https://site.test', host: 'site.test', 'x-forwarded-for': '203.0.113.7', 'user-agent': 'TestBrowser 1', ...headers } }, res);
  return res;
}
const post = (body, headers) => call('POST', { body, headers });
const owner = (method, query) => call(method, { query, headers: { authorization: 'Bearer s3cret' } });
const messages = async () => (await owner('GET')).body.items;

test('a message with an attachment: sent, read, opened and deleted', async () => {
  const up = await post({ action: 'upload', name: 'My shot.PNG', size: 5000 });
  assert.equal(up.statusCode, 200);
  assert.match(up.body.pathname, /^feedback\/[0-9a-f-]{36}\.png$/);
  assert.deepEqual(asked[0].operations, ['put']);
  assert.equal(asked[0].pathname, up.body.pathname);
  assert.equal(asked[0].maximumSizeInBytes, 10 * 1024 * 1024);
  assert.deepEqual(asked[0].allowedContentTypes, ['image/png']);
  const params = new URL(up.body.url).searchParams;
  assert.equal(params.get('pathname'), up.body.pathname);
  assert.equal(params.get('vercel-blob-ttl-days'), '90');
  assert.ok(params.get('vercel-blob-signature'));
  assert.ok(!JSON.stringify(up.body).includes('signing-secret'));

  files[up.body.pathname] = { size: 4321, contentType: 'image/png' };
  const sent = await post({ kind: 'bug', message: ' The table\nis wrong ', email: 'fan@example.com', page: '/league/premier-league/table?x=1', file: { pathname: up.body.pathname, name: 'C:\\pics\\My shot.PNG', size: 1 } });
  assert.deepEqual(sent.body, { ok: true });

  const [item] = await messages();
  assert.equal(item.message, 'The table\nis wrong');
  assert.equal(item.page, '/league/premier-league/table');
  assert.equal(item.browser, 'TestBrowser 1');
  assert.deepEqual(item.file, { pathname: up.body.pathname, name: 'My shot.PNG', size: 4321, type: 'image/png' });

  const link = await owner('GET', { file: item.id });
  assert.ok(link.body.url.startsWith(`https://test123.private.blob.vercel-storage.com/${up.body.pathname}?`), link.body.url);
  assert.deepEqual(asked[1].operations, ['get']);

  assert.equal((await owner('DELETE', { id: item.id })).statusCode, 200);
  assert.deepEqual(files, {});
  assert.equal(store[itemKey(item.id)], undefined);
  assert.deepEqual(store[LIST_KEY], {});
});

test('only the owner can read, open or delete', async () => {
  await post({ message: 'Hello there' });
  const [{ id }] = await messages();
  for (const [method, query] of [['GET', {}], ['GET', { file: id }], ['DELETE', { id }]]) {
    assert.equal((await call(method, { query })).statusCode, 401);
    assert.equal((await call(method, { query, headers: { authorization: 'Bearer nope' } })).statusCode, 401);
  }
  assert.equal((await messages()).length, 1);
});

test('refuses other sites, empty messages, bad emails and filled-in traps', async () => {
  assert.equal((await post({ message: 'Hello there' }, { origin: 'https://evil.test' })).statusCode, 403);
  assert.equal((await post({ message: '  a ' })).statusCode, 400);
  assert.equal((await post({ message: 'Hello there', email: 'nope' })).statusCode, 400);
  assert.equal((await post({ message: 'Buy now!', website: 'http://spam.test' })).statusCode, 200);
  assert.deepEqual(await messages(), []);
});

test('refuses attachments that are too big, of another kind, made up or missing', async () => {
  assert.equal((await post({ action: 'upload', name: 'a.mp4', size: MAX_FILE_BYTES })).statusCode, 200);
  assert.equal((await post({ action: 'upload', name: 'a.mp4', size: MAX_FILE_BYTES + 1 })).statusCode, 400);
  for (const name of ['a.svg', 'a.html', 'a.exe', 'png', 'a.constructor', undefined]) {
    assert.equal((await post({ action: 'upload', name, size: 10 })).statusCode, 400, String(name));
  }
  for (const pathname of ['other/secret.png', 'feedback/../x.png', undefined, 'feedback/00000000-0000-4000-8000-000000000099.png']) {
    assert.equal((await post({ message: 'Hello there', file: { pathname, name: 'a.png' } })).statusCode, 400, String(pathname));
  }
  assert.deepEqual(await messages(), []);
});

test('without a file store, messages still work and attachments say why not', async () => {
  delete process.env.BLOB_STORE_ID;
  const up = await post({ action: 'upload', name: 'a.png', size: 10 });
  assert.equal(up.statusCode, 503);
  assert.match(up.body.error, /without one/);
  assert.equal((await post({ message: 'Hello there' })).statusCode, 200);
  assert.equal((await owner('GET')).body.files, false);
});

test('when Vercel refuses an upload link, says to send the message without a file', async (t) => {
  t.mock.method(console, 'error', () => {});
  feedbackDeps.issueSignedToken = async () => { throw new Error('No blob credentials found'); };
  const up = await post({ action: 'upload', name: 'a.png', size: 10 });
  assert.equal(up.statusCode, 503);
  assert.match(up.body.error, /without one/);
});

test('an attachment past its 90 days says so', async () => {
  files['feedback/00000000-0000-4000-8000-0000000000aa.png'] = { size: 1, contentType: 'image/png' };
  await post({ message: 'Hello there', file: { pathname: 'feedback/00000000-0000-4000-8000-0000000000aa.png', name: 'a.png' } });
  files = {};
  const [{ id }] = await messages();
  const res = await owner('GET', { file: id });
  assert.equal(res.statusCode, 404);
  assert.match(res.body.error, /90 days/);
});

test('limits messages and uploads per network, and uploads overall', async () => {
  for (let i = 0; i < MESSAGES_PER_IP_DAILY; i += 1) assert.equal((await post({ message: 'Hello there' })).statusCode, 200);
  assert.equal((await post({ message: 'Hello there' })).statusCode, 429);
  assert.equal((await post({ message: 'Hello there' }, { 'x-forwarded-for': '198.51.100.1' })).statusCode, 200);

  const upload = (ip) => post({ action: 'upload', name: 'a.png', size: 10 }, { 'x-forwarded-for': ip });
  for (let i = 0; i < UPLOADS_PER_IP_DAILY; i += 1) assert.equal((await upload('192.0.2.1')).statusCode, 200);
  assert.equal((await upload('192.0.2.1')).statusCode, 429);
  for (let i = UPLOADS_PER_IP_DAILY; i < UPLOADS_DAILY; i += 1) assert.equal((await upload(`192.0.3.${i}`)).statusCode, 200);
  assert.equal((await upload('192.0.4.1')).statusCode, 429);
});

test('cleaning: pages are our own, unknown kinds become "other"', () => {
  assert.equal(cleanPage('//evil.test/x'), '');
  assert.equal(cleanPage('https://evil.test'), '');
  assert.equal(cleanPage('/match/1#a'), '/match/1');
  assert.equal(cleanFeedback({ message: 'Hello there', kind: 'x' }).value.kind, 'other');
  assert.equal(fileProblem({ name: 'IMG_1.HEIC', size: 5 }), '');
  assert.match(fileProblem({ name: 'a.mov', size: 12 * 1024 * 1024 }), /12\.0 MB/);
});
