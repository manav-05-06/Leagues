/**
 * Player comparison: two players' numbers side by side, for a season or all
 * time. The numbers are ui/playerCareer.js statNumbers() (every competition),
 * or, for a player ESPN keeps no season log for, playerNumbers() below.
 */

const num = (v) => {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** The season's numbers for one player: { apps, goals, ... } (null when ESPN has none). */
export function playerNumbers(profile, seasonStats) {
  const summary = {};
  (profile?.statsSummary?.statistics || []).forEach((s) => { summary[s.name] = s.displayValue ?? s.value; });
  const pick = (key, fallback) => num(seasonStats?.[key]) ?? (fallback ? num(summary[fallback]) : null);
  // "12 (3)" starts (sub appearances) in the summary
  const summaryApps = summary['starts-subIns'] != null
    ? String(summary['starts-subIns']).match(/\d+/g)?.map(Number).reduce((a, b) => a + b, 0) ?? null
    : null;
  return {
    apps: num(seasonStats?.appearances) ?? summaryApps,
    goals: pick('goals', 'totalGoals'),
    assists: pick('assists', 'goalAssists'),
    shots: pick('shots', 'totalShots'),
    onTarget: pick('shotsOnTarget', 'shotsOnTarget'),
    yellow: pick('yellowCards', 'yellowCards'),
    red: pick('redCards', 'redCards'),
    saves: pick('saves', 'saves'),
    conceded: pick('goalsConceded', 'goalsConceded'),
  };
}

const per = (v, apps) => (v != null && apps ? v / apps : null);
/**
 * A count per game. ESPN can have a stat from fewer games than were played
 * (p.seen), so it is divided by those.
 */
const rate = (d, p) => {
  const parts = (d.of || [d.key]).map((k) => per(p[k], p.seen?.[k] ?? p.apps));
  return parts.some((v) => v == null) ? null : parts.reduce((a, v) => a + v, 0);
};
const pct = (part, whole) => (part != null && whole ? (part / whole) * 100 : null);

/**
 * The rows to compare. A row shows when either player has a value.
 * @param a, b    playerNumbers()
 * @param keepers true when both are goalkeepers (saves and conceded instead of shooting)
 * @param perGame counts divided by appearances, so a full season and half of one compare fairly
 * @returns {{ key, label, a, b, aText, bText, better: 'a'|'b'|null }[]}
 */
export function compareRows(a, b, { keepers = false, perGame = false } = {}) {
  const defs = [
    { key: 'apps', label: 'Appearances', get: (p) => p.apps },
    ...(keepers
      ? [
          { count: true, key: 'cleanSheets', label: 'Clean sheets', get: (p) => p.cleanSheets },
          { count: true, key: 'saves', label: 'Saves', get: (p) => p.saves },
          { rate: true, key: 'savesPg', label: 'Saves a game', get: (p) => per(p.saves, p.seen?.saves ?? p.apps), dp: 2 },
          { count: true, key: 'conceded', label: 'Goals conceded', get: (p) => p.conceded, lower: true },
          { rate: true, key: 'concededPg', label: 'Conceded a game', get: (p) => per(p.conceded, p.seen?.conceded ?? p.apps), dp: 2, lower: true },
          { count: true, key: 'penaltiesSaved', label: 'Penalties saved', get: (p) => p.penaltiesSaved },
        ]
      : [
          { count: true, key: 'goals', label: 'Goals', get: (p) => p.goals },
          { count: true, key: 'assists', label: 'Assists', get: (p) => p.assists },
          // Only when both are known.
          { count: true, key: 'ga', of: ['goals', 'assists'], label: 'Goals + assists', get: (p) => (p.goals != null && p.assists != null ? p.goals + p.assists : null) },
          { rate: true, key: 'goalsPg', label: 'Goals a game', get: (p) => per(p.goals, p.apps), dp: 2 },
          { count: true, key: 'chances', label: 'Chances created', get: (p) => p.chances },
          { count: true, key: 'shots', label: 'Shots', get: (p) => p.shots },
          { count: true, key: 'onTarget', label: 'Shots on target', get: (p) => p.onTarget },
          { key: 'accuracy', label: 'Shot accuracy', get: (p) => pct(p.onTarget, p.shots), dp: 0, unit: '%' },
          { key: 'conversion', label: 'Goals per shot', get: (p) => (p.floor?.includes('shots') ? null : pct(p.goals, p.shots)), dp: 0, unit: '%' },
        ]),
    { count: true, key: 'yellow', label: 'Yellow cards', get: (p) => p.yellow, lower: true },
    { count: true, key: 'red', label: 'Red cards', get: (p) => p.red, lower: true },
  ];
  const text = (v, d) => {
    if (v == null) return '–';
    const s = d.dp != null ? v.toFixed(d.dp) : String(v);
    return d.unit ? `${s}${d.unit}` : s;
  };
  const rows = perGame
    ? defs
        .filter((d) => !d.rate)
        .map((d) => (d.count
          ? { ...d, label: `${d.label} a game`, get: (p) => rate(d, p), dp: 2 }
          : d))
    : defs;
  return rows
    .map((d) => {
      const va = a ? d.get(a) : null;
      const vb = b ? d.get(b) : null;
      if (va == null && vb == null) return null;
      // Compare what is shown, so 0.33 v 0.33 is level.
      const ra = va == null ? null : Number(text(va, { dp: d.dp ?? 0 }).replace('%', ''));
      const rb = vb == null ? null : Number(text(vb, { dp: d.dp ?? 0 }).replace('%', ''));
      let better = null;
      if (ra != null && rb != null && ra !== rb && d.key !== 'apps') {
        better = (d.lower ? ra < rb : ra > rb) ? 'a' : 'b';
      }
      // A count some records don't have is shown as at least that ("12+").
      const floor = (p) => (!perGame && d.count && (d.of || [d.key]).some((k) => p?.floor?.includes(k)) ? '+' : '');
      return {
        key: d.key, label: d.label, a: va, b: vb, better,
        aText: `${text(va, d)}${va == null ? '' : floor(a)}`,
        bText: `${text(vb, d)}${vb == null ? '' : floor(b)}`,
      };
    })
    .filter(Boolean);
}

/** Share of the bar for player a (0–100), 50 when both are zero or missing. */
export function shareOf(row) {
  const a = Math.max(0, row.a || 0);
  const b = Math.max(0, row.b || 0);
  return a + b === 0 ? 50 : (a / (a + b)) * 100;
}

/** URL value for one player: "362733~359~eng.1" (team and league optional). */
export function playerParam(p) {
  if (!p?.id) return '';
  return [p.id, p.teamId || '', p.leagueSlug || ''].join('~').replace(/~+$/, '');
}

export function parsePlayerParam(value) {
  const [id, teamId, leagueSlug] = String(value || '').split('~');
  if (!/^\d+$/.test(id || '')) return null;
  return { id, teamId: /^\d+$/.test(teamId || '') ? teamId : null, leagueSlug: leagueSlug || null };
}
