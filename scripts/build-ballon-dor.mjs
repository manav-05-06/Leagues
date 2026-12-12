// Builds src/data/ballonDor.js: every men's Ballon d'Or ranking since 1956,
// from Wikipedia's page for each year, with each player's birth year and ESPN
// id from Wikidata (so a player page finds its own entries).
//
//   node scripts/build-ballon-dor.mjs [lastYear] [cacheDir]
//
// Run it after each year's ceremony. Wikipedia asks scripts to go slowly: with
// an empty cache it takes about ten minutes. Pages are kept in cacheDir; delete
// one there to fetch it again.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Window } from 'happy-dom';
import { nameKey } from '../src/ui/playerCard.js';

const FIRST = 1956;
const CANCELLED = [2020]; // no award, because of the pandemic
const LAST = Number(process.argv[2]) || new Date().getFullYear();
const CACHE = process.argv[3] || path.join(os.tmpdir(), 'ballon-dor');
const OUT = new URL('../src/data/ballonDor.js', import.meta.url);

const wait = (s) => new Promise((r) => { setTimeout(r, s * 1000); });

async function getJson(url, tries = 6) {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url, { headers: { 'user-agent': 'ballon-dor-table/1.0' } });
    const text = await res.text();
    if (res.ok) {
      try {
        const json = JSON.parse(text);
        if (!json.error) return json;
        if (json.error.code === 'missingtitle') return null;
      } catch { /* a plain-text "too many requests" */ }
    }
    await wait(Number(res.headers.get('retry-after')) || 30 * (i + 1));
  }
  throw new Error(`No answer from ${url}`);
}

