/**
 * A player's record, from two sources:
 *   Wikipedia (ui/wikiCareer.js)  appearances and goals, complete for whole careers
 *   ESPN (ui/playerCareer.js)     assists, shots, cards and saves for the matches it
 *                                 has, and everything when there is no Wikipedia table
 * Where ESPN has fewer matches than were played, what only it knows is marked
 * as "at least" (floor).
 */
import { nameKey } from './playerCard.js';
import { isReserveTeam, isYouthTeam } from './wikiCareer.js';
import { seasonsFromLog, seasonRows, teamTotals, sumNumbers, isNationalTeam, isLeague, NUMBER_KEYS } from './playerCareer.js';

// Team ids aside, reserve and youth sides go by their names.
const isSide = (name) => isReserveTeam(name) || isYouthTeam(name);
const clubKey = (name) => nameKey(name).replace(/\b(fc|cf|afc|sc|ac|cd|ud|sv|fk|if|bk|club|de|the|\d+)\b/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Every season they played club football in, newest first, each with its ESPN entries and Wikipedia rows.
 * @param extra clubs Wikipedia's table leaves out (linkClubs), by ESPN team id
 */
export function careerSeasons(log, wiki, extra = new Map()) {
  const by = new Map(seasonsFromLog(wiki?.clubs.length ? (log || []).filter((e) => !isNationalTeam(e.slug)) : log).map((s) => [s.year, { ...s, rows: [] }]));
  const years = (wiki?.clubs || []).map((r) => Number(r.year));
  const last = Math.max(...years);
  for (const r of wiki?.clubs || []) {
    if (!by.has(r.year)) by.set(r.year, { year: r.year, label: r.label, entries: [], rows: [] });
    const s = by.get(r.year);
    s.rows.push(r);
    s.label = s.rows[0].label;
  }
  return [...by.values()]
    // ESPN alone in a season Wikipedia's table spans: a reserve side or a squad they didn't play for.
    .filter((s) => !years.length || s.rows.length || Number(s.year) > last || s.entries.some((e) => extra.has(e.teamId)))
    .sort((a, b) => Number(b.year) - Number(a.year));
}

/**
 * Which ESPN team each Wikipedia club is: by name where ESPN's are known, then
 * by the seasons where only one of each is left.
 * @param named { id, name }[] teams ESPN has them at
 * @returns {Map<string, string>} club name -> ESPN team id
 */
export function matchClubs(seasons, named = []) {
  const ids = new Map();
  const taken = new Set();
  const link = (club, id) => { ids.set(club, id); taken.add(id); };
  const clubs = [...new Set(seasons.flatMap((s) => s.rows.map((r) => r.club)))];
  for (const club of clubs) {
    const t = named.find((n) => clubKey(n.name) && clubKey(n.name) === clubKey(club));
    if (t && !taken.has(String(t.id))) link(club, String(t.id));
  }
  for (let again = true; again;) {
    again = false;
    const votes = new Map();
    for (const s of seasons) {
      // A club they had no games for (on its books, out on loan) has no ESPN record either.
      const mine = [...new Set(s.rows.filter((r) => r.apps > 0).map((r) => r.club))].filter((c) => !ids.has(c));
      const theirs = [...new Set(s.entries.map((e) => e.teamId))].filter((t) => t && !taken.has(t));
      if (mine.length !== 1 || theirs.length !== 1) continue;
      const key = `${mine[0]}|${theirs[0]}`;
      votes.set(key, (votes.get(key) || 0) + 1);
    }
    const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best) {
      const [club, id] = best[0].split('|');
      link(club, id);
      again = true;
    }
  }
  return ids;
}

/**
 * Both sources put together: the seasons, which ESPN team each Wikipedia club
 * is, and the clubs ESPN has matches for that Wikipedia's table never mentions
 * (some tables start at a player's move to Europe). A club only counts as
 * missing when it can't be one of the table's under another name.
 * @param named { id, name }[] every team ESPN has them at, as far as known
 * @returns {{ seasons: object[], ids: Map<string, string>, extra: Map<string, string> }} extra: ESPN team id -> name
 */
