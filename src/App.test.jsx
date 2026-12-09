import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { renderWithApp } from './test/render.jsx';
import { useAppStore } from './store.js';
import App from './App.jsx';

// Smoke test: every main route renders without hitting an error screen.
// The network is stubbed with empty answers, so pages show their empty states.
beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ events: [], children: [], leagues: [] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })));
});

const ROUTES = [
  '/',
  '/league/premier-league',
  '/league/premier-league/table',
  '/league/premier-league/stats',
  '/match/700001',
  '/live',
  '/players',
  '/saved',
  '/tactics',
  '/about',
  '/privacy',
  '/accuracy',
  '/no-such-page',
];

describe('App routes', () => {
  it.each(ROUTES)('%s renders without an error screen', async (route) => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = renderWithApp(<App />, { route });

    // Wait for lazily loaded pages to finish downloading.
    await waitFor(() => expect(container.querySelector('.content-layout > .replay-spinner')).toBeNull(), { timeout: 5000 });

    expect(screen.getByRole('main')).not.toBeEmptyDOMElement();
    expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();
    expect(consoleError.mock.calls.filter((c) => String(c[0]).includes('[ErrorBoundary]'))).toEqual([]);
  });
});
