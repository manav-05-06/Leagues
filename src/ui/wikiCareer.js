/**
 * A player's appearances and goals from the "Career statistics" section of
 * their Wikipedia article. It is the only open source with whole careers:
 * ESPN's records miss most matches before about 2012 and many since.
 * Takes the section as a DOM document, so it runs in the browser (DOMParser)
 * and in tests.
 */

const DASH = /[‐-―−-]/;
const SEASON = new RegExp(`^(\\d{4})(?:\\s*(?:${DASH.source}|/)\\s*(\\d{2,4}))?$`);

// Reserve and youth sides: not part of the totals people quote.
const RESERVE = /(^Jong )|(\b(II|III|B|C|2|Castilla|Atlètic|Reserves?|Next Gen|Primavera|Academy|Youth|Juniors)$)|\b(U|under)[\s-]?\d\d\b/i;
const YOUTH_TEAM = /\b(U|under)[\s-]?\d\d\b|olympic|youth|schoolboys|amateur|\bB$/i;
// "Barcelona Atlètic" is a reserve side, "Atlético Madrid" isn't; these end like one but aren't.
const NOT_RESERVE = /^(Schalke|Willem II)$/i;

export const isReserveTeam = (name) => RESERVE.test(String(name || '')) && !NOT_RESERVE.test(String(name || ''));
export const isYouthTeam = (name) => YOUTH_TEAM.test(String(name || ''));

