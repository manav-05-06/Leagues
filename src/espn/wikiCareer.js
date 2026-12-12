// A player's whole career from their Wikipedia article: which article is
// theirs, then its "Career statistics" section (parsed in ui/wikiCareer.js).
// Wikipedia's API allows browser requests (origin=*).

import { nameKey } from '../ui/playerCard.js';
import { parseWikiCareer } from '../ui/wikiCareer.js';

const WIKIPEDIA = 'https://en.wikipedia.org/w/api.php';
const WIKIDATA = 'https://www.wikidata.org/w/api.php';

async function ask(base, params) {
  const q = new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params });
  const res = await fetch(`${base}?${q}`);
  if (!res.ok) throw new Error(`Wikipedia returned ${res.status}`);
  const data = await res.json();
  if (data?.error) throw new Error(`Wikipedia: ${data.error.code}`);
  return data;
}

const bornIn = (page) => Number((String(page.description || '').match(/born (?:[A-Za-z0-9]+ ){0,2}(\d{4})/)
  || String(page.description || '').match(/\((\d{4})\s*[–-]/)
  || String(page.title || '').match(/born (\d{4})/) || [])[1]) || null;
// Many descriptions leave the year out; the article is then filed under "1994 births".
const bornYear = (page, born) => {
  const year = bornIn(page);
  return year ? year === born : (page.categories || []).some((c) => c.title === `Category:${born} births`);
};
const identity = (born) => ({ prop: 'description|categories', clcategories: `Category:${born} births`, cllimit: '50' });
const isFootballer = (page) => /\b(footballer|football (player|manager|coach|executive|administrator)|soccer (player|coach))\b/i.test(String(page.description || ''));

/**
 * The article that is certainly this player: a footballer born the same
 * year, under (or redirected from) their name.
 * @param pages { title, description, asked }[], asked being the title looked up
 */
export function pickWikiPage(pages, { name, born }) {
  if (!born) return '';
  const want = nameKey(name).split(' ').filter(Boolean);
  const fits = (pages || []).filter((p) => {
    if (p.missing || !isFootballer(p) || !bornYear(p, born)) return false;
    const has = nameKey(p.asked || p.title).split(' ');
    return want.includes(has[has.length - 1]) || has.includes(want[want.length - 1]);
  });
  return fits[0]?.title || '';
}

/** Pages titled with the name, or with it and "(footballer ...)". One request. */
async function byName({ name, born }) {
  const titles = [...new Set([`${name} (footballer, born ${born})`, name, `${name} (footballer)`, `${name} (soccer)`])];
  const { query = {} } = await ask(WIKIPEDIA, { action: 'query', redirects: '1', ...identity(born), titles: titles.join('|') });
  const moved = new Map([...(query.normalized || []), ...(query.redirects || [])].map((n) => [n.from, n.to]));
  const pages = new Map((query.pages || []).map((p) => [p.title, p]));
  const found = titles.map((asked) => {
    let title = asked;
    for (let i = 0; i < 3 && moved.has(title); i += 1) title = moved.get(title);
    const page = pages.get(title);
    return page && { ...page, asked };
  }).filter(Boolean);
  return pickWikiPage(found, { name, born });
}

/** The article Wikidata ties to the ESPN id. Its ids have the odd mistake, so a birth year must agree. */
async function byEspnId({ id, born }) {
  const { query } = await ask(WIKIDATA, { action: 'query', list: 'search', srsearch: `haswbstatement:P3681=${id}`, srlimit: '3' });
  const ids = (query?.search || []).map((s) => s.title);
  if (!ids.length) return '';
  const { entities = {} } = await ask(WIKIDATA, { action: 'wbgetentities', ids: ids.join('|'), props: 'sitelinks|claims', sitefilter: 'enwiki' });
  for (const q of ids) {
    const time = entities[q]?.claims?.P569?.[0]?.mainsnak?.datavalue?.value?.time || '';
    const year = Number(time.slice(1, 5)) || null;
    const title = entities[q]?.sitelinks?.enwiki?.title;
    if (title && (!born || year === born)) return title;
  }
  return '';
}

/** A search, for articles under another form of the name. */
async function bySearch({ name, born }) {
  const { query } = await ask(WIKIPEDIA, {
    action: 'query', generator: 'search', gsrsearch: `${name} footballer`, gsrlimit: '8', ...identity(born),
  });
  return pickWikiPage([...(query?.pages || [])].sort((a, b) => a.index - b.index), { name, born });
}

/** The title of a player's article, or '' when it can't be told for certain. */
export async function findWikiPage({ id, name, born }) {
  if (name && born) {
    const title = await byName({ name, born });
    if (title) return title;
  }
  if (id) {
    const title = await byEspnId({ id, born });
    if (title) return title;
  }
  return name && born ? bySearch({ name, born }) : '';
}

/**
 * A player's apps and goals by club season and by national-team year.
 * @param parseHtml turns the section's HTML into a document (tests pass their own)
 * @returns parseWikiCareer()'s answer with { title, url }, or null when
 *          there is no article or it has no career tables
 */
export async function fetchWikiCareer({ id, name, born }, parseHtml = (html) => new DOMParser().parseFromString(html, 'text/html')) {
  const title = await findWikiPage({ id, name, born });
  if (!title) return null;
  const { parse } = await ask(WIKIPEDIA, { action: 'parse', page: title, redirects: '1', prop: 'sections' });
  const sections = parse?.sections || [];
  const section = sections.find((s) => /^career statistics$/i.test(s.line)) || sections.find((s) => /statistics/i.test(s.line));
  if (!section) return null;
  const { parse: body } = await ask(WIKIPEDIA, {
    action: 'parse', page: title, redirects: '1', prop: 'text', section: section.index, disablelimitreport: '1', disableeditsection: '1',
  });
  const career = parseWikiCareer(parseHtml(body?.text || ''));
  return career && { ...career, title: parse.title, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(parse.title.replace(/ /g, '_'))}` };
}
