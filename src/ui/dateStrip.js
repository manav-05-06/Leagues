export function toIsoDateKey(key) {
  if (!key) return '';
  if (key instanceof Date) {
    const y = key.getFullYear();
    const m = String(key.getMonth() + 1).padStart(2, '0');
    const d = String(key.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(key).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  if (/^\d{8}$/.test(str)) {
    return `${str.slice(0, 4)}-${str.slice(4, 6)}-${str.slice(6, 8)}`;
  }
  return str;
}

export function getTodayIsoKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDate(isoKey) {
  const norm = toIsoDateKey(isoKey);
  const [y, m, d] = norm.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function shiftDate(isoKey, offsetDays) {
  const d = parseDate(isoKey);
  d.setDate(d.getDate() + offsetDays);
  return toIsoDateKey(d);
}

/**
 * Returns 15 date keys from −7 to +7 days around todayKey.
 */
export function stripDays(todayKey) {
  const baseKey = toIsoDateKey(todayKey) || getTodayIsoKey();
  const days = [];
  for (let offset = -7; offset <= 7; offset++) {
    days.push(shiftDate(baseKey, offset));
  }
  return days;
}

export function diffInDays(dateKey, todayKey) {
  const d1 = parseDate(dateKey);
  const d2 = parseDate(todayKey);
  const ms1 = Date.UTC(d1.getFullYear(), d1.getMonth(), d1.getDate());
  const ms2 = Date.UTC(d2.getFullYear(), d2.getMonth(), d2.getDate());
  return Math.round((ms1 - ms2) / (1000 * 60 * 60 * 24));
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Formats a date label relative to todayKey:
 * -1 -> "Yesterday"
 * 0 -> "Today"
 * +1 -> "Tomorrow"
 * otherwise -> "Sat 29" (or "Sat 29 Nov" if includeMonth is true)
 */
export function dayLabel(dateKey, todayKey, { includeMonth = false } = {}) {
  const diff = diffInDays(dateKey, todayKey);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';

  const d = parseDate(dateKey);
  const weekday = WEEKDAYS[d.getDay()];
  const day = d.getDate();

  if (includeMonth) {
    const month = MONTHS[d.getMonth()];
    return `${weekday} ${day} ${month}`;
  }

  return `${weekday} ${day}`;
}

/**
 * Parts for a Terrace date block: a small top label and the big day number.
 * Today's block says "TODAY"; other days show the weekday ("WED").
 * The aria label keeps the friendly wording ("Yesterday, Wed 25 Nov").
 */
export function dayParts(dateKey, todayKey) {
  const d = parseDate(dateKey);
  const diff = diffInDays(dateKey, todayKey);
  const weekday = WEEKDAYS[d.getDay()];
  const full = `${weekday} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  const relative = diff === 0 ? 'Today' : diff === -1 ? 'Yesterday' : diff === 1 ? 'Tomorrow' : null;
  return {
    top: diff === 0 ? 'TODAY' : weekday.toUpperCase(),
    num: String(d.getDate()),
    aria: relative ? `${relative}, ${full}` : full,
  };
}