/** A cell's words without footnote marks, hidden sort keys and styles. */
function cellText(cell) {
  const copy = cell.cloneNode(true);
  copy.querySelectorAll('sup, style, script, .sortkey, [style*="display:none"], [style*="display: none"]').forEach((n) => n.remove());
  return copy.textContent.replace(/[*†‡]/g, '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
}

const noteIds = (cell) => [...cell.querySelectorAll('sup a[href*="#cite_note"]')].map((a) => a.getAttribute('href').split('#')[1]);

/** The table as rows of columns, with cells that span repeated in each place. */
function gridOf(table) {
  const rows = [];
  [...table.querySelectorAll('tr')].forEach((tr, y) => {
    rows[y] ||= [];
    let x = 0;
    for (const el of tr.children) {
      while (rows[y][x]) x += 1;
      const w = Math.min(60, Number(el.getAttribute('colspan')) || 1);
      const h = Math.min(60, Number(el.getAttribute('rowspan')) || 1);
      const cell = { text: cellText(el), notes: noteIds(el), head: el.tagName === 'TH', wide: w };
      for (let dy = 0; dy < h; dy += 1) {
        rows[y + dy] ||= [];
        for (let dx = 0; dx < w; dx += 1) rows[y + dy][x + dx] = cell;
      }
      x += w;
    }
  });
  return rows;
}

/** "1,116" -> 1116, "17 (2)" -> 17, "—" -> null. */
function count(cell) {
  const m = String(cell?.text ?? '').replace(/,/g, '').match(/^\d+/);
  return m ? Number(m[0]) : null;
}

const APPS = /^(apps?\.?|appearances|caps|matches|games|pld|m|gp)$/i;
const GOALS = /^(goals?|gls\.?|g)$/i;

/**
 * What each column holds, from the header rows: the team, the season, and a
 * group (League, National cup, ... Total) with its apps and goals columns.
 */
function columnsOf(grid) {
  // Headers end at the first row with a season or a number in it.
  let heads = grid.findIndex((r) => r.some((c) => c && (!c.head || SEASON.test(c.text))));
  if (heads < 1) return null;
  heads = Math.min(heads, 3);
  const top = grid[0];
  const leaf = grid[heads - 1];
  const cols = { heads, team: -1, season: -1, groups: [] };
  top.forEach((cell, x) => {
    if (!cell) return;
    const under = leaf[x]?.text || '';
    if (cols.team < 0 && /^(club|team|national team|country|nation)s?$/i.test(cell.text)) { cols.team = x; return; }
    if (cols.season < 0 && /^(season|year)s?$/i.test(cell.text)) { cols.season = x; return; }
    let g = cols.groups.find((o) => o.cell === cell);
    if (!g) {
      g = { cell, label: cell.text, notes: cell.notes, division: -1, apps: -1, goals: -1 };
      cols.groups.push(g);
    }
    if (APPS.test(under)) { if (g.apps < 0) g.apps = x; } else if (GOALS.test(under)) { if (g.goals < 0) g.goals = x; } else if (/^(division|league|level|competition)$/i.test(under)) g.division = x;
  });
  // A plain table: Team | Year | Apps | Goals.
  const flatApps = cols.groups.find((g) => APPS.test(g.label));
  const flatGoals = cols.groups.find((g) => GOALS.test(g.label));
  if (flatApps && flatGoals) {
    cols.groups = [{ label: 'Total', notes: [], division: -1, apps: top.indexOf(flatApps.cell), goals: top.indexOf(flatGoals.cell) }];
  }
  cols.groups = cols.groups.filter((g) => g.apps >= 0 && g.goals >= 0);
  return cols.groups.length && cols.season >= 0 ? cols : null;
}

/** Footnotes by id: "Appearances in UEFA Champions League". */
function notesOf(doc) {
  const out = new Map();
  doc.querySelectorAll('li[id^="cite_note"]').forEach((li) => {
    const body = li.querySelector('.reference-text') || li;
    out.set(li.id, body.textContent.replace(/\s+/g, ' ').trim());
  });
  return out;
}

const COMPS = [
  [/champions league two/i, 'AFC Champions League Two'], [/afc champions league/i, 'AFC Champions League'],
  [/\bcaf champions/i, 'CAF Champions League'], [/concacaf champions/i, 'Concacaf Champions Cup'], [/champions league/i, 'Champions League'],
  [/conference league/i, 'Conference League'], [/europa league/i, 'Europa League'], [/uefa cup/i, 'UEFA Cup'], [/intertoto/i, 'Intertoto Cup'],
  [/cup winners.? cup/i, 'Cup Winners’ Cup'], [/uefa super cup|european super cup/i, 'UEFA Super Cup'], [/intercontinental/i, 'Intercontinental Cup'],
  [/club world (cup|championship)/i, 'Club World Cup'], [/libertadores/i, 'Copa Libertadores'], [/sudamericana/i, 'Copa Sudamericana'],
  [/leagues cup/i, 'Leagues Cup'], [/campeones cup/i, 'Campeones Cup'], [/mls cup|playoff/i, 'Play-offs'],
  [/community shield|charity shield/i, 'Community Shield'], [/supercopa de espa/i, 'Supercopa de España'], [/supercoppa italiana/i, 'Supercoppa Italiana'],
  [/trophée des champions/i, 'Trophée des Champions'], [/dfl.supercup|dfb.supercup|german super cup/i, 'German Super Cup'],
  [/saudi super cup/i, 'Saudi Super Cup'], [/arab club champions/i, 'Arab Club Champions Cup'],
  [/efl trophy|football league trophy/i, 'EFL Trophy'], [/efl cup|football league cup|league cup/i, 'League Cup'],
  [/fa cup/i, 'FA Cup'], [/copa del rey/i, 'Copa del Rey'], [/copa argentina/i, 'Copa Argentina'], [/copa do brasil/i, 'Copa do Brasil'], [/coppa italia/i, 'Coppa Italia'], [/dfb.pokal/i, 'DFB-Pokal'],
  [/coupe de la ligue/i, 'Coupe de la Ligue'], [/coupe de france/i, 'Coupe de France'],
];

/**
 * The competitions behind a figure in a cup column, from its footnotes:
 * "Champions League", or "UEFA Super Cup, Club World Cup". The column's own
 * heading when the notes don't say.
 */
function compName(group, cell, notes) {
  const named = (ids) => {
    const text = ids.map((id) => notes.get(id) || '').join(' ; ');
    let rest = text;
    const found = [];
    for (const [re, name] of COMPS) {
      const m = rest.match(re);
      if (m) {
        found.push([text.indexOf(m[0]), name]);
        rest = rest.replace(new RegExp(re.source, 'gi'), ' ');
      }
    }
    return found.sort((a, b) => a[0] - b[0]).map((f) => f[1]);
  };
  const own = [...new Set(named(cell?.notes || []))];
  if (own.length) return own.join(', ');
  // A heading's note lists every country's cup ("Includes FA Cup, Copa del Rey"): only useful when it is one.
  const fromHead = [...new Set(named(group.notes || []))];
  const several = (group.notes || []).some((id) => /[,;]|\band\b/.test(notes.get(id) || ''));
  if (fromHead.length === 1 && !several) return fromHead[0];
  const direct = COMPS.find(([re]) => re.test(group.label));
  return direct ? direct[1] : group.label;
}

const KIND = [
  ['league', /^(league|regular season|domestic league)$/i],
  ['leagueCup', /league cup|efl cup|coupe de la ligue/i],
  ['cup', /national cup|domestic cup|^cup$|fa cup|copa|coppa|pokal|coupe|taça|beker|open cup|king.?s cup|^cups$/i],
  ['continental', /continental|europe|champions|uefa|asia|africa|america|concacaf|afc|caf|conmebol/i],
];
/** Which kind of competition a column is, to pair it with ESPN's records. */
function kindOf(label) {
  return KIND.find(([, re]) => re.test(label))?.[0] || 'other';
}

/** The year a season starts, its label and whether it is a calendar year. */
export function parseSeason(text) {
  const m = String(text || '').trim().match(SEASON);
  if (!m) return null;
  const year = m[1];
  return { year, label: m[2] ? `${year}–${m[2].slice(-2)}` : year };
}

/** Club rows of one table. */
function clubRows(grid, cols, notes) {
  const total = cols.groups.find((g) => /total|overall|career/i.test(g.label));
  const parts = cols.groups.filter((g) => g !== total);
  const rows = [];
  let stated = null;
  for (const r of grid.slice(cols.heads)) {
    const team = (cols.team >= 0 ? r[cols.team]?.text : '') || '';
    const season = parseSeason(r[cols.season]?.text);
    if (!season || /total/i.test(team)) {
      if (/career|overall|^totals?$/i.test(team) && total) stated = { apps: count(r[total.apps]), goals: count(r[total.goals]) };
      continue;
    }
    const comps = parts.map((g) => {
      const apps = count(r[g.apps]);
      const goals = count(r[g.goals]);
      if (apps == null && goals == null) return null;
      const kind = kindOf(g.label);
      const division = g.division >= 0 ? r[g.division]?.text : '';
      return { kind, name: kind === 'league' ? division || 'League' : compName(g, { notes: [...(r[g.apps]?.notes || []), ...(r[g.goals]?.notes || [])] }, notes), apps: apps ?? 0, goals: goals ?? 0 };
    }).filter((c) => c && (c.apps > 0 || c.goals > 0));
    const sum = comps.reduce((a, c) => ({ apps: a.apps + c.apps, goals: a.goals + c.goals }), { apps: 0, goals: 0 });
    const apps = total ? count(r[total.apps]) : null;
    const goals = total ? count(r[total.goals]) : null;
    rows.push({
      club: team.replace(/\s*\((?:on )?loan\)\s*/i, '').replace(/^→\s*/, '').trim(),
      loan: /loan/i.test(team),
      ...season,
      comps,
      apps: apps ?? sum.apps,
      goals: goals ?? sum.goals,
      // The row's parts don't add up to its own total.
      uneven: parts.length > 0 && apps != null && (apps !== sum.apps || (goals ?? 0) !== sum.goals),
    });
  }
  return { rows, stated };
}

/** National-team rows of one table, youth teams left out. */
function nationalRowsOf(grid, cols) {
  const total = cols.groups.find((g) => /total|overall/i.test(g.label)) || (cols.groups.length === 1 ? cols.groups[0] : null);
  const rows = [];
  for (const r of grid.slice(cols.heads)) {
    const team = (cols.team >= 0 ? r[cols.team]?.text : '') || '';
    const season = parseSeason(r[cols.season]?.text);
    if (!season || /total/i.test(team) || isYouthTeam(team)) continue;
    const sum = (k) => cols.groups.reduce((a, g) => a + (count(r[g[k]]) ?? 0), 0);
    rows.push({
      team,
      year: season.year,
      apps: (total ? count(r[total.apps]) : sum('apps')) ?? 0,
      goals: (total ? count(r[total.goals]) : sum('goals')) ?? 0,
    });
  }
  return rows;
}

/** "8 December 2026" from "As of match played 8 December 2026", as an ISO day; '' when not given. */
function asOf(text) {
  const m = text.match(/(?:as of|updated)(?: (?:the )?(?:end of )?matche?s?(?: played)?(?: on)?)?:? (\d{1,2}) ([A-Z][a-z]+) (20\d\d)/i);
  if (!m) return '';
  const d = new Date(`${m[1]} ${m[2]} ${m[3]} 12:00 UTC`);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

/**
 * The career tables in a "Career statistics" section.
 * @returns {{ clubs: object[], reserves: object[], national: object[], asOf: string, nationalAsOf: string } | null}
 */
export function parseWikiCareer(doc) {
  const notes = notesOf(doc);
  const out = { clubs: [], reserves: [], national: [], stated: null, asOf: '', nationalAsOf: '' };
  const tables = [...doc.querySelectorAll('table.wikitable')];
  for (const table of tables) {
    const grid = gridOf(table);
    const cols = columnsOf(grid);
    if (!cols) continue;
    const caption = table.querySelector('caption') ? cellText(table.querySelector('caption')) : '';
    const seasonHead = grid[0][cols.season]?.text || '';
    const teamHead = grid[0][cols.team]?.text || '';
    const national = /national|country|nation/i.test(teamHead) || /national team|international/i.test(caption) || (/year/i.test(seasonHead) && !/club/i.test(teamHead));
    if (national) {
      if (!out.national.length) out.national = nationalRowsOf(grid, cols);
    } else if (!out.clubs.length) {
      const { rows, stated } = clubRows(grid, cols, notes);
      out.clubs = rows.filter((r) => r.club && !isReserveTeam(r.club));
      out.reserves = rows.filter((r) => isReserveTeam(r.club));
      out.stated = stated;
    }
  }
  if (!out.clubs.length && !out.national.length) return null;
  // Each table has its own date above it; the club table comes first.
  const text = doc.body?.textContent || '';
  const cut = text.search(/International\s*(\[|Appearances|As of)/i);
  out.asOf = asOf(cut > 0 ? text.slice(0, cut) : text) || asOf(text);
  out.nationalAsOf = cut > 0 ? asOf(text.slice(cut)) : out.asOf;
  return out;
}

/** "2026-12-08" -> "8 Dec 2026". */
export function fullDay(iso) {
  return iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
}
