/**
 * Server-rendered page text for search engines (and anyone before the app
 * loads). Google indexes this HTML straight away; the React app replaces it.
 * Every page gets real content plus links to related pages, so crawlers can
 * reach the whole site from any page without running JavaScript.
 */
import { escapeHtml } from './meta.js';
import { LEAGUE_SEO_DATA } from './leagues.js';
import { paths } from '../routes.js';
import { matchStats } from '../ui/matchCentre.js';
import { ballonDorYears, ballonDorYear, pointsText } from '../ui/ballonDor.js';
import { headToHead, recentForm } from '../ui/matchInfo.js';

const e = escapeHtml;
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Main competitions first, the rest after. */
const LEAGUE_ORDER = Object.keys(LEAGUE_SEO_DATA);

const TOOLS = [
  { href: paths.live(), label: 'Live football scores' },
  { href: paths.predictions(), label: 'This week\'s football predictions' },
  { href: paths.guess(), label: 'Guess the player: daily football puzzle' },
  { href: paths.guess('team'), label: 'Guess the team: daily football puzzle' },
  { href: paths.tactics(), label: 'Football tactics board' },
  { href: paths.replay(), label: '2D and 3D match replay' },
  { href: paths.players(), label: 'Search football players' },
  { href: paths.compare(), label: 'Compare football players' },
  { href: paths.ballonDor(), label: 'Ballon d\'Or winners by year' },
  { href: paths.about(), label: 'About Matchday Arena and our xG model' },
];

/** Links to every competition (fixtures and table) and every tool. Goes on every page. */
export function siteLinksHtml() {
  const leagues = LEAGUE_ORDER.map((slug) => {
    const { name } = LEAGUE_SEO_DATA[slug];
    return `<li><a href="${paths.league(slug)}">${e(name)} scores and fixtures</a> · <a href="${paths.table(slug)}">${e(name)} table</a> · <a href="${paths.stats(slug)}">${e(name)} top scorers</a></li>`;
  }).join('');
  const tools = TOOLS.map((t) => `<li><a href="${t.href}">${e(t.label)}</a></li>`).join('');
  return `<nav aria-label="Competitions and tools">
  <h2>Competitions</h2>
  <ul>${leagues}</ul>
  <h2>Tools</h2>
  <ul>${tools}</ul>
</nav>`;
}

/** The home page (baked into index.html at build time, see vite.config.js). */
export function homeShellHtml() {
  return `<main class="seo-shell">
  <h1>Matchday Arena: live football scores, xG and match analytics</h1>
  <p>Live scores, fixtures, results and league tables for the Premier League, La Liga, Serie A, Bundesliga, Ligue 1, the Champions League and 13 more competitions.</p>
  <p>Every finished match has expected goals (xG), a shot map, player ratings, momentum, line-ups and head-to-head records. Follow your teams to get goal alerts, compare players side by side, and set up line-ups on the tactics board.</p>
  ${siteLinksHtml()}
</main>`;
}

const fmtDate = (iso, timeZone = 'UTC', withYear = true) => {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone, weekday: 'short', day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}),
    }).format(new Date(iso));
  } catch {
    return '';
  }
};

/**
 * More for a match page: when and where, key stats, both teams' form,
 * head-to-head with links to those games, and links to the teams and table.
 * @param summary ESPN match summary
 * @param m       matchFromSummary() result
 */
