// Date keys (YYYY-MM-DD) and kickoff formatting.
// ESPN's public soccer API; src/api.js re-exports everything here.

export function formatKickoff(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getTodayDateKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

export function normalizeDateKey(date) {
  if (!date) return getTodayDateKey();
  if (typeof date === 'string') {
    const cleaned = date.replace(/-/g, '');
    if (/^\d{8}$/.test(cleaned)) return cleaned;
  }
  if (date instanceof Date && !isNaN(date.getTime())) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}${month}${day}`;
  }
  return getTodayDateKey();
}

export function isTodayKey(dateKey) {
  return normalizeDateKey(dateKey) === getTodayDateKey();
}

export function isPastDateKey(dateKey) {
  return normalizeDateKey(dateKey) < getTodayDateKey();
}

export function shiftDateKey(dateKey, offsetDays) {
  const norm = normalizeDateKey(dateKey);
  const year = parseInt(norm.slice(0, 4), 10);
  const month = parseInt(norm.slice(4, 6), 10) - 1;
  const day = parseInt(norm.slice(6, 8), 10);
  const d = new Date(year, month, day + offsetDays);
  return normalizeDateKey(d);
}

export function formatDateKeyDisplay(dateKey) {
  const norm = normalizeDateKey(dateKey);
  const year = parseInt(norm.slice(0, 4), 10);
  const month = parseInt(norm.slice(4, 6), 10) - 1;
  const day = parseInt(norm.slice(6, 8), 10);
  const d = new Date(year, month, day);
  const isToday = isTodayKey(norm);
  const formatted = d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return isToday ? `Today • ${formatted}` : formatted;
}

/* ---------- ESPN's days vs the visitor's days ---------- */

// ESPN files a match under the US Eastern date of its kick-off (a 00:30 UTC
// Sunday kick-off is in Saturday's feed), so a visitor's local day elsewhere
// straddles two of ESPN's days.
export const ESPN_DAY_ZONE = 'America/New_York';
const espnDayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: ESPN_DAY_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});
const HOUR = 60 * 60 * 1000;
// Asked a little wider than the local day, in case a feed files a match a few
// hours either side of US Eastern.
const ESPN_DAY_MARGIN = 3 * HOUR;

/** ESPN's day key (YYYYMMDD) for a moment in time. */
export function espnDayKeyAt(time) {
  const parts = espnDayFormat.formatToParts(new Date(time));
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}${get('month')}${get('day')}`;
}

/** Start and end (ms, end exclusive) of a local day. */
export function localDayBounds(dateKey) {
  const norm = normalizeDateKey(dateKey);
  const y = parseInt(norm.slice(0, 4), 10);
  const m = parseInt(norm.slice(4, 6), 10) - 1;
  const d = parseInt(norm.slice(6, 8), 10);
  return { start: new Date(y, m, d).getTime(), end: new Date(y, m, d + 1).getTime() };
}

/** ESPN's day keys that can hold matches kicking off on this local day, oldest first. */
export function espnKeysForLocalDay(dateKey) {
  const { start, end } = localDayBounds(dateKey);
  const keys = new Set();
  for (let t = start - ESPN_DAY_MARGIN; t < end + ESPN_DAY_MARGIN; t += HOUR) keys.add(espnDayKeyAt(t));
  keys.add(espnDayKeyAt(end + ESPN_DAY_MARGIN - 1));
  return [...keys].sort();
}

/** True when a kick-off time falls on this local day; null when the time is unknown. */
export function kicksOffOnLocalDay(kickoff, dateKey) {
  const t = kickoff ? Date.parse(kickoff) : NaN;
  if (Number.isNaN(t)) return null;
  const { start, end } = localDayBounds(dateKey);
  return t >= start && t < end;
}