export function linkClubs(log, wiki, named = []) {
  if (!wiki?.clubs.length) return { seasons: careerSeasons(log, wiki), ids: new Map(), extra: new Map() };
  const names = new Map(named.filter((t) => t?.name).map((t) => [String(t.id), t.name]));
  const spare = new Set(wiki.reserves.map((r) => clubKey(r.club)));
  const first = (log || []).filter((e) => {
    const name = names.get(e.teamId);
    return !isNationalTeam(e.slug) && !(name && (isSide(name) || spare.has(clubKey(name))));
  });
  const base = careerSeasons(first, wiki);
  const ids = matchClubs(base, named);
  const linked = new Set(ids.values());
  const listed = new Set(wiki.clubs.map((r) => clubKey(r.club)));
  const open = wiki.clubs.filter((r) => r.apps > 0 && !ids.has(r.club)).map((r) => Number(r.year));
  const extra = new Map();
  for (const [id, name] of names) {
    const years = first.filter((e) => e.teamId === id).map((e) => Number(e.year));
    if (!years.length || linked.has(id) || listed.has(clubKey(name))) continue;
    if (years.some((y) => open.some((o) => Math.abs(o - y) <= 1))) continue;
    extra.set(id, name);
  }
  return { seasons: careerSeasons(first, wiki, extra), ids, extra };
}

const ESPN_ONLY = NUMBER_KEYS.filter((k) => k !== 'apps' && k !== 'goals');

/**
 * ESPN's numbers with the full record's apps and goals. The rest is short
 * (floor) when ESPN has fewer games; `seen` is how many games it has each
 * stat from, for rates.
 */
export function withOfficial(espn, { apps, goals }) {
  const out = { ...Object.fromEntries(NUMBER_KEYS.map((k) => [k, null])), ...espn, apps, goals };
  const have = espn?.apps ?? 0;
  const short = have < apps;
  const floor = new Set((espn?.floor || []).filter((k) => k !== 'apps' && k !== 'goals'));
  for (const k of ESPN_ONLY) {
    if (out[k] == null || !short) continue;
    // None in the few games it has says nothing.
    if (out[k] === 0) out[k] = null;
    else floor.add(k);
  }
  out.floor = [...floor];
  out.seen = Object.fromEntries(ESPN_ONLY.filter((k) => out[k] != null).map((k) => [k, espn?.seen?.[k] ?? have]));
  return out;
}

/** Which of Wikipedia's columns an ESPN competition falls under. */
function kindOfSlug(slug) {
  if (isLeague(slug)) return 'league';
  if (/league_cup|coupe_de_la_ligue/.test(slug)) return 'leagueCup';
  if (/super|charity|trophy|cwc|intercontinental|campeones|leagues\.cup/.test(slug)) return 'other';
  return /^(uefa|afc|caf|conmebol|concacaf)\./.test(slug) ? 'continental' : 'cup';
}

/** The competitions in one row: Wikipedia's, with what ESPN has for the same ones. */
function competitionRows(row, records) {
  return row.comps.map((c) => {
    const same = records.filter((r) => kindOfSlug(r.slug) === c.kind);
    // "National cup" says less than ESPN's "Copa del Rey".
    const vague = /^(national|domestic) cup|^cups?$|^other$|^continental$|^europe$/i.test(c.name);
    return {
      name: vague && same.length ? [...new Set(same.map((r) => r.name))].join(', ') : c.name,
      numbers: withOfficial(same.length ? sumNumbers(same.map((r) => r.numbers)) : null, c),
    };
  });
}

// Wikipedia's cup column is headed "National cup": which one, from the league the club was in.
const CUPS = {
  'Premier League': 'FA Cup', Championship: 'FA Cup', 'EFL Championship': 'FA Cup', 'League One': 'FA Cup', 'EFL League One': 'FA Cup', 'League Two': 'FA Cup', 'EFL League Two': 'FA Cup',
  'La Liga': 'Copa del Rey', 'Segunda División': 'Copa del Rey', 'Serie A': 'Coppa Italia', 'Serie B': 'Coppa Italia',
  Bundesliga: 'DFB-Pokal', '2. Bundesliga': 'DFB-Pokal', '3. Liga': 'DFB-Pokal', 'Ligue 1': 'Coupe de France', 'Ligue 2': 'Coupe de France', 'Division 1': 'Coupe de France', 'French Division 1': 'Coupe de France',
  'Primeira Liga': 'Taça de Portugal', Eredivisie: 'KNVB Cup', 'Scottish Premiership': 'Scottish Cup', 'Saudi Pro League': 'King’s Cup', 'Major League Soccer': 'US Open Cup', MLS: 'US Open Cup',
};
function nameCups(row) {
  const league = row.comps.find((c) => c.kind === 'league')?.name;
  return { ...row, comps: row.comps.map((c) => (c.kind === 'cup' && /^(national|domestic) cup$|^cup$/i.test(c.name) && CUPS[league] ? { ...c, name: CUPS[league] } : c)) };
}