export function matchDetailsHtml(summary, m) {
  const parts = [];
  const tz = m.league?.timeZone || 'UTC';
  const when = fmtDate(m.kickoff, tz);
  const where = [m.venue?.name, m.venue?.city].filter(Boolean).join(', ');
  const leagueName = LEAGUE_SEO_DATA[m.league?.espnSlug]?.name || m.league?.name || '';

  // A sentence that reads well as a search snippet.
  if (m.status === 'finished') {
    const result = m.home.score === m.away.score
      ? `${m.home.name} and ${m.away.name} drew ${m.home.score}-${m.away.score}`
      : m.home.score > m.away.score
        ? `${m.home.name} beat ${m.away.name} ${m.home.score}-${m.away.score}`
        : `${m.away.name} won ${m.away.score}-${m.home.score} away at ${m.home.name}`;
    parts.push(`<p>${e(result)}${leagueName ? ` in the ${e(leagueName)}` : ''}${when ? ` on ${e(when)}` : ''}${where ? ` at ${e(where)}` : ''}.</p>`);
  } else if (m.status === 'upcoming') {
    parts.push(`<p>${e(m.home.name)} play ${e(m.away.name)}${leagueName ? ` in the ${e(leagueName)}` : ''}${when ? ` on ${e(when)}` : ''}${where ? ` at ${e(where)}` : ''}. Line-ups, form and head-to-head below; live score and stats from kick-off.</p>`);
  }

  if (m.xg) {
    parts.push(`<p>Expected goals (xG): ${e(m.home.name)} ${m.xg.home.toFixed(2)}, ${e(m.away.name)} ${m.xg.away.toFixed(2)}.</p>`);
  }

  const stats = matchStats(summary?.boxscore);
  if (stats.key.length) {
    const rows = stats.key.map((s) => `<tr><td>${e(s.homeText)}</td><th scope="row">${e(s.label)}</th><td>${e(s.awayText)}</td></tr>`).join('');
    parts.push(`<h2>Match stats</h2>
<table><thead><tr><th scope="col">${e(m.home.name)}</th><th scope="col">Stat</th><th scope="col">${e(m.away.name)}</th></tr></thead><tbody>${rows}</tbody></table>`);
  }

  const form = recentForm(summary?.lastFiveGames);
  const formRows = [m.home, m.away]
    .filter((t) => form[t.id]?.length)
    .map((t) => `<li>${e(t.name)}: ${form[t.id].map((g) => `${g.result} ${e(g.score)} ${g.venue === 'H' ? 'v' : 'at'} ${e(g.opponent)}`).join(', ')}</li>`);
  if (formRows.length) parts.push(`<h2>Form, last five</h2><ul>${formRows.join('')}</ul>`);

  const h2h = headToHead(summary?.seasonseries, m.home.id, m.away.id);
  if (h2h) {
    const games = h2h.games.map((g) => {
      const href = paths.match({ id: g.id, home: g.home.name, away: g.away.name });
      return `<li><a href="${href}">${e(g.home.name)} ${g.home.score}-${g.away.score} ${e(g.away.name)}</a> · ${e(fmtDate(g.date, tz))}${g.competition ? ` · ${e(g.competition)}` : ''}</li>`;
    }).join('');
    parts.push(`<h2>Head-to-head</h2>
<p>${h2h.games.length === 1 ? 'Last meeting' : `Last ${h2h.games.length} meetings`}: ${e(m.home.name)} ${count(h2h.wins[m.home.id] || 0, 'win')}, ${count(h2h.draws, 'draw')}, ${e(m.away.name)} ${count(h2h.wins[m.away.id] || 0, 'win')}.</p>
<ul>${games}</ul>`);
  }

  const links = [
    `<a href="${paths.team({ id: m.home.id, name: m.home.name })}">${e(m.home.name)} fixtures and results</a>`,
    `<a href="${paths.team({ id: m.away.id, name: m.away.name })}">${e(m.away.name)} fixtures and results</a>`,
  ];
  if (LEAGUE_SEO_DATA[m.league?.espnSlug]) {
    links.push(`<a href="${paths.table(m.league.espnSlug)}">${e(leagueName)} table</a>`);
  }
  parts.push(`<p>${links.join(' · ')}</p>`);
  return parts.join('\n');
}

/**
 * A league table as plain HTML, every team linked to its page.
 * @param json ESPN standings response (site v2 standings)
 */
