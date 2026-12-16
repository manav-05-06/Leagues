/**
 * The owner's stats page (/stats): turns the answer from /api/visits into
 * headline numbers and chart rows. No DOM, so it is easy to test.
 */

import { SOURCES, SOURCE_LABELS } from './trafficSource.js';

export const RANGES = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
];
export const MAX_DAYS = 90;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parseDay(day) {
  const [y, m, d] = String(day).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

/** "2026-12-14" → "14 Dec" (the days are UTC, so they're shown as UTC). */
export function shortDay(day) {
  const t = parseDay(day);
  return t ? `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}` : String(day);
}

/** "2026-12-14" → "Mon 14 Dec 2026". */
export function longDay(day) {
  const t = parseDay(day);
  return t ? `${WEEKDAYS[t.getUTCDay()]} ${shortDay(day)} ${t.getUTCFullYear()}` : String(day);
}

const n = (v) => Math.max(0, Number(v) || 0);

/**
 * Chart rows for the last `days` days, oldest first. A day's active devices
 * split into new (first visit ever) and returning (active - new).
 */
export function dailyRows(data, days) {
  return (data?.days || [])
    .slice(0, days)
    .map((d) => {
      const active = n(d.active);
      const fresh = Math.min(n(d.new), active || n(d.new));
      return { day: d.day, active: Math.max(active, fresh), new: fresh, returning: Math.max(0, active - fresh) };
    })
    .reverse();
}

/**
 * Headline numbers for a range. "New devices" over a range really are
 * different devices; daily active devices can't be added up into unique ones
 * (a device that came on 3 days counts 3 times), so the range shows their
 * daily average and the busiest day instead.
 */
export function summarize(data, days) {
  const rows = dailyRows(data, days);
  const today = rows[rows.length - 1] || { day: data?.today?.day, active: 0, new: 0, returning: 0 };
  const newInRange = rows.reduce((s, r) => s + r.new, 0);
  const activeSum = rows.reduce((s, r) => s + r.active, 0);
  const busiest = rows.reduce((best, r) => (r.active > (best?.active ?? 0) ? r : best), null);
  const returningSum = rows.reduce((s, r) => s + r.returning, 0);
  return {
    allTime: n(data?.devicesAllTime),
    today,
    newInRange,
    avgActive: rows.length ? activeSum / rows.length : 0,
    busiest,
    // Of all daily visits in the range, the share by devices that had been before.
    returningShare: activeSum ? returningSum / activeSum : null,
    empty: activeSum === 0,
  };
}

/** 3 → "3", 1234 → "1,234", 2.5 → "2.5". */
export function formatCount(v) {
  const x = Number(v) || 0;
  return x.toLocaleString('en-GB', { maximumFractionDigits: x < 10 && !Number.isInteger(x) ? 1 : 0 });
}

/* ---------- breakdown: sources, features, most opened ---------- */

/** Sources as bars, biggest first; sources with no visits left out. */
export function sourceItems(sources = {}) {
  return SOURCES
    .map((key) => ({ key, label: SOURCE_LABELS[key], value: n(sources[key]) }))
    .filter((i) => i.value > 0)
    .sort((a, b) => b.value - a.value);
}

const pick = (features, keys, labels) => keys.map((k, i) => ({ key: k, label: labels[i], value: n(features?.[k]) }));

/** The "What visitors use" numbers, from the breakdown's feature totals. */
export function featureSummary(features = {}) {
  const shares = pick(features, ['share:match', 'share:prediction', 'share:player', 'share:team', 'share:tactics', 'share:beat', 'share:guess'],
    ['Match', 'Prediction', 'Player', 'Team', 'Tactics board', 'Beat the model score', 'Guessing game result']).sort((a, b) => b.value - a.value);
  const follows = pick(features, ['follow:team', 'follow:player', 'follow:match'], ['Teams', 'Players', 'Matches']);
  const tabs = pick(features, ['tab:overview', 'tab:live', 'tab:analytics'], ['Overview', 'Pitch / Live', 'Analytics']);
  const shown = n(features['install:shown']);
  const installed = n(features['install:accepted']);
  return {
    shares,
    sharesTotal: shares.reduce((s, i) => s + i.value, 0),
    arrivedFromShares: n(features['arrive:share']),
    install: {
      shown,
      installed,
      dismissed: n(features['install:dismissed']),
      // Installs also come from the top bar's button, so this can pass 100%: capped for display.
      rate: shown ? Math.min(1, installed / shown) : null,
    },
    follows,
    followsTotal: follows.reduce((s, i) => s + i.value, 0),
    tabs,
    picks: n(features['beat:pick']),
    practiceGames: n(features['guess:practice']),
    guessGames: n(features['guess:player']) + n(features['guess:team']),
  };
}

/** 42 of 100 → "42%"; a small share that would round to 0 → "<1%". */
export function sharePct(value, total) {
  if (!total || !value) return '0%';
  const pct = (value / total) * 100;
  return pct < 1 ? '<1%' : `${Math.round(pct)}%`;
}
