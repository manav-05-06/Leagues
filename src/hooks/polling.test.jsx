// How many requests an open page makes in an hour of live football. Each one
// counts towards the host's monthly allowance (src/espn/scoresPolling.js).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useMatches, useLiveWindowMatches, useScoresCatchUp } from './useMatches.js';
import { useMatchAlerts } from './useMatchAlerts.jsx';
import { espnDayKeyAt } from '../espn/dates.js';
import { useAppStore } from '../store.js';

const START = new Date(2026, 11, 19, 20, 0);
let asked;

const live = { id: '1', status: 'live', kickoff: START.toISOString(), homeTeam: { id: '10', name: 'A' }, awayTeam: { id: '11', name: 'B' }, score: { home: 0, away: 0 } };

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  asked = [];
  const liveDay = espnDayKeyAt(START);
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    asked.push(String(url));
    const matches = String(url).includes(liveDay) ? [live] : [];
    return new Response(JSON.stringify({ matches, failedLeagues: [], fetchedAt: new Date().toISOString() }), {
      headers: { 'Content-Type': 'application/json', 'X-Matchday-Cache': 'day' },
    });
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
  useAppStore.setState({ favorites: [] });
});

function Page({ path }) {
  useMatches({ league: 'all' });
  useLiveWindowMatches();
  useMatchAlerts();
  useScoresCatchUp(path);
  return null;
}
const ui = (client, path) => <QueryClientProvider client={client}><MemoryRouter><Page path={path} /></MemoryRouter></QueryClientProvider>;

async function open(path) {
  window.history.replaceState(null, '', path);
  const client = new QueryClient();
  const view = render(ui(client, path));
  await act(() => vi.advanceTimersByTimeAsync(1000));
  return {
    async pass(minutes) {
      const before = asked.length;
      await act(() => vi.advanceTimersByTimeAsync(minutes * 60000));
      return asked.length - before;
    },
    async go(next) {
      const before = asked.length;
      window.history.replaceState(null, '', next);
      view.rerender(ui(client, next));
      await act(() => vi.advanceTimersByTimeAsync(1000));
      return asked.length - before;
    },
  };
}

it('asks about once a minute while a match is live', async () => {
  const n = await (await open('/')).pass(60);
  expect(n).toBeGreaterThanOrEqual(55);
  expect(n).toBeLessThanOrEqual(100);
});

it('asks less under a match page, and catches up when it closes', async () => {
  const page = await open('/match/1');
  const n = await page.pass(60);
  expect(n).toBeLessThanOrEqual(65);
  await page.pass(2);
  expect(await page.go('/')).toBeGreaterThanOrEqual(1);
  expect(await page.pass(10)).toBeGreaterThanOrEqual(9);
});

it('keeps a watched match at once a minute, for its alerts', async () => {
  useAppStore.setState({ favorites: ['1'] });
  expect(await (await open('/match/1')).pass(60)).toBeGreaterThanOrEqual(55);
});