export function standingsTableHtml(json) {
  const groups = (json?.children || []).filter((g) => g?.standings?.entries?.length);
  if (!groups.length) return '';
  const stat = (entry, name) => entry.stats?.find((s) => s.name === name)?.displayValue ?? '';
  return groups.map((g) => {
    const entries = [...g.standings.entries].sort((a, b) => Number(stat(a, 'rank') || 99) - Number(stat(b, 'rank') || 99));
    const rows = entries.map((entry, i) => {
      const t = entry.team || {};
      const name = t.displayName || t.name || '';
      const link = t.id ? `<a href="${paths.team({ id: t.id, name })}">${e(name)}</a>` : e(name);
      return `<tr><td>${e(stat(entry, 'rank') || String(i + 1))}</td><th scope="row">${link}</th><td>${e(stat(entry, 'gamesPlayed'))}</td><td>${e(stat(entry, 'wins'))}</td><td>${e(stat(entry, 'ties'))}</td><td>${e(stat(entry, 'losses'))}</td><td>${e(stat(entry, 'pointDifferential'))}</td><td>${e(stat(entry, 'points'))}</td></tr>`;
    }).join('');
    const caption = groups.length > 1 ? `<caption>${e(g.name || '')}</caption>` : '';
    return `<table>${caption}<thead><tr><th scope="col">Pos</th><th scope="col">Team</th><th scope="col">P</th><th scope="col">W</th><th scope="col">D</th><th scope="col">L</th><th scope="col">GD</th><th scope="col">Pts</th></tr></thead><tbody>${rows}</tbody></table>`;
  }).join('\n');
}

/** Text for the tool pages: what each one does, in plain words. */
export const STATIC_PAGES = {
  tactics: {
    h1: 'Football tactics board',
    text: [
      'Pick any two teams and load their real line-ups from their last match, or start from a formation such as 4-3-3, 4-2-3-1 or 3-5-2.',
      'Drag players into position, draw runs and passing lanes, and share the board as a link or download it as an image.',
    ],
  },
  replay: {
    h1: '2D and 3D match replay from tracking data',
    text: [
      'Watch real matches again in 2D or 3D, built from player and ball tracking data: where every player and the ball were, ten times a second.',
      'Jump to a goal, follow a player, or pause on any moment to see team shape, pressing and space.',
    ],
  },
  about: {
    h1: 'About Matchday Arena',
    text: [
      'Matchday Arena is a free football analytics site. Scores, fixtures, line-ups and tables come from ESPN.',
      'Expected goals (xG), win chances and player ratings are worked out by our own model from shot locations and match events. This page explains how, and how accurate the predictions have been.',
    ],
  },
  privacy: {
    h1: 'Privacy',
    text: [
      'Matchday Arena has no accounts and sets no cookies. Your saved matches, followed teams and settings stay in your browser.',
      'This page explains what phone notifications send us, how visits are counted, and which other services your browser contacts.',
    ],
  },
  feedback: {
    h1: 'Feedback',
    text: ['Found a problem, a wrong score or something you’d like to see on Matchday Arena? Tell us here.'],
  },
  predictions: {
    h1: 'This week’s football predictions',
    text: [
      'Win, draw and loss chances for every match in the Premier League, La Liga, Serie A, Bundesliga, Ligue 1 and the Champions League over the next 7 days.',
      'Each prediction comes with the model’s reasons: how its ratings compare the two attacks and defences, what home advantage is worth, and the expected goals. Every week the predictions are saved before kick-off and checked after full time, so you can see how accurate they are.',
      'Think you know better? Pick the results yourself before kick-off and see if you can beat the model. No sign-up.',
    ],
  },
  guess: {
    h1: 'Guess the player',
    text: [
      'A new mystery footballer every day, from the Premier League, La Liga, Serie A, Bundesliga and Ligue 1. You have six guesses.',
      'Each guess shows what it has in common with the answer: country, league, club, position, age and shirt number. Share your result and keep your streak. No sign-up.',
    ],
  },
  'guess-team': {
    h1: 'Guess the team',
    text: [
      'Five players from one club, shown only by country, position and shirt number. Which club is it?',
      'You have six guesses, and each wrong one reveals a player’s name. A new club every day, with no sign-up.',
    ],
  },
  accuracy: {
    h1: 'How accurate are our predictions?',
    text: [
      'Before each match in the Premier League, La Liga, Serie A, Bundesliga, Ligue 1 and the Champions League we give a chance of a home win, a draw and an away win.',
      'Every week we save those predictions before kick-off and check them after full time. This page shows that record, plus a test on thousands of past matches: how often the model picked the right result, league by league, and whether a 70% chance really comes true about 7 times in 10.',
    ],
  },
  live: {
    h1: 'Live football scores',
    text: ['Every match being played right now across 19 competitions, with kick-offs in the next two hours and the latest results.'],
  },
  players: {
    h1: 'Search football players',
    text: ['Find any footballer and open their player card: club, position, age, nationality and this season’s goals, assists, shots and cards.'],
  },
  compare: {
    h1: 'Compare football players',
    text: ['Put two players side by side for the season: appearances, goals, assists, goals a game, shots, shot accuracy and cards. Two goalkeepers are compared on saves and goals conceded.'],
  },
  stats: {
    h1: 'Site stats',
    text: ['Private visitor numbers for the site owner.'],
  },
  saved: {
    h1: 'Saved matches',
    text: ['Matches and teams you follow on this device, with goal alerts.'],
  },
};

