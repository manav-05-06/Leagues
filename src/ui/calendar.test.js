import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixturesCalendar, icsDateTime, icsText, foldLine, calendarFileName } from './calendar.js';

const match = (over = {}) => ({
  id: '401',
  date: '2026-12-13T14:00Z',
  league: 'English Premier League',
  competition: 'Premier League',
  venue: 'Emirates Stadium',
  timeValid: true,
  postponed: false,
  homeTeam: { name: 'Arsenal' },
  awayTeam: { name: 'AFC Bournemouth' },
  ...over,
});

test('icsDateTime: UTC basic format', () => {
  assert.equal(icsDateTime('2026-12-13T14:00Z'), '20261213T140000Z');
});

test('icsText: escapes commas, semicolons, backslashes and newlines', () => {
  assert.equal(icsText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
});

test('foldLine: lines over 75 octets continue with a leading space', () => {
  const folded = foldLine(`DESCRIPTION:${'x'.repeat(200)}`);
  const parts = folded.split('\r\n');
  assert.ok(parts.length > 1);
  assert.ok(parts.every((p, i) => (i === 0 ? p.length <= 75 : p.startsWith(' ') && p.length <= 75)));
  assert.equal(parts.map((p, i) => (i ? p.slice(1) : p)).join(''), `DESCRIPTION:${'x'.repeat(200)}`);
});

test('foldLine: never splits a multi-byte character', () => {
  const line = `SUMMARY:${'é'.repeat(60)}`;
  const parts = foldLine(line).split('\r\n');
  const enc = new TextEncoder();
  assert.ok(parts.every((p) => enc.encode(p).length <= 75));
  assert.equal(parts.map((p, i) => (i ? p.slice(1) : p)).join(''), line);
});

test('fixturesCalendar: one event per fixture, two-hour slot, link and venue', () => {
  const { ics, count } = fixturesCalendar({
    team: { name: 'Arsenal' },
    matches: [match()],
    siteUrl: 'https://example.com/',
    linkFor: (m) => `/match/${m.id}/arsenal-vs-bournemouth`,
    now: new Date('2026-12-07T10:00Z'),
  });
  assert.equal(count, 1);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.match(ics, /X-WR-CALNAME:Arsenal fixtures/);
  assert.match(ics, /UID:401@matchday-arena/);
  assert.match(ics, /DTSTART:20261213T140000Z/);
  assert.match(ics, /DTEND:20261213T160000Z/);
  assert.match(ics, /SUMMARY:Arsenal v AFC Bournemouth/);
  assert.match(ics, /LOCATION:Emirates Stadium/);
  assert.match(ics, /URL:https:\/\/example.com\/match\/401\/arsenal-vs-bournemouth/);
  assert.match(ics, /DTSTAMP:20261207T100000Z/);
});

test('fixturesCalendar: unconfirmed kick-off becomes an all-day event; postponed skipped', () => {
  const { ics, count } = fixturesCalendar({
    team: { name: 'Arsenal' },
    matches: [match({ id: '1', timeValid: false }), match({ id: '2', postponed: true }), match({ id: '3', date: null })],
  });
  assert.equal(count, 1);
  assert.match(ics, /DTSTART;VALUE=DATE:20261213/);
  assert.match(ics, /DTEND;VALUE=DATE:20261214/);
  assert.match(ics, /Kick-off time to be confirmed/);
  assert.doesNotMatch(ics, /UID:2@/);
});

test('calendarFileName: plain slug', () => {
  assert.equal(calendarFileName('Brighton & Hove Albion'), 'brighton-hove-albion-fixtures.ics');
  assert.equal(calendarFileName('Atlético Madrid'), 'atletico-madrid-fixtures.ics');
});
