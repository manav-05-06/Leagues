/**
 * Match importance: how "big" a match is, so the featured card and the
 * league order on the day view lead with the games people care about most
 * (e.g. Barcelona v Man City over Viking v Feyenoord on the same UCL night).
 *
 * importance = competition + teams + followed  (base, stable all day)
 *            + stage + table + derby           (knockout round, top-of-table clash, rivalry)
 *            + state                           (live now, tight finish)
 */

/** Weight per competition (ESPN league slug). Unlisted leagues get DEFAULT. */
export const COMPETITION_WEIGHT = {
  'uefa.champions': 30,
  'eng.1': 25,
  'esp.1': 25,
  'ita.1': 22,
  'ger.1': 22,
  'fra.1': 18,
  'uefa.europa': 15,
  'fifa.world': 35,
  'uefa.euro': 30,
  'uefa.nations': 15,
  'uefa.europa.conf': 10,
  'conmebol.libertadores': 15,
  'eng.fa': 15,
  'esp.copa_del_rey': 12,
  'ned.1': 12,
  'por.1': 12,
  'ksa.1': 8,
  'usa.1': 8,
  'fifa.friendly': 5,
};
const DEFAULT_COMPETITION_WEIGHT = 5;

/** Points per team by tier. */
export const TIER_POINTS = { 1: 20, 2: 10 };

// Tiered clubs, by ESPN team id with the display name as a fallback
// (ids can differ between feeds; names keep the lookup robust).
const TIER_1 = [
  [83, 'Barcelona'],
  [86, 'Real Madrid'],
  [382, 'Manchester City'],
  [364, 'Liverpool'],
  [359, 'Arsenal'],
  [132, 'Bayern Munich'],
  [160, 'Paris Saint-Germain'],
  [110, 'Internazionale'],
];
const TIER_2 = [
  [363, 'Chelsea'],
  [360, 'Manchester United'],
  [367, 'Tottenham Hotspur'],
  [1068, 'Atlético Madrid'],
  [111, 'Juventus'],
  [103, 'AC Milan'],
  [114, 'Napoli'],
  [124, 'Borussia Dortmund'],
  [131, 'Bayer Leverkusen'],
];

const norm = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const TIER_BY_ID = new Map();
const TIER_BY_NAME = new Map();
for (const [tier, list] of [[1, TIER_1], [2, TIER_2]]) {
  for (const [id, name] of list) {
    TIER_BY_ID.set(String(id), tier);
    TIER_BY_NAME.set(norm(name), tier);
  }
}

/** 1, 2 or 0 (untiered) for a mapEvent team object. */
export function teamTier(team) {
  if (!team) return 0;
  if (team.id != null && TIER_BY_ID.has(String(team.id))) return TIER_BY_ID.get(String(team.id));
  return TIER_BY_NAME.get(norm(team.name)) || 0;
}

// Large enough that a followed team always outranks any marquee neutral game.
export const FOLLOWED_BONUS = 100;
export const LIVE_BONUS = 30;
export const TIGHT_FINISH_BONUS = 10;

const teamId = (m, side) => {
  const id = side === 'home' ? (m.homeTeamId ?? m.homeTeam?.id) : (m.awayTeamId ?? m.awayTeam?.id);
  return id != null ? String(id) : null;
};

/**
 * Importance that doesn't change during the day: competition, teams,
 * whether the user follows either side, knockout stage, table clash and derby.
 * @param ctx.followedIds  iterable of followed team ids
 * @param ctx.ranks        buildRankIndex() result (optional)
 */
export function baseImportance(m, ctx = {}) {
  if (!m) return 0;
  const comp = COMPETITION_WEIGHT[m.leagueSlug] ?? DEFAULT_COMPETITION_WEIGHT;
  const teams = (TIER_POINTS[teamTier(m.homeTeam)] || 0) + (TIER_POINTS[teamTier(m.awayTeam)] || 0);
  const followed = new Set([...(ctx.followedIds || [])].map(String));
  const follows = followed.has(teamId(m, 'home')) || followed.has(teamId(m, 'away'));
  // A knockout round matters in proportion to the competition: a UCL semi-final
  // gets the full bonus, an MLS conference semi-final much less.
  const stage = Math.round(stageBonus(m) * stageScale(comp));
  return comp + teams + (follows ? FOLLOWED_BONUS : 0) + stage + tableBonus(m, ctx) + derbyBonus(m);
}

const liveMinute = (m) => {
  const hit = String(m.statusDetail || '').match(/(\d+)/);
  return hit ? Number(hit[1]) : 0;
};