export function staticPageHtml(page) {
  const p = STATIC_PAGES[page] || { h1: 'Matchday Arena', text: ['Live football scores, xG and match analytics.'] };
  return `<main class="seo-shell">
  <nav><a href="/">Matchday Arena</a></nav>
  <h1>${e(p.h1)}</h1>
  ${p.text.map((t) => `<p>${e(t)}</p>`).join('\n  ')}
  ${siteLinksHtml()}
</main>`;
}

/** Linked player name. */
const playerLink = (p) => `<a href="${paths.player({ id: p.id, name: p.name })}">${e(p.name)}</a>`;
const teamLink = (t) => (t?.id ? `<a href="${paths.team({ id: t.id, name: t.name })}">${e(t.name)}</a>` : e(t?.name || ''));

/**
 * The Ballon d'Or page: every year's first three, or one year's ranking.
 * @param data src/data/ballonDor.js
 */
export function ballonDorHtml(data, year) {
  const name = (p) => (p.espnId ? playerLink({ id: p.espnId, name: p.name }) : e(p.name));
  const one = year ? ballonDorYear(data, year) : null;
  let h1 = 'Ballon d\'Or winners';
  let body;
  if (one) {
    h1 = `Ballon d'Or ${one.year}`;
    body = one.cancelled
      ? `<p>The Ballon d'Or was not awarded in ${one.year}, because of the pandemic.</p>`
      : `<table><thead><tr><th scope="col">#</th><th scope="col">Player</th><th scope="col">Club</th><th scope="col">Country</th><th scope="col">Points</th></tr></thead><tbody>${one.rows.map((r) => `<tr><td>${r.rank ?? '–'}</td><th scope="row">${name(r)}</th><td>${e(r.club)}</td><td>${e(r.country)}</td><td>${e(pointsText(r.points, one.year))}</td></tr>`).join('')}</tbody></table>`;
    body += `<p><a href="${paths.ballonDor()}">Every Ballon d'Or winner</a></p>`;
  } else {
    const placed = (y, rank) => y.top.filter((p) => p.rank === rank).map((p) => `${name(p)} (${e(p.club)})`).join(', ');
    body = `<p>Every men's Ballon d'Or winner since 1956, with second and third place.</p>
<table><thead><tr><th scope="col">Year</th><th scope="col">Winner</th><th scope="col">Second</th><th scope="col">Third</th></tr></thead><tbody>${ballonDorYears(data).map((y) => `<tr><th scope="row"><a href="${paths.ballonDor(y.year)}">${y.year}</a></th>${y.cancelled ? '<td colspan="3">Not awarded</td>' : `<td>${placed(y, 1)}</td><td>${placed(y, 2)}</td><td>${placed(y, 3)}</td>`}</tr>`).join('')}</tbody></table>`;
  }
  return `<main class="seo-shell">
  <nav><a href="/">Matchday Arena</a> › <a href="${paths.players()}">Players</a></nav>
  <h1>${e(h1)}</h1>
  ${body}
  <p>Source: <a href="${e(data.source)}">Wikipedia</a>, CC BY-SA 4.0.</p>
  ${siteLinksHtml()}
</main>`;
}

/**
 * Top scorers and assists for a league's stats page: two ranked tables,
 * every player and club linked.
 * @param leaders parseSiteLeaders() result
 */