async function yearPage(year) {
  const file = path.join(CACHE, `${year}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')).parse;
  const json = await getJson(`https://en.wikipedia.org/w/api.php?action=parse&format=json&formatversion=2&redirects=1&prop=text&maxlag=5&page=${year}_Ballon_d%27Or`);
  if (!json?.parse) return null;
  fs.writeFileSync(file, JSON.stringify(json));
  await wait(5);
  return json.parse;
}

const clean = (s) => String(s || '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();

/** A table as rows of cells, with rowspan and colspan filled in. */
function grid(table) {
  const rows = [];
  [...table.querySelectorAll('tr')].forEach((tr, y) => {
    rows[y] ||= [];
    let x = 0;
    for (const cell of tr.children) {
      while (rows[y][x]) x += 1;
      const w = Number(cell.getAttribute('colspan')) || 1;
      const h = Number(cell.getAttribute('rowspan')) || 1;
      for (let dy = 0; dy < h; dy++) {
        rows[y + dy] ||= [];
        for (let dx = 0; dx < w; dx++) rows[y + dy][x + dx] = cell;
      }
      x += w;
    }
  });
  return rows;
}

const articleLinks = (cell) => [...(cell?.querySelectorAll('a') || [])]
  .filter((a) => !a.querySelector('img') && clean(a.textContent) && !/^#/.test(a.getAttribute('href') || ''));
const linkTitle = (a) => decodeURIComponent((a.getAttribute('href') || '').replace(/^\/wiki\//, '').replace(/#.*$/, '')).replace(/_/g, ' ');

const SAME = { USSR: 'Soviet Union', 'SFR Yugoslavia': 'Yugoslavia', Ireland: 'Republic of Ireland' };

/** "Denmark / Poland" for a player who switched; one name per country. */
function countries(cell) {
  const names = articleLinks(cell).map((a) => clean(a.textContent));
  return [...new Set((names.length ? names : [clean(cell?.textContent)]).map((n) => SAME[n] || n))].join(' / ');
}

/** The country of the flag beside a name, for the years without a nationality column. */
function flagCountry(cell) {
  const img = cell?.querySelector('img');
  const name = clean(img?.getAttribute('alt') || img?.closest('a')?.getAttribute('title'));
  return SAME[name] || name;
}

/** The men's ranking on a year's page: [{ rank, name, title, clubs, country, points }]. */
function ranking(html) {
  const { document } = new Window();
  document.body.innerHTML = html;
  const out = [];
  let heading = '';
  for (const el of document.querySelectorAll('h2, h3, h4, table.wikitable')) {
    if (el.tagName !== 'TABLE') { heading = clean(el.textContent); continue; }
    if (/women|féminin|feminin/i.test(heading)) continue;
    const [head, ...rows] = grid(el);
    const titles = head.map((c) => clean(c?.textContent).toLowerCase());
    const col = (re) => titles.findIndex((t) => re.test(t));
    const cPlayer = col(/^(player|name)$/);
    const cRank = col(/^rank$/);
    const cClub = col(/^club/);
    const cNat = col(/^(nationality|national team)$/);
    const cPts = col(/^(points|total|percent)/);
    if (cPlayer < 0 || cClub < 0) continue;
    // Tables without a rank are other awards, except the nominees who got no votes (2003-2006).
    if (cRank < 0 && !/non-voted/i.test(heading)) continue;
    if (cRank >= 0 && cPts < 0) continue;
    if (cRank >= 0 && out.length && !/ballon|ranking|voted/i.test(heading)) continue;
    for (const r of rows) {
      const a = articleLinks(r[cPlayer])[0];
      const name = clean(a?.textContent || r[cPlayer]?.textContent);
      if (!name || !r[cClub] || /^(player|name)$/i.test(name)) continue; // the heading can repeat
      const rank = cRank < 0 ? null : parseInt(clean(r[cRank]?.textContent), 10) || null;
      const pts = cPts < 0 ? '0' : clean(r[cPts]?.textContent).replace(/,/g, '');
      const clubs = articleLinks(r[cClub]).map((l) => clean(l.textContent));
      out.push({
        rank,
        name,
        title: a ? linkTitle(a) : '',
        clubs: [...new Set(clubs.length ? clubs : [clean(r[cClub].textContent)])].filter(Boolean),
        country: cNat < 0 ? flagCountry(r[cPlayer]) : countries(r[cNat]),
        points: /^\d/.test(pts) ? pts : '',
      });
    }
  }
  const seen = new Set();
  return out.filter((r) => !seen.has(r.title || r.name) && seen.add(r.title || r.name));
}

const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

/** Wikipedia title -> { born, espn } from Wikidata. */
async function people(titles) {
  const file = path.join(CACHE, 'people.json');
  const known = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  for (const part of chunks(titles.filter((t) => t && !known[t]), 50)) {
    const q = (await getJson(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', redirects: '1', prop: 'pageprops', ppprop: 'wikibase_item', maxlag: '5', titles: part.join('|'),
    })}`)).query;
    const moved = new Map([...(q.normalized || []), ...(q.redirects || [])].map((m) => [m.from, m.to]));
    const item = new Map((q.pages || []).map((p) => [p.title, p.pageprops?.wikibase_item]));
    const itemOf = (t) => { let x = t; for (let i = 0; i < 3 && moved.has(x); i++) x = moved.get(x); return item.get(x); };
    const ids = [...new Set(part.map(itemOf).filter(Boolean))];
    await wait(2);
    const ents = ids.length ? (await getJson(`https://www.wikidata.org/w/api.php?${new URLSearchParams({
      action: 'wbgetentities', format: 'json', props: 'claims', maxlag: '5', ids: ids.join('|'),
    })}`)).entities : {};
    for (const t of part) {
      const claims = ents[itemOf(t)]?.claims || {};
      const value = (p) => (claims[p] || []).filter((c) => c.rank !== 'deprecated').map((c) => c.mainsnak?.datavalue?.value)[0];
      known[t] = {
        item: itemOf(t) || null,
        born: Number(String(value('P569')?.time || '').slice(1, 5)) || null,
        espn: /^\d+$/.test(value('P3681') || '') ? value('P3681') : null,
      };
    }
    fs.writeFileSync(file, JSON.stringify(known));
    await wait(2);
  }
  return known;
}

/** Does ESPN's player have this birth year (give or take a time zone) and share a name? */
async function isPlayer(id, name, born) {
  const res = await fetch(`https://sports.core.api.espn.com/v2/sports/soccer/athletes/${id}`);
  await wait(0.5);
  if (res.status === 404 || res.status === 400) return false; // no such player
  if (!res.ok) throw new Error(`ESPN answered ${res.status}: try again later`);
  const a = await res.json();
  const year = Number(String(a.dateOfBirth || '').slice(0, 4));
  const words = new Set(nameKey(`${a.displayName} ${a.fullName}`).split(' '));
  return year === born && nameKey(name).split(' ').some((w) => w.length > 2 && words.has(w));
}

/**
 * A player's ESPN id, checked against ESPN: Wikidata's when it is right (some
 * are not), else, with `search`, the first answer of ESPN's search that fits.
 */
async function espnId({ name, born, guess }, search) {
  if (!born) return null;
  if (guess && await isPlayer(guess, name, born)) return guess;
  if (!search) return null;
  const res = await fetch(`https://site.api.espn.com/apis/search/v2?${new URLSearchParams({ query: name, limit: '20' })}`);
  await wait(0.5);
  if (!res.ok) throw new Error(`ESPN answered ${res.status}: try again later`);
  const found = ((await res.json()).results || []).find((r) => r.type === 'player')?.contents || [];
  const ids = found.filter((p) => p.sport === 'soccer').map((p) => String(p.uid).match(/~a:(\d+)/)?.[1]).filter(Boolean);
  for (const id of ids.slice(0, 4)) if (id !== guess && await isPlayer(id, name, born)) return id;
  return null;
}

fs.mkdirSync(CACHE, { recursive: true });
const years = [];
for (let year = LAST; year >= FIRST; year--) {
  if (CANCELLED.includes(year)) { years.push({ year, cancelled: true, rows: [] }); continue; }
  const page = await yearPage(year);
  const rows = page ? ranking(page.text) : [];
  // This year's page exists before the ceremony, without a ranking.
  if (!rows.some((r) => r.rank === 1)) {
    if (year === LAST) { console.warn(`${year}: no ranking yet, left out`); continue; }
    throw new Error(`${year}: no winner found; has Wikipedia's table changed?`);
  }
  years.push({ year, rows });
}

const info = await people([...new Set(years.flatMap((y) => y.rows.map((r) => r.title)))]);
const players = [];
const index = new Map();
for (const y of years) {
  y.rows = y.rows.map((r) => {
    const who = info[r.title] || {};
    const key = who.item || r.title || r.name; // one person, however the page titles changed
    if (!index.has(key)) {
      index.set(key, players.length);
      players.push([r.name, who.born || null, who.espn || null]);
    }
    return [r.rank, index.get(key), r.clubs.join(' / '), r.country, r.points];
  });
}

// ESPN ids. Searched for only where ESPN is likely to have them and people are
// likely to look: the first three of any year, and everyone since 2010.
const idFile = path.join(CACHE, 'espn.json');
const ids = fs.existsSync(idFile) ? JSON.parse(fs.readFileSync(idFile, 'utf8')) : {};
const wanted = new Set(years.flatMap((y) => y.rows.filter((r) => y.year >= 2010 || (r[0] && r[0] <= 3)).map((r) => r[1])));
for (const [i, p] of players.entries()) {
  const key = `${p[0]}|${p[1]}`;
  const search = wanted.has(i) && p[1] >= 1965; // ESPN's records start in the late 1990s
  if (!(key in ids) && (p[2] || search)) {
    ids[key] = await espnId({ name: p[0], born: p[1], guess: p[2] }, search);
    fs.writeFileSync(idFile, JSON.stringify(ids));
  }
  p[2] = ids[key] || null;
}

// One year a line keeps the yearly diff readable.
fs.writeFileSync(OUT, `// Made by scripts/build-ballon-dor.mjs; don't edit by hand.
// From Wikipedia (CC BY-SA 4.0). players: [name, born, ESPN id];
// rows: [rank, player's index, clubs, country, points or share of the vote].
export default {
"source": ${JSON.stringify("https://en.wikipedia.org/wiki/Ballon_d'Or")},
"players": ${JSON.stringify(players)},
"years": [
${years.map((y) => JSON.stringify(y)).join(',\n')}
]
};
`);
console.log(`${years.length} years, ${players.length} players, ${players.filter((p) => p[2]).length} with an ESPN id, ${players.filter((p) => !p[1]).length} without a birth year`);