/**
 * Knockout bonus from ESPN's season slug ('round-of-16', 'semifinals', 'final', ...).
 * League seasons and the UCL league phase get 0. A second leg (the decider) gets +5.
 */
export const STAGE_BONUS = { final: 40, semi: 30, quarter: 22, last16: 15, playoff: 10 };
export const SECOND_LEG_BONUS = 5;

export function stageBonus(m) {
  const slug = String(m?.stage || '').toLowerCase();
  if (!slug) return 0;
  let bonus = 0;
  if (/semi/.test(slug)) bonus = STAGE_BONUS.semi;
  else if (/quarter/.test(slug)) bonus = STAGE_BONUS.quarter;
  else if (/(^|-)final(s)?$/.test(slug)) bonus = STAGE_BONUS.final;
  else if (/round-of-16|last-16|eighth/.test(slug)) bonus = STAGE_BONUS.last16;
  else if (/round-of-32|playoff|knockout/.test(slug)) bonus = STAGE_BONUS.playoff;
  if (bonus && m.leg === 2) bonus += SECOND_LEG_BONUS;
  return bonus;
}

/** Stage bonus multiplier from the competition weight: 1 for the UCL and big leagues, down to 0.3. */
export function stageScale(compWeight) {
  return Math.max(0.3, Math.min(1, compWeight / 25));
}

/** Leagues whose table is fetched for the clash bonus (kept small: one request each). */
export const RANKED_LEAGUE_IDS = ['eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1', 'uefa.champions'];

export const TABLE_BONUS = { top4: 15, top6: 8 };

/**
 * Index standings for quick lookup.
 * @param standingsBySlug  { [leagueSlug]: fetchLeagueStandings() result }
 * @returns Map<leagueSlug, Map<teamId, rank>>
 */
export function buildRankIndex(standingsBySlug = {}) {
  const index = new Map();
  for (const [slug, data] of Object.entries(standingsBySlug || {})) {
    const groups = data?.groups || [];
    // Only a single table means anything for a "top-of-table" clash.
    if (groups.length !== 1) continue;
    const ranks = new Map();
    for (const e of groups[0].entries || []) {
      const id = e.team?.id ?? e.id;
      if (id != null && e.rank) ranks.set(String(id), Number(e.rank));
    }
    if (ranks.size) index.set(slug, ranks);
  }
  return index;
}

/**
 * Top-of-table clash in a league or league phase: both sides in the top 4
 * (+15) or both in the top 6 (+8). Knockout games get their stage bonus instead.
 * @param ctx.ranks  buildRankIndex() result
 */
export function tableBonus(m, ctx = {}) {
  if (!m || !ctx.ranks || stageBonus(m) > 0) return 0;
  const ranks = ctx.ranks.get(m.leagueSlug);
  if (!ranks) return 0;
  const h = ranks.get(teamId(m, 'home'));
  const a = ranks.get(teamId(m, 'away'));
  if (!h || !a) return 0;
  if (h <= 4 && a <= 4) return TABLE_BONUS.top4;
  if (h <= 6 && a <= 6) return TABLE_BONUS.top6;
  return 0;
}

/**
 * Derbies and classic rivalries, by ESPN team id pair (ids checked against
 * ESPN's league team lists). 'classic' = the world-famous fixtures.
 */
export const DERBY_BONUS = { classic: 20, derby: 12 };

