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
