/**
 * Calendar files (.ics, RFC 5545) for a team's fixtures. Times are written in
 * UTC, so Google, Apple and Outlook calendars show them in the person's own
 * timezone. Each match keeps the same UID, so importing again updates events
 * instead of duplicating them (in calendars that support it).
 */

const MATCH_MINUTES = 120; // 90 minutes, half-time and stoppage time

const pad = (n) => String(n).padStart(2, '0');

/** 20261213T140000Z */
export function icsDateTime(date) {
  const d = new Date(date);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/** 20261213 (an all-day date, used while the kick-off time is unconfirmed) */
export function icsDate(date) {
  const d = new Date(date);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

/** Escapes text values: backslash, semicolon, comma and newlines. */
export function icsText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Folds a content line to 75 octets (UTF-8), continuation lines start with a space. */
export function foldLine(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = enc.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74; // the leading space counts
    if (bytes + size > limit) {
      parts.push(current);
      current = '';
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

const nameOf = (t) => t?.name || t?.shortName || 'TBC';

/**
 * Builds the calendar for a team's upcoming matches.
 * @param team    { name }
 * @param matches teamMatch() objects (upcoming ones; postponed and undated are skipped)
 * @param siteUrl origin for "Match centre" links, e.g. https://example.com
 * @param linkFor (match) => path of the match page
 * @param now     Date for DTSTAMP
 * @returns {{ ics: string, count: number }}
 */
export function fixturesCalendar({ team, matches, siteUrl = '', linkFor = (m) => `/match/${m.id}`, now = new Date() }) {
  const teamName = team?.name || 'Team';
  const stamp = icsDateTime(now);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Matchday Arena//Fixtures//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText(`${teamName} fixtures`)}`,
  ];

  const list = (matches || []).filter((m) => m?.id && m.date && !m.postponed && !Number.isNaN(new Date(m.date).getTime()));
  list.forEach((m) => {
    const start = new Date(m.date);
    const url = siteUrl ? `${siteUrl.replace(/\/$/, '')}${linkFor(m)}` : '';
    const summary = `${nameOf(m.homeTeam)} v ${nameOf(m.awayTeam)}`;
    const description = [
      m.league || m.competition,
      m.timeValid === false ? 'Kick-off time to be confirmed.' : '',
      url ? `Match centre: ${url}` : '',
    ].filter(Boolean).join('\n');

    lines.push('BEGIN:VEVENT', `UID:${m.id}@matchday-arena`, `DTSTAMP:${stamp}`);
    if (m.timeValid === false) {
      const next = new Date(start.getTime() + 24 * 60 * 60 * 1000);
      lines.push(`DTSTART;VALUE=DATE:${icsDate(start)}`, `DTEND;VALUE=DATE:${icsDate(next)}`);
    } else {
      lines.push(`DTSTART:${icsDateTime(start)}`, `DTEND:${icsDateTime(start.getTime() + MATCH_MINUTES * 60000)}`);
    }
    lines.push(`SUMMARY:${icsText(summary)}`);
    if (m.venue) lines.push(`LOCATION:${icsText(m.venue)}`);
    if (description) lines.push(`DESCRIPTION:${icsText(description)}`);
    if (url) lines.push(`URL:${url}`);
    lines.push('TRANSP:TRANSPARENT', 'END:VEVENT');
  });

  lines.push('END:VCALENDAR');
  return { ics: `${lines.map(foldLine).join('\r\n')}\r\n`, count: list.length };
}

/** "arsenal-fixtures.ics" */
export function calendarFileName(teamName) {
  const slug = String(teamName || 'team')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'team';
  return `${slug}-fixtures.ics`;
}