const DERBIES = [
  // classic
  [83, 86, 'El Clásico', 'classic'],
  [86, 1068, 'Madrid derby', 'classic'],
  [132, 124, 'Der Klassiker', 'classic'],
  [124, 133, 'Revierderby', 'classic'],
  [359, 367, 'North London derby', 'classic'],
  [364, 368, 'Merseyside derby', 'classic'],
  [382, 360, 'Manchester derby', 'classic'],
  [364, 360, 'North West derby', 'classic'],
  [103, 110, 'Derby della Madonnina', 'classic'],
  [110, 111, "Derby d'Italia", 'classic'],
  [104, 112, 'Derby della Capitale', 'classic'],
  [160, 176, 'Le Classique', 'classic'],
  [256, 257, 'Old Firm', 'classic'],
  [139, 142, 'De Klassieker', 'classic'],
  [437, 1929, 'O Clássico', 'classic'],
  [1929, 2250, 'Lisbon derby', 'classic'],
  [432, 436, 'Intercontinental derby', 'classic'],
  [5, 16, 'Superclásico', 'classic'],
  // derby
  [243, 244, 'Seville derby', 'derby'],
  [93, 89, 'Basque derby', 'derby'],
  [83, 88, 'Barcelona derby', 'derby'],
  [94, 102, 'Valencian derby', 'derby'],
  [359, 363, 'London derby', 'derby'],
  [363, 367, 'London derby', 'derby'],
  [363, 370, 'West London derby', 'derby'],
  [367, 371, 'London derby', 'derby'],
  [361, 366, 'Tyne–Wear derby', 'derby'],
  [362, 392, 'Second City derby', 'derby'],
  [384, 331, 'M23 derby', 'derby'],
  [383, 380, 'Black Country derby', 'derby'],
  [376, 385, 'South Coast derby', 'derby'],
  [365, 379, 'East Lancashire derby', 'derby'],
  [111, 239, 'Derby della Mole', 'derby'],
  [104, 114, 'Derby del Sole', 'derby'],
  [127, 137, 'Nordderby', 'derby'],
  [122, 268, 'Rhine derby', 'derby'],
  [262, 258, 'Edinburgh derby', 'derby'],
  [261, 264, 'Dundee derby', 'derby'],
  [139, 148, 'Ajax v PSV', 'derby'],
  [142, 151, 'Rotterdam derby', 'derby'],
  [437, 2250, 'Porto v Sporting', 'derby'],
  [1895, 432, 'Istanbul derby', 'derby'],
  [1895, 436, 'Istanbul derby', 'derby'],
  [11, 15, 'Avellaneda derby', 'derby'],
  [14, 17, 'Rosario derby', 'derby'],
  [8, 9, 'La Plata derby', 'derby'],
];

const pairKey = (a, b) => [String(a), String(b)].sort().join('|');
const DERBY_BY_PAIR = new Map(DERBIES.map(([a, b, name, kind]) => [pairKey(a, b), { name, kind }]));

/** { name, kind } when the match is a known derby, else null. */
export function derbyOf(m) {
  const h = m ? teamId(m, 'home') : null;
  const a = m ? teamId(m, 'away') : null;
  if (!h || !a) return null;
  return DERBY_BY_PAIR.get(pairKey(h, a)) || null;
}

export function derbyBonus(m) {
  const d = derbyOf(m);
  return d ? DERBY_BONUS[d.kind] : 0;
}

/** Full importance: base plus the match's current state. */
export function matchImportance(m, ctx = {}) {
  if (!m) return 0;
  let score = baseImportance(m, ctx);
  if (m.status === 'live') {
    score += LIVE_BONUS;
    const diff = Math.abs((Number(m.score?.home) || 0) - (Number(m.score?.away) || 0));
    if (diff <= 1 && liveMinute(m) >= 75) score += TIGHT_FINISH_BONUS;
  }
  return score;
}

/** Neutral score (no followed bonus) at or above which a match gets the BIG tag. */
export const BIG_MATCH_THRESHOLD = 60;
/** Neutral score a match needs to make the "Top matches" strip. */
export const TOP_MATCH_MIN = 45;

const neutral = (ctx) => ({ ...ctx, followedIds: [] });

/** True for a marquee game on its own merits (following a team doesn't count). */
export function isBigMatch(m, ctx = {}) {
  return baseImportance(m, neutral(ctx)) >= BIG_MATCH_THRESHOLD;
}

const STAGE_LABEL = [
  [/semi/, 'Semi-final'],
  [/quarter/, 'Quarter-final'],
  [/(^|-)final(s)?$/, 'Final'],
  [/round-of-16|last-16|eighth/, 'Round of 16'],
  [/round-of-32/, 'Round of 32'],
  [/playoff|knockout/, 'Knockout play-off'],
];

/**
 * Short reason a match matters, for the featured band, the BIG tag tooltip and
 * the Top matches strip. Null when nothing stands out.
 */
export function importanceReason(m, ctx = {}) {
  if (!m) return null;
  const followed = new Set([...(ctx.followedIds || [])].map(String));
  if (followed.has(teamId(m, 'home')) || followed.has(teamId(m, 'away'))) return 'Your team';
  if (stageBonus(m) > 0) {
    const slug = String(m.stage).toLowerCase();
    const label = STAGE_LABEL.find(([re]) => re.test(slug))?.[1] || 'Knockout';
    return m.leg === 2 ? `${label} · 2nd leg` : label;
  }
  const derby = derbyOf(m);
  if (derby) return derby.name;
  const t = tableBonus(m, ctx);
  if (t === TABLE_BONUS.top4) return 'Top-4 clash';
  const h = teamTier(m.homeTeam);
  const a = teamTier(m.awayTeam);
  if (h === 1 && a === 1) return 'Heavyweight clash';
  if (t === TABLE_BONUS.top6) return 'Top-6 clash';
  if (h && a) return 'Big clubs meet';
  return null;
}
