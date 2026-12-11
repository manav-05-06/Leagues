import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchPlayerPhotos, photoKey } from './players.js';

// A stand-in for Wikipedia's API: exact titles (with redirects) and the search.
const PAGES = {
  'David Raya': { title: 'David Raya', description: 'Spanish footballer (born 1995)', thumbnail: { source: 'raya.jpg' } },
  'Gabriel (footballer, born 1997)': { title: 'Gabriel (footballer, born 1997)', description: 'Brazilian footballer (born 1997)', thumbnail: { source: 'gabriel.jpg' } },
  'Ben White': { title: 'Ben White', description: 'Topics referred to by the same term' },
  'Ben White (footballer)': { title: 'Ben White (footballer)', description: 'English footballer (born 1997)', thumbnail: { source: 'white.jpg' } },
};
const REDIRECTS = { 'Gabriel Magalhães (footballer, born 1997)': 'Gabriel (footballer, born 1997)', 'Gabriel Magalhães': 'Gabriel (footballer, born 1997)' };

function stub() {
  const calls = [];
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    calls.push(u);
    const p = u.searchParams;
    if (p.get('titles')) {
      const titles = p.get('titles').split('|');
      const redirects = titles.filter((t) => REDIRECTS[t]).map((t) => ({ from: t, to: REDIRECTS[t] }));
      const pages = titles.map((t) => PAGES[REDIRECTS[t] || t] || { title: t, missing: true });
      return { ok: true, json: async () => ({ query: { redirects, pages } }) };
    }
    // search: finds nothing for anyone else
    return { ok: true, json: async () => ({ query: { pages: [] } }) };
  };
  return calls;
}

test('fetchPlayerPhotos: one batched title lookup, a redirect, a namesake page skipped, search only for the rest', async () => {
  const calls = stub();
  const players = [
    { name: 'David Raya', born: 1995 },
    { name: 'Gabriel Magalhães', born: 1997 },
    { name: 'Ben White', born: 1997 },
    { name: 'Jack Porter', born: 2008 },
    { name: 'David Raya', born: 1995 },
  ];
  const out = await fetchPlayerPhotos(players);
  assert.equal(out[photoKey(players[0])], 'raya.jpg');
  assert.equal(out[photoKey(players[1])], 'gabriel.jpg', 'through the redirect');
  assert.equal(out[photoKey(players[2])], 'white.jpg', 'the disambiguation page is skipped');
  assert.equal(out[photoKey(players[3])], '');
  const batches = calls.filter((u) => u.searchParams.get('titles')?.includes('|'));
  assert.equal(batches.length, 1, 'four players, eleven titles: one request');
  const searches = calls.filter((u) => u.searchParams.get('generator') === 'search');
  assert.deepEqual(searches.map((u) => u.searchParams.get('gsrsearch')), ['Jack Porter footballer'], 'only the one not found');
});