/**
 * Season by season, a row for each club, newest first.
 * @param seasons careerSeasons()
 * @param records ESPN's records, as many as are loaded (null before any are)
 * @param ids     matchClubs()
 * @param asOf    the day Wikipedia's table is up to ("2026-12-08")
 * @param extra   linkClubs()'s clubs missing from Wikipedia's table
 * @returns {{ year, label, teamId, club, loan, numbers, comps: { name, numbers }[] }[]}
 */
export function clubRows(seasons, records, ids = new Map(), asOf = '', extra = new Map()) {
  const last = seasons.find((s) => s.rows.length)?.year;
  const espnRows = seasonRows(seasons, records);
  const clubOf = new Map([...extra, ...[...ids].map(([club, id]) => [id, club])]);
  return seasons.flatMap((s) => {
    const espn = espnRows.filter((r) => r.year === s.year);
    const plain = (r) => ({ ...r, club: clubOf.get(r.teamId) || null, loan: false, comps: r.records.map((x) => ({ name: x.name, numbers: x.numbers })) });
    if (!s.rows.length) return espn.map(plain);
    const missing = espn.filter((r) => extra.has(r.teamId)).map(plain);
    return [...s.rows.map((raw) => {
      const row = nameCups(raw);
      const teamId = ids.get(row.club) || null;
      const own = teamId && espn.find((r) => r.teamId === teamId);
      const base = { year: s.year, label: s.label, teamId, club: row.club, loan: row.loan, sample: own?.sample || null };
      // Their last season, with Wikipedia's table from before it ended: ESPN can be some games ahead.
      const running = s.year === last && (!asOf || asOf < `${Number(s.year) + (s.label.length > 4 ? 1 : 0)}-${s.label.length > 4 ? '06' : '12'}-30`);
      if (own && running && (own.numbers.apps ?? 0) > row.apps) {
        const ahead = plain(own);
        return { ...ahead, ...base, numbers: { ...ahead.numbers, goals: Math.max(own.numbers.goals ?? 0, row.goals) } };
      }
      return { ...base, numbers: withOfficial(own?.numbers, row), comps: competitionRows(row, own?.records || []) };
    }), ...missing];
  });
}

/** National-team years, newest first: Wikipedia's. Null when it has none (ESPN's tournaments stand in). */
export function nationalYears(wiki) {
  if (!wiki?.national.length) return null;
  const by = new Map();
  for (const r of wiki.national) {
    const k = `${r.year}|${r.team}`;
    const at = by.get(k) || { year: r.year, team: r.team, numbers: { apps: 0, goals: 0 } };
    at.numbers.apps += r.apps;
    at.numbers.goals += r.goals;
    by.set(k, at);
  }
  return [...by.values()].sort((a, b) => Number(b.year) - Number(a.year));
}

/**
 * All time by team: each club (latest first), then the national team.
 * @param rows     clubRows()
 * @param records  ESPN's records
 * @returns {{ teamId, name, sample, numbers, national, from, to }[]}
 */
