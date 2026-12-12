// Seasons: which one is on now, and the list the season menus offer.
// ESPN numbers a season by the year it starts: 2026 is 2026-27 in Europe's
// leagues, and simply 2026 where the season follows the calendar (MLS,
// South America, international tournaments and friendlies).

const CALENDAR_YEAR = /^(usa\.|bra\.|arg\.|chn\.|jpn\.|kor\.|nor\.|swe\.|fin\.|irl\.|conmebol\.|concacaf\.|campeones\.|caf\.nations|afc\.asian|fifa\.|uefa\.(euro|euroq)$)/;

/** True for competitions whose season is a calendar year (no "-27"). */
export function isCalendarYear(slug) {
  return CALENDAR_YEAR.test(String(slug || ''));
}

/**
 * The season on now for a competition. European seasons turn over in July
 * (fixtures for the new one are out by then); calendar ones on 1 January.
 */
export function currentSeason(slug, now = new Date()) {
  const d = new Date(now);
  const year = d.getFullYear();
  if (isCalendarYear(slug)) return String(year);
  return String(d.getMonth() >= 6 ? year : year - 1);
}

/** "2026–27", or "2026" for a calendar-year competition. */
export function seasonName(season, slug) {
  const y = parseInt(season, 10);
  if (!Number.isFinite(y)) return String(season ?? '');
  return isCalendarYear(slug) ? String(y) : `${y}–${String(y + 1).slice(-2)}`;
}

/**
 * The season menu: the current season and the ones before it, newest first.
 * A season chosen from further back (e.g. from a shared link) is kept in.
 * @returns {{ value: string, label: string }[]}
 */
export function seasonOptions(slug, { now = new Date(), count = 10, selected } = {}) {
  const first = Number(currentSeason(slug, now));
  const years = Array.from({ length: count }, (_, i) => first - i);
  const pick = parseInt(selected, 10);
  if (Number.isFinite(pick) && !years.includes(pick)) years.push(pick);
  return years
    .sort((a, b) => b - a)
    .map((y) => ({ value: String(y), label: seasonName(y, slug) }));
}