export function leadersHtml(leaders, leagueName, top = 20) {
  const table = (title, rows, unit) => {
    if (!rows?.length) return '';
    const body = rows.slice(0, top).map((r) => `<tr><td>${r.rank}</td><th scope="row">${playerLink(r)}</th><td>${teamLink(r.team)}</td><td>${r.apps || ''}</td><td>${r.value}</td></tr>`).join('');
    return `<h2>${e(title)}</h2>
<table><thead><tr><th scope="col">#</th><th scope="col">Player</th><th scope="col">Club</th><th scope="col">Apps</th><th scope="col">${e(unit)}</th></tr></thead><tbody>${body}</tbody></table>`;
  };
  const first = leaders?.goals?.[0];
  const intro = first
    ? `<p>${playerLink(first)} (${teamLink(first.team)}) leads the ${e(leagueName)} with ${first.value} ${first.value === 1 ? 'goal' : 'goals'}${first.apps ? ` in ${first.apps} appearances` : ''}.</p>`
    : '';
  return [
    intro,
    table('Top scorers', leaders?.goals, 'Goals'),
    table('Most assists', leaders?.assists, 'Assists'),
    table('Goals plus assists', leaders?.contributions?.slice(0, 10), 'G+A'),
  ].filter(Boolean).join('\n');
}

/** A player's page: who they are, the season in numbers, and links onward. */
export function playerPageHtml(p) {
  const s = p.stats || {};
  const label = p.statsLabel || 'This season';
  const who = [p.position, p.team ? teamLink(p.team) : ''].filter(Boolean).join(' at ');
  const facts = [
    p.age != null ? `Age ${p.age}` : '',
    p.nationality ? e(p.nationality) : '',
    p.jersey ? `Shirt number ${e(p.jersey)}` : '',
  ].filter(Boolean).join(' · ');
  const rows = [
    ['Appearances', s.apps],
    ['Goals', s.goals],
    ['Assists', s.assists],
    ['Goals a game', s.goals != null && s.apps ? (s.goals / s.apps).toFixed(2) : null],
    ['Shots', s.shots],
    ['Saves', s.saves],
    ['Goals conceded', s.conceded],
  ].filter(([, v]) => v != null);
  const statsHtml = rows.length
    ? `<h2>${e(label)} stats</h2><table><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</tbody></table>`
    : '';
  const sentence = s.goals != null && s.apps != null
    ? `<p>${e(p.name)} has ${s.goals} ${s.goals === 1 ? 'goal' : 'goals'} and ${s.assists ?? 0} ${s.assists === 1 ? 'assist' : 'assists'} in ${s.apps} ${s.apps === 1 ? 'appearance' : 'appearances'} (${e(label)}).</p>`
    : '';
  const links = [
    p.team ? `<a href="${paths.team(p.team)}">${e(p.team.name)} fixtures, results and squad</a>` : '',
    `<a href="${paths.compare(p.id)}">Compare ${e(p.name)} with another player</a>`,
  ].filter(Boolean).join(' · ');
  return `<main class="seo-shell">
  <nav><a href="/">Matchday Arena</a>${p.team ? ` › ${teamLink(p.team)}` : ''}</nav>
  <h1>${e(p.name)}</h1>
  ${who ? `<p>${who}</p>` : ''}
  ${facts ? `<p>${facts}</p>` : ''}
  ${sentence}
  ${statsHtml}
  <p>${links}</p>
  ${siteLinksHtml()}
</main>`;
}

/**
 * A club's squad with links to each player's page.
 * @param squad [{ id, name, pos ('G'|'D'|'M'|'F'), jersey }]
 */
export function squadHtml(squad, teamName) {
  if (!squad?.length) return '';
  const groups = [['G', 'Goalkeepers'], ['D', 'Defenders'], ['M', 'Midfielders'], ['F', 'Forwards']];
  const parts = groups.map(([key, label]) => {
    const list = squad.filter((p) => (p.pos || 'M') === key);
    if (!list.length) return '';
    return `<h3>${label}</h3><ul>${list.map((p) => `<li>${p.jersey ? `${e(p.jersey)} ` : ''}${playerLink(p)}</li>`).join('')}</ul>`;
  }).join('');
  return `<h2>${e(teamName)} squad</h2>${parts}`;
}