export function careerTeams(rows, records, wiki) {
  const by = new Map();
  for (const r of rows) {
    const key = r.club || r.teamId;
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(r);
  }
  const clubs = [...by.values()].map((list) => {
    const years = list.map((r) => Number(r.year));
    const ends = list.map((r) => Number(r.year) + (r.label.length > 4 ? 1 : 0));
    const at = list.find((r) => r.sample) || list[0];
    return { teamId: at.teamId, name: at.club, sample: at.sample, numbers: sumNumbers(list.map((r) => r.numbers)), national: false, from: Math.min(...years), to: Math.max(...ends) };
  }).sort((a, b) => b.to - a.to || b.from - a.from);

  const espn = teamTotals((records || []).filter((r) => isNationalTeam(r.slug)));
  const years = nationalYears(wiki);
  if (!years) return [...clubs, ...espn.map((t) => ({ ...t, name: null }))];
  const teams = [...new Set(years.map((y) => y.team))];
  return [...clubs, ...teams.map((team) => {
    const mine = years.filter((y) => y.team === team);
    const sum = mine.reduce((a, y) => ({ apps: a.apps + y.numbers.apps, goals: a.goals + y.numbers.goals }), { apps: 0, goals: 0 });
    // One national team each: ESPN's is the same one. With two, which is which isn't known.
    const own = teams.length === 1 && espn.length === 1 ? espn[0] : null;
    const span = mine.map((y) => Number(y.year));
    return { teamId: own?.teamId || null, name: team || null, sample: own?.sample || null, numbers: withOfficial(own?.numbers, sum), national: true, from: Math.min(...span), to: Math.max(...span) };
  })];
}

/** Each season added up over its clubs, oldest first (the season chart). */
export function seasonSums(rows) {
  const by = new Map();
  for (const r of rows) {
    if (!by.has(r.year)) by.set(r.year, []);
    by.get(r.year).push(r);
  }
  return [...by.entries()].sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([year, list]) => ({ year, label: list[0].label, numbers: sumNumbers(list.map((r) => r.numbers)) }));
}

/**
 * False when a Wikipedia career can't be this ESPN player's (someone else of
 * the same name and age): they share no season though both have several.
 */
export function sameCareer(log, wiki) {
  if (!wiki?.clubs.length) return Boolean(wiki);
  const espn = new Set((log || []).filter((e) => !isNationalTeam(e.slug)).map((e) => e.year));
  if (espn.size < 2) return true;
  return wiki.clubs.some((r) => espn.has(r.year));
}

/** Years as spells: [2003, 2004, 2021] with ends [2004, 2005, 2022] -> "2003\u20132005, 2021\u20132022". */
function spells(spans, open) {
  const out = [];
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out.map(([from, to], i) => (open && i === out.length - 1 ? `${from}\u2013now` : from === to ? `${from}` : `${from}\u2013${to}`)).join(', ');
}

/**
 * Where they've been, from the full record: clubs (latest first) and national teams.
 * @param rows   clubRows()
 * @param path   ESPN's career path, for crests (may be null)
 * @param nowAt  the ESPN id of their club today, null when retired
 * @returns {{ clubs: object[], national: object[] }} each { key, id, name, logo, years }
 */
export function careerSpells(rows, wiki, path, nowAt) {
  const logoOf = (id) => [...(path?.clubs || []), ...(path?.national || [])].find((t) => t.id === id)?.logo || '';
  const by = new Map();
  for (const r of rows) {
    // A club newer than Wikipedia's table goes by ESPN's name.
    const name = r.club || path?.clubs.find((t) => t.id === r.teamId)?.name;
    if (!name) continue;
    if (!by.has(name)) by.set(name, { key: name, id: r.teamId, name, spans: [] });
    const start = Number(r.year);
    by.get(name).spans.push([start, r.label.length > 4 ? start + 1 : start]);
  }
  const end = (c) => Math.max(...c.spans.map((s) => s[1]));
  const start = (c) => Math.max(...c.spans.map((s) => s[0]));
  const clubs = [...by.values()]
    .sort((a, b) => (nowAt ? (b.id === nowAt) - (a.id === nowAt) : 0) || end(b) - end(a) || start(b) - start(a))
    .map(({ spans, ...c }) => ({ ...c, logo: logoOf(c.id), years: spells(spans, Boolean(nowAt) && c.id === nowAt) }));
  const years = nationalYears(wiki) || [];
  const teams = [...new Set(years.map((y) => y.team))];
  const national = teams.map((team) => {
    const span = years.filter((y) => y.team === team).map((y) => Number(y.year));
    const own = teams.length === 1 && path?.national.length ? path.national.find((t) => clubKey(t.name) === clubKey(team)) : null;
    return { key: team, id: own?.id || null, name: team, logo: own?.logo || '', years: `${Math.min(...span)}\u2013${Math.max(...span)}` };
  });
  return { clubs, national: national.length ? national : (path?.national || []).map((t) => ({ ...t, key: t.id })) };
}
