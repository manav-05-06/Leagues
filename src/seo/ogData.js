/**
 * What the share images (api/seo/og.js) show, worked out from the page data:
 * scorer lines for a match, the model's win chances for an upcoming one, and
 * the season numbers for a player. Pure functions, so they can be tested
 * without drawing anything.
 */

/** "Kylian Mbappé 23' (pen)" style lines for one side, a scorer's goals grouped. */
export function scorerLines(goals = [], side, max = 3) {
  const byPlayer = new Map();
  for (const g of goals) {
    if (g.side !== side) continue;
    const key = `${g.player}|${g.ownGoal ? 'og' : ''}`;
    const entry = byPlayer.get(key) || { player: g.player, ownGoal: Boolean(g.ownGoal), minutes: [] };
    if (g.minute) entry.minutes.push(g.minute);
    byPlayer.set(key, entry);
  }
  const lines = [...byPlayer.values()].map((e) => `${e.player}${e.minutes.length ? ` ${e.minutes.join(', ')}` : ''}${e.ownGoal ? ' (OG)' : ''}`);
  if (lines.length <= max) return lines;
  // Room for max lines: the last one says how many more.
  const shown = lines.slice(0, max - 1);
  shown.push(`+${lines.length - shown.length} more`);
  return shown;
}

/**
 * Win chances as whole percentages that add up to 100, from the analytics
 * API's { home, draw, away } (0-1). Null when they are missing or nonsense.
 */
export function winPercents(wp) {
  const raw = [wp?.home, wp?.draw, wp?.away];
  if (!raw.every((p) => Number.isFinite(p) && p >= 0)) return null;
  const total = raw[0] + raw[1] + raw[2];
  if (total <= 0) return null;
  const exact = raw.map((p) => (p / total) * 100);
  const pct = exact.map(Math.floor);
  // Largest remainders get the leftover points, so the three always add to 100.
  const order = exact.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]);
  const leftover = 100 - (pct[0] + pct[1] + pct[2]);
  for (let k = 0; k < leftover; k += 1) pct[order[k][1]] += 1;
  return { home: pct[0], draw: pct[1], away: pct[2] };
}

/** The headline of a prediction: "Real Madrid favourites" / "Too close to call". */
export function predictionHeadline(pct, homeName, awayName) {
  if (!pct) return '';
  const top = Math.max(pct.home, pct.draw, pct.away);
  if (top < 40) return 'Too close to call';
  if (pct.draw === top) return 'Draw most likely';
  return `${pct.home === top ? homeName : awayName} favourites`;
}

/** Up to four season numbers for a player card: keepers get saves and goals conceded. */
export function playerStatTiles(player) {
  const s = player?.stats || {};
  const picks = player?.isKeeper
    ? [['apps', 'Apps'], ['saves', 'Saves'], ['conceded', 'Conceded'], ['goals', 'Goals']]
    : [['apps', 'Apps'], ['goals', 'Goals'], ['assists', 'Assists'], ['shots', 'Shots']];
  return picks
    .filter(([key]) => Number.isFinite(s[key]))
    .map(([key, label]) => ({ label, value: String(s[key]) }));
}

/** Cache-busting version for a player's share image: changes when the numbers do. */
export function playerImageVersion(player) {
  return playerStatTiles(player).map((t) => t.value).join('-') || '0';
}

/**
 * The week's surest picks for the predictions share image: the highest win
 * chances (draws left out), with who they play and the day, e.g.
 * { pct: 77, label: "Real Madrid", match: "v Osasuna · Tue" }.
 */
export function surestPicks(matches = [], count = 3) {
  return matches
    .filter((m) => (m.pick === 'home' || m.pick === 'away') && Number.isFinite(m.win_probability?.[m.pick]))
    .sort((a, b) => b.win_probability[b.pick] - a.win_probability[a.pick])
    .slice(0, count)
    .map((m) => {
      const team = m.pick === 'home' ? m.home : m.away;
      const other = m.pick === 'home' ? m.away : m.home;
      const day = new Date(m.kickoff).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
      return {
        pct: Math.round(m.win_probability[m.pick] * 100),
        label: team?.name || '',
        match: `${m.pick === 'home' ? 'v' : 'at'} ${other?.name || ''} \u00B7 ${day}`,
      };
    });
}
